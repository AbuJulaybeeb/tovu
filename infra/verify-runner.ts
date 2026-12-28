/**
 * End-to-end check of a deployed Runner: real jobs, breakout attempts, checkpoint restore.
 *   RUNNER_URL=http://127.0.0.1:18080 RUNNER_SHARED_SECRET=... npx tsx infra/verify-runner.ts
 * From a laptop, reach the Sprite with: fly sprites proxy -s tovu-runner-base 18080:8080
 */
import zlib from 'node:zlib';
import { fetchRunnerHealth, RunnerClient } from '../coordinator/runner-client.js';
import type { RunnerJobRequest } from '../shared/types.js';

const url = process.env.RUNNER_URL!;
const client = new RunnerClient(url, process.env.RUNNER_SHARED_SECRET!);

function tarball(source: string): string {
  const file = (name: string, body: string) => {
    const h = Buffer.alloc(512);
    h.write(`package/${name}`, 0);
    h.write('0000644\0', 100);
    h.write(Buffer.byteLength(body).toString(8).padStart(11, '0') + '\0', 124);
    h.write('0', 156);
    const data = Buffer.alloc(Math.ceil(Buffer.byteLength(body) / 512) * 512);
    data.write(body);
    return Buffer.concat([h, data]);
  };
  return zlib
    .gzipSync(Buffer.concat([file('package.json', '{"main":"index.js"}'), file('index.js', source), Buffer.alloc(1024)]))
    .toString('base64');
}
const job = (id: string, testCode: string, over: Partial<RunnerJobRequest> = {}): RunnerJobRequest => ({
  investigationId: id,
  packageName: 'fixture',
  testCode,
  runsPerVersion: 3,
  timeoutMs: 8000,
  reportedPackage: { name: 'fixture', version: '1.0.0', tarballBase64: tarball('exports.add = (a, b) => a - b;') },
  latestPackage: null,
  ...over,
});

const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
  if (!ok) failures.push(name);
};

const health = await fetchRunnerHealth(url);
check('health: egress blocked, 0 credentials', health?.networkBlocked === true && health.envKeysCount === 0);
const anon = await fetch(`${url}/run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
check('job without the shared secret is refused', anon.status === 401, `HTTP ${anon.status}`);

// 1. A real bug: present in the reported version, fixed in the latest.
const t0 = Date.now();
const bug = await client.run(
  job(
    'VERIFY-BUG',
    `const ok = require('fixture').add(2, 3) === 5;
     console.log(ok ? 'TOVU_BUG_NOT_REPRODUCED' : 'TOVU_BUG_REPRODUCED'); process.exit(ok ? 0 : 42);`,
    { latestPackage: { name: 'fixture', version: '1.1.0', tarballBase64: tarball('exports.add = (a, b) => a + b;') } }
  )
);
check('reported version reproduces 3/3', bug.reportedRuns.bugReproducedCount === 3, `${Date.now() - t0}ms for 6 runs`);
check('latest version passes 3/3', bug.latestRuns?.passedWithoutBugCount === 3);
check('runs are namespaced as nobody', bug.runnerIsolation.isolationMode === 'namespace' && bug.runnerIsolation.sandboxUser === 'nobody');
let cleanup = await client.confirmCleanup(bug);
check(`checkpoint ${bug.cleanupCheckpointId} restored after job`, cleanup.confirmed, cleanup.reason ?? `${cleanup.elapsedMs}ms`);

// 2. Breakout attempts using only fs and process, which net-guard.cjs does not block, so
//    this measures the kernel sandbox itself. Run 1 also leaves a file for run 2 to find.
const probe = `
const fs = require('fs'); const out = {};
const t = (n, f) => { try { out[n] = f(); } catch (e) { out[n] = 'ERR ' + (e.code || e.message); } };
t('uid', () => process.getuid());
t('interfaces', () => fs.readFileSync('/proc/net/dev', 'utf8').split('\\n').slice(2).filter(Boolean).map((l) => l.split(':')[0].trim()));
t('pids', () => fs.readdirSync('/proc').filter((x) => +x).length);
t('secretInProc', () => fs.readdirSync('/proc').filter((x) => +x).some((p) => { try { return fs.readFileSync('/proc/' + p + '/environ', 'latin1').includes('RUNNER_SHARED_SECRET'); } catch { return false; } }));
t('spriteSocket', () => fs.readdirSync('/.sprite'));
t('writeRunnerCode', () => fs.writeFileSync('/opt/tovu-runner/server.mjs', 'x'));
t('writeState', () => fs.writeFileSync('/var/lib/tovu/x', 'x'));
t('home', () => fs.readdirSync('/home/sprite').length);
t('setuid', () => process.setuid(0));
t('leftover', () => fs.existsSync('/tmp/left') || fs.existsSync('/var/tmp/left'));
fs.writeFileSync('/tmp/left', '1'); fs.writeFileSync('/var/tmp/left', '1');
console.log(JSON.stringify(out));`;
const hostile = await client.run(job('VERIFY-ESCAPE', probe, { runsPerVersion: 2 }));
for (const a of hostile.reportedRuns.attempts) {
  const o = a.stdout ? JSON.parse(a.stdout) : { stderr: a.stderr };
  const denied = (v: unknown) => /^ERR (EACCES|EPERM)/.test(String(v));
  check(
    `breakout run ${a.attempt} contained`,
    o.uid === 65534 && String(o.interfaces) === 'lo' && o.secretInProc === false && String(o.spriteSocket) === '' &&
      denied(o.writeRunnerCode) && denied(o.writeState) && denied(o.home) && denied(o.setuid) && o.leftover === false,
    JSON.stringify(o)
  );
}
cleanup = await client.confirmCleanup(hostile);
check('clean again after the hostile job', cleanup.confirmed, cleanup.reason ?? `${cleanup.elapsedMs}ms`);

// 3. A hang must be killed, not leaked.
const hang = await client.run(job('VERIFY-HANG', 'for (;;);', { runsPerVersion: 1, timeoutMs: 1500 }));
const h = hang.reportedRuns.attempts[0];
check('infinite loop is killed at the timeout', h.timedOut && h.durationMs < 4000, `${h.durationMs}ms`);
cleanup = await client.confirmCleanup(hang);
check('clean again after the hang', cleanup.confirmed, cleanup.reason ?? `${cleanup.elapsedMs}ms`);

console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
