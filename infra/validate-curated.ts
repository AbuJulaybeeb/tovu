/**
 * The honest score: gives a deployed Coordinator nothing but the URL of each curated issue, so the
 * AI has to read it and write the test, and compares the verdict with what the maintainers found.
 *   COORDINATOR_URL=http://127.0.0.1:18100 npx tsx infra/validate-curated.ts [first] [last]
 * Needs TOVU_OPERATOR_TOKEN. Prints a Markdown table, one row per issue.
 */
import { CURATED_JS_ISSUES } from '../fixtures/curated-issues.js';
import type { Investigation } from '../shared/types.js';

const base = process.env.COORDINATOR_URL!;
const headers = { 'content-type': 'application/json', authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN}` };
const DONE = ['COMPLETED', 'EXECUTION_FAILED', 'CLEANUP_FAILED', 'INSUFFICIENT_INFORMATION', 'NEEDS_REVIEW', 'UNSUPPORTED_PROJECT'];
const [first = 1, last = CURATED_JS_ISSUES.length] = process.argv.slice(2).map(Number);

let agreed = 0;
const rows = CURATED_JS_ISSUES.slice(first - 1, last);
for (const item of rows) {
  const created = await fetch(`${base}/api/investigations`, { method: 'POST', headers, body: JSON.stringify({ issueUrl: item.issueUrl }) });
  let inv = (await created.json()) as Investigation;
  if (!created.ok) throw new Error(JSON.stringify(inv));
  for (const end = Date.now() + 150_000; !DONE.includes(inv.status) && Date.now() < end; await new Promise((r) => setTimeout(r, 1000))) {
    inv = (await (await fetch(`${base}/api/investigations/${inv.id}`, { headers })).json()) as Investigation;
  }
  const fixed = inv.reportedRuns?.bugReproducedCount === 3 && inv.latestRuns?.passedWithoutBugCount === 3;
  const ok = inv.verdict === item.expectedVerdict && (item.expectedVerdict !== 'REPRODUCED' || fixed === item.expectedFixedInLatest);
  if (ok) agreed++;
  const proof = inv.reportedRuns?.attempts[0]?.stdout.split('\n').find((l) => l.includes('TOVU_BUG')) ?? inv.verdictReason ?? '';
  const versions = inv.reportedRuns ? `${inv.reportedVersion} ${inv.reportedRuns.bugReproducedCount}/3, ${inv.latestVersion} ${inv.latestRuns?.bugReproducedCount ?? '-'}/3` : '-';
  console.log(`| ${item.repository}#${item.issueNumber} | ${item.expectedVerdict} | ${inv.verdict} (${inv.status}) | ${ok ? 'yes' : 'no'} | ${versions} | ${inv.analysisMode} | ${Math.round((inv.durationMs ?? 0) / 1000)}s | ${inv.id} ${proof.replace(/[|\n]/g, ' ').slice(0, 170)} |`);
}
console.log(`\n${agreed}/${rows.length} agree with the maintainers`);
