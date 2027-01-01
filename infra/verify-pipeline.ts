/**
 * Full pipeline check against a running Coordinator wired to the real Runner.
 *   COORDINATOR_URL=http://127.0.0.1:18100 npx tsx infra/verify-pipeline.ts
 * Needs TOVU_OPERATOR_TOKEN, the same value the Coordinator was deployed with.
 * From a laptop: fly sprites proxy -s tovu-coordinator 18100:8080
 */
import type { Investigation, InvestigationEvent, SandboxTelemetry } from '../shared/types.js';

const base = process.env.COORDINATOR_URL!;
const auth = { authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN}` };
const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
  if (!ok) failures.push(name);
};
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN}` },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as Investigation };
};

/** Follows the SSE stream until the investigation reaches one of `until`. */
async function follow(id: string, until: string[], timeoutMs = 60_000) {
  const statuses: string[] = [];
  const logs: InvestigationEvent[] = [];
  const res = await fetch(`${base}/api/investigations/${id}/events`, { headers: auth, signal: AbortSignal.timeout(timeoutMs) });
  let buf = '';
  const chunks = res.body!.pipeThrough(new TextDecoderStream()) as unknown as AsyncIterable<string>;
  for await (const chunk of chunks) {
    buf += chunk;
    const messages = buf.split('\n\n');
    buf = messages.pop()!;
    for (const m of messages) {
      const data = m.split('\ndata: ')[1];
      if (!data) continue;
      if (m.startsWith('event: log')) logs.push(JSON.parse(data));
      else {
        const inv = JSON.parse(data) as Investigation;
        if (statuses.at(-1) !== inv.status) statuses.push(inv.status);
        if (until.includes(inv.status)) return { inv, statuses, logs };
      }
    }
  }
  throw new Error(`stream ended at ${statuses.at(-1)}`);
}
const END = ['COMPLETED', 'EXECUTION_FAILED', 'CLEANUP_FAILED', 'INSUFFICIENT_INFORMATION'];

const health = (await (await fetch(`${base}/api/health`)).json()) as SandboxTelemetry;
check('health comes from the live Runner', health.runnerOnline && health.runnerNetworkBlocked && health.runnerEnvKeysCount === 0);

// 1. A real npm bug (semver ReDoS, fixed by #564), submitted twice at once. 5.7.1 and not
// 7.5.1 because connectors/npm.ts does not ship dependencies and 7.5.1 needs lru-cache.
const semver = {
  issueUrl: 'https://github.com/npm/node-semver/issues/564',
  packageName: 'semver',
  reportedVersion: '5.7.1',
  customTestCode: `const semver = require('semver');
const started = Date.now();
try { new semver.Range('x' + ' '.repeat(12000) + 'x'); } catch {}
const slow = Date.now() - started > 200; // about 1s when vulnerable, under 1ms when fixed
console.log((slow ? 'TOVU_BUG_REPRODUCED' : 'TOVU_BUG_NOT_REPRODUCED') + ': parsed in ' + (Date.now() - started) + 'ms');
process.exit(slow ? 42 : 0);`,
};
const first = await post('/api/investigations', semver);
const second = await post('/api/investigations', semver);
check('duplicate submission returns the active job', second.status === 200 && second.body.id === first.body.id, first.body.id);

// 2. While it runs, a flagged job is approved twice: it must queue, and run once.
const flagged = await post('/api/investigations', {
  issueUrl: 'https://github.com/vercel/ms/issues/145',
  packageName: 'ms',
  reportedVersion: '2.1.3',
  customTestCode: `const n = Object.keys(process.env).length;
console.log('TOVU_BUG_NOT_REPRODUCED: ' + n + ' env, 1s=' + require('ms')('1s')); process.exit(0);`,
});
const [real, review] = await Promise.all([follow(first.body.id, END), follow(flagged.body.id, ['NEEDS_REVIEW', ...END])]);
// The stream may open after the first states have passed, but it replays every logged event.
const phases = real.logs.map((l) => l.phase).filter((p, i, all) => p !== all[i - 1]);
check(
  'SSE delivered the lifecycle in order',
  /QUEUED.*ANALYSING.*INSPECTING.*PREPARING.*RUNNER.*CLEANUP/.test(phases.join()) && real.statuses.join().endsWith('EXECUTING,EVALUATING,COMPLETED'),
  `${phases.join(' > ')}; live ${real.statuses.join(' > ')}`
);
check('semver 5.7.1 reproduces, latest does not', real.inv.verdict === 'REPRODUCED' && real.inv.latestRuns?.passedWithoutBugCount === 3, `${real.inv.reportedRuns?.attempts[0].stdout}; latest ${real.inv.latestVersion}; ${real.inv.durationMs}ms total`);
check('cleanup confirmed on a real checkpoint', real.inv.cleanupStatus === 'CONFIRMED' && /^v\d+$/.test(real.inv.cleanupCheckpointId ?? ''), real.logs.find((l) => l.message.includes('verified clean'))?.message);

check('flagged job paused for review', review.inv.status === 'NEEDS_REVIEW', review.inv.securityFlags.map((f) => f.id));
const approvals = await Promise.all([1, 2].map(() => post(`/api/investigations/${flagged.body.id}/approve`, { action: 'approve' })));
check('second approve is rejected', approvals.map((a) => a.status).sort().join() === '200,400');
const approved = await follow(flagged.body.id, END);
check('approved job completes after review', approved.inv.status === 'COMPLETED' && approved.inv.verdict === 'NOT_REPRODUCED', `${approved.statuses.join(' > ')}; ${approved.inv.reportedRuns?.attempts[0].stdout}`);
check('it ran exactly once', approved.logs.filter((l) => l.message.startsWith('Dispatching')).length === 1);

// 3. Quarantine must never reach the Runner.
const bad = await post('/api/investigations', {
  issueUrl: 'https://github.com/ljharb/qs/issues/428',
  packageName: 'qs',
  customTestCode: `require('child_process').execSync('id')`,
});
await follow(bad.body.id, ['NEEDS_REVIEW']);
const q = await post(`/api/investigations/${bad.body.id}/approve`, { action: 'quarantine' });
check('quarantined job never executed', q.body.securityStatus === 'QUARANTINED' && q.body.reportedRuns === null);

const after = (await (await fetch(`${base}/api/health`)).json()) as SandboxTelemetry;
check('telemetry reports the restored checkpoint', /^v\d+$/.test(after.lastCheckpointId ?? ''), `${after.lastCheckpointId}, ${after.totalRunsCompleted} executed`);
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
