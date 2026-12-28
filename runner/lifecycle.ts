import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import dns from 'node:dns/promises';
import { execFile } from 'node:child_process';

/**
 * Clean-state tracking for the Runner Sprite.
 *
 * Before a job runs, a marker file is written to the Sprite's disk. After the job the
 * Runner restores RUNNER_CHECKPOINT_ID, which replaces the whole filesystem and restarts
 * this process. The Coordinator accepts cleanup only when it sees a new instanceId AND no
 * marker: a plain process restart leaves the marker behind, so it cannot pass as a restore.
 */
export const CHECKPOINT_ID = process.env.RUNNER_CHECKPOINT_ID?.trim() || null;
export const INSTANCE_ID = crypto.randomUUID();

const STATE_DIR = process.env.RUNNER_STATE_DIR || '/var/lib/tovu';
const MARKER = path.join(STATE_DIR, 'job-in-progress');
const SPRITE_ENV = '/.sprite/bin/sprite-env';

export function isDirty(): boolean {
  return CHECKPOINT_ID !== null && fs.existsSync(MARKER);
}

export function markDirty(investigationId: string): void {
  if (!CHECKPOINT_ID) return;
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const fd = fs.openSync(MARKER, 'w', 0o600);
  fs.writeSync(fd, investigationId);
  fs.fsyncSync(fd);
  fs.closeSync(fd);
}

/** On success the Sprite restarts and this process is killed, so only failure resolves. */
export function restoreCheckpoint(): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      SPRITE_ENV,
      ['checkpoint', 'restore', CHECKPOINT_ID as string],
      { timeout: 60_000 },
      (err, stdout, stderr) => {
        if (err) resolve(`restore failed: ${(stderr || err.message).trim().slice(0, 400)}`);
        // Accepted: the platform is about to restart us. Report only if it never does.
        else setTimeout(() => resolve(`restore accepted but never happened: ${stdout.trim().slice(0, 200)}`), 60_000);
      }
    );
  });
}

/** Names that look like credentials, other than the Runner's own shared secret. */
export function countCredentialEnvKeys(env: NodeJS.ProcessEnv = process.env): number {
  return Object.keys(env).filter(
    (k) => k !== 'RUNNER_SHARED_SECRET' && /(_KEY|TOKEN|SECRET|PASSWORD|CREDENTIALS?)$/i.test(k) && env[k]
  ).length;
}

/**
 * Measures host egress from this process, which net-guard.cjs does not cover. Fly's egress
 * proxy accepts raw TCP connections and then drops them, so a completed TLS handshake is
 * the evidence of a leak, not a TCP connect.
 */
export async function measureHostEgressBlocked(): Promise<boolean> {
  const resolves = dns.resolve4('example.com').then(
    () => true,
    () => false
  );
  const handshakes = new Promise<boolean>((done) => {
    const s = tls.connect({ host: '1.1.1.1', port: 443, servername: 'one.one.one.one' }, () => {
      s.destroy();
      done(true);
    });
    s.setTimeout(3000, () => {
      s.destroy();
      done(false);
    });
    s.once('error', () => done(false));
  });
  const reached = await Promise.all([resolves, handshakes]);
  return !reached.some(Boolean);
}
