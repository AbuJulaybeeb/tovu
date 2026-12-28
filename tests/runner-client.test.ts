import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveRunnerUrl, RunnerClient, type RunnerHealth } from '../coordinator/runner-client.js';
import { countCredentialEnvKeys } from '../runner/lifecycle.js';
import type { RunnerJobRequest, RunnerJobResponse } from '../shared/types.js';

const servers: http.Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

/** Fake Runner whose /health answer comes from `health()`; null drops the connection. */
async function fakeRunner(health: () => RunnerHealth | null, onRun?: (secret: unknown) => void): Promise<string> {
  const server = http.createServer((req, res) => {
    if (req.url === '/run') {
      onRun?.(req.headers['x-tovu-runner-secret']);
      res.end(JSON.stringify(jobResult()));
      return;
    }
    const body = health();
    if (body) res.end(JSON.stringify(body));
    else req.socket.destroy();
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const jobResult = (over: Partial<RunnerJobResponse> = {}) =>
  ({ cleanupConfirmed: true, cleanupCheckpointId: 'v2', runnerInstanceId: 'before', ...over }) as RunnerJobResponse;
// Short waits for cases that must time out; `patient` for cases that must succeed on a slow machine.
const client = (url: string, waitMs = 150) =>
  new RunnerClient(url, 's3cret', { pollMs: 10, readyTimeoutMs: waitMs, cleanupTimeoutMs: waitMs, jobTimeoutMs: 4000 });
const patient = (url: string) => client(url, 4000);

describe('RunnerClient cleanup verification', () => {
  it('confirms once a new instance answers with the job marker gone', async () => {
    let calls = 0;
    const url = await fakeRunner(() => {
      calls += 1;
      if (calls === 1) return { ok: true, instanceId: 'before', dirty: true };
      if (calls === 2) return null; // restarting
      return { ok: true, instanceId: 'after', dirty: false, checkpointId: 'v2' };
    });
    expect((await patient(url).confirmCleanup(jobResult())).confirmed).toBe(true);
    expect(calls).toBe(3);
  });

  it('rejects a process restart that did not restore the disk', async () => {
    const url = await fakeRunner(() => ({ ok: true, instanceId: 'after', dirty: true }));
    const res = await client(url).confirmCleanup(jobResult());
    expect(res.confirmed).toBe(false);
    expect(res.reason).toContain('marker');
  });

  it('rejects a Runner that never restarted, and one that reports a failed restore', async () => {
    const same = await fakeRunner(() => ({ ok: true, instanceId: 'before', dirty: false }));
    expect((await client(same).confirmCleanup(jobResult())).confirmed).toBe(false);
    const failed = await fakeRunner(() => ({ instanceId: 'before', dirty: true, restoreError: 'no such checkpoint' }));
    expect((await patient(failed).confirmCleanup(jobResult())).reason).toBe('no such checkpoint');
  });

  it('rejects a Runner that came back on a different baseline', async () => {
    const url = await fakeRunner(() => ({ instanceId: 'after', dirty: false, checkpointId: 'v1' }));
    expect((await patient(url).confirmCleanup(jobResult())).reason).toContain('v1 instead of v2');
  });

  it('trusts the workspace wipe only when no checkpoint is configured', async () => {
    const c = client('http://127.0.0.1:1');
    expect((await c.confirmCleanup(jobResult({ cleanupCheckpointId: null }))).confirmed).toBe(true);
    expect((await c.confirmCleanup(jobResult({ cleanupConfirmed: false }))).confirmed).toBe(false);
  });
});

describe('RunnerClient dispatch', () => {
  it('waits for a ready Runner, then sends the shared secret', async () => {
    let calls = 0;
    let secret: unknown;
    const url = await fakeRunner(
      () => ({ ok: true, ready: ++calls >= 3 }),
      (s) => (secret = s)
    );
    await patient(url).run({} as RunnerJobRequest);
    expect(calls).toBe(3);
    expect(secret).toBe('s3cret');
  });

  it('never sends a job to an uncleaned or unreachable Runner', async () => {
    let ran = false;
    const url = await fakeRunner(() => ({ ok: true, ready: false, dirty: true }), () => (ran = true));
    await expect(client(url).run({} as RunnerJobRequest)).rejects.toThrow('uncleaned');
    expect(ran).toBe(false);
    await expect(client('http://127.0.0.1:1').run({} as RunnerJobRequest)).rejects.toThrow('unreachable');
  });

  it('runs exclusive work one at a time and keeps going after a failure', async () => {
    const c = client('http://127.0.0.1:1');
    const log: string[] = [];
    const job = (name: string, fail = false) =>
      c.exclusive(async () => {
        log.push(`${name}+`);
        await new Promise((r) => setTimeout(r, 15));
        log.push(`${name}-`);
        if (fail) throw new Error(name);
      });
    await Promise.allSettled([job('a', true), job('b'), job('c')]);
    expect(log).toEqual(['a+', 'a-', 'b+', 'b-', 'c+', 'c-']);
  });
});

describe('Runner configuration', () => {
  it('resolves the Runner URL', () => {
    expect(resolveRunnerUrl({ RUNNER_MODE: 'embedded', RUNNER_URL: 'http://x' })).toBe('');
    expect(resolveRunnerUrl({ RUNNER_URL: ' http://x/ ' })).toBe('http://x');
    expect(resolveRunnerUrl({ VERCEL: '1' })).toBe('');
    expect(resolveRunnerUrl({})).toBe('http://127.0.0.1:4200');
  });

  it('counts third-party credentials but not the Runner secret', () => {
    expect(countCredentialEnvKeys({ RUNNER_SHARED_SECRET: 'a', PATH: '/bin', AI_API_KEY: '' })).toBe(0);
    expect(countCredentialEnvKeys({ GITHUB_TOKEN: 'a', PINECONE_API_KEY: 'b' })).toBe(2);
  });
});
