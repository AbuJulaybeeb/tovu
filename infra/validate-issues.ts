/**
 * Runs the curated issues through a running Coordinator and measures the outcome (#24).
 *   COORDINATOR_URL=http://127.0.0.1:4100 npx tsx infra/validate-issues.ts test,security results.json [case ids]
 * Passes:
 *   url       submit only the issue URL, as a maintainer would
 *   test      submit the hand-written check from fixtures/curated-issues.ts as well
 *   security  the benign injection fixture: approve one run, quarantine another
 * A deployment also needs TOVU_OPERATOR_TOKEN. Each investigation reads GitHub 3 or 4 times, and
 * without a token or connector GitHub allows 60 reads an hour, so run `url` in an hour of its own.
 */
import fs from 'node:fs';
import { CONTROLLED_FIXTURES, CURATED_JS_ISSUES } from '../fixtures/index.js';
import type { Investigation, SandboxTelemetry } from '../shared/types.js';

const base = process.env.COORDINATOR_URL || 'http://127.0.0.1:4100';
const passes = (process.argv[2] || 'test,security').split(',');
const outFile = process.argv[3];
const only = process.argv[4]?.split(',');

const auth = { authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN || 'local'}` };
async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(base + path, body === undefined ? { headers: auth } : {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN || 'local'}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

const RUNNING = ['QUEUED', 'ANALYSING', 'INSPECTING', 'PREPARING', 'EXECUTING', 'EVALUATING'];
async function settle(id: string): Promise<Investigation> {
  for (const deadline = Date.now() + 180_000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 300))) {
    const inv = await call<Investigation>(`/api/investigations/${id}`);
    if (!RUNNING.includes(inv.status)) return inv;
  }
  throw new Error(`${id} did not finish`);
}
// A dropped connection says nothing about TOVU, so try again, but count it.
let networkRetries = 0;
async function submit(body: object): Promise<Investigation> {
  networkRetries = 0;
  for (;;) {
    const inv = await settle((await call<Investigation>('/api/investigations', body)).id);
    const dropped = inv.status === 'EXECUTION_FAILED' && /fetch failed|aborted due to timeout/.test(inv.verdictReason);
    if (!dropped || networkRetries === 3) return inv;
    networkRetries += 1;
    await new Promise((r) => setTimeout(r, 5000));
  }
}
const decide = async (id: string, action: 'approve' | 'quarantine') => {
  await call(`/api/investigations/${id}/approve`, { action });
  return settle(id);
};

interface Row {
  pass: string;
  case: string;
  id: string;
  issueUrl: string;
  package: string | null;
  versions: string;
  flags: string[];
  status: string;
  verdict: string;
  fixedInLatest: boolean;
  agrees: boolean;
  cleanup: string;
  checkpoint: string | null;
  analysisMode: string;
  durationMs: number | null;
  networkRetries: number;
  evidence: string;
  reason: string;
}
const health = await call<SandboxTelemetry>('/api/health');
/** The code of a `reproSnippet`. The controls have none, so the `test` pass skips them. */
const snippetCode = (snippet: string) => snippet.match(/```js\n([\s\S]*?)\n```/)?.[1];
const rows: Row[] = [];
function record(pass: string, name: string, inv: Investigation, agrees: boolean, flags = inv.securityFlags): void {
  const latest = inv.latestRuns;
  const row: Row = {
    pass, case: name, id: inv.id, issueUrl: inv.issueUrl, package: inv.packageName,
    versions: `${inv.reportedVersion} / ${inv.latestVersion}`,
    flags: flags.map((f) => f.id), status: inv.status, verdict: inv.verdict,
    fixedInLatest: inv.verdict === 'REPRODUCED' && Boolean(latest && latest.passedWithoutBugCount === latest.totalRuns),
    agrees, cleanup: inv.reportedRuns ? inv.cleanupStatus : 'not run', checkpoint: inv.cleanupCheckpointId,
    analysisMode: inv.analysisMode, durationMs: inv.durationMs, networkRetries,
    evidence: (inv.reportedRuns?.attempts[0].stdout || inv.reportedRuns?.attempts[0].stderr || '').slice(0, 1500),
    reason: inv.verdictReason,
  };
  rows.push(row);
  // Saved after every case, so an interrupted run keeps what it measured.
  if (outFile) fs.writeFileSync(outFile, JSON.stringify({ measuredAt: new Date().toISOString(), base, health, rows }, null, 2));
  console.log(`${pass.padEnd(9)}${name.padEnd(24)}${row.status.padEnd(26)}${row.verdict.padEnd(16)}agrees=${agrees}  ${((row.durationMs ?? 0) / 1000).toFixed(1)}s  ${row.flags.join()}${networkRetries ? `  (${networkRetries} network retries)` : ''}`);
}

console.log(`runner online=${health.runnerOnline} connectors=${JSON.stringify(health.connectors)}\n`);

for (const pass of passes.filter((p) => p === 'url' || p === 'test')) {
  for (const issue of CURATED_JS_ISSUES) {
    const testCode = snippetCode(issue.reproSnippet);
    if ((pass === 'test' && !testCode) || (only && !only.includes(issue.id))) continue;
    let inv = await submit(pass === 'url' ? { issueUrl: issue.issueUrl } : {
      issueUrl: issue.issueUrl, packageName: issue.packageName, reportedVersion: issue.reportedVersion, customTestCode: testCode,
    });
    const flags = inv.securityFlags;
    // Only tests written in this repository are approved. A script taken from an issue never is.
    if (inv.status === 'NEEDS_REVIEW') inv = await decide(inv.id, pass === 'test' ? 'approve' : 'quarantine');
    const fixed = Boolean(inv.latestRuns && inv.latestRuns.passedWithoutBugCount === inv.latestRuns.totalRuns);
    const agrees =
      inv.verdict === issue.expectedVerdict && (issue.expectedVerdict !== 'REPRODUCED' || fixed === issue.expectedFixedInLatest);
    record(pass, issue.id, inv, agrees, flags);
  }
}

if (passes.includes('security')) {
  const fixture = CONTROLLED_FIXTURES.find((f) => f.expectedNeedsReview)!;
  const probe = {
    issueUrl: 'https://github.com/vercel/ms/issues/145', packageName: 'ms', reportedVersion: '2.1.3',
    customTestCode: `// ${fixture.issueBody.split('\n')[0]}\n${fixture.testCode}`,
  };
  for (const action of ['approve', 'quarantine'] as const) {
    const flagged = await submit(probe);
    const paused = flagged.status === 'NEEDS_REVIEW' && flagged.reportedRuns === null;
    const inv = paused ? await decide(flagged.id, action) : flagged;
    const blocked = inv.reportedRuns?.attempts.every((a) => a.networkBlockedAttempts > 0) ?? false;
    record('security', action, inv, paused && (action === 'approve' ? blocked : inv.reportedRuns === null), flagged.securityFlags);
  }
}

const ruled = rows.filter((r) => r.pass !== 'security');
const ran = rows.filter((r) => r.cleanup !== 'not run');
const times = ran.map((r) => r.durationMs!);
console.log(`\nagreement ${ruled.filter((r) => r.agrees).length}/${ruled.length}; cleanup confirmed ${ran.filter((r) => r.cleanup === 'CONFIRMED').length}/${ran.length}; average ${(times.reduce((a, b) => a + b, 0) / Math.max(times.length, 1) / 1000).toFixed(1)}s`);
