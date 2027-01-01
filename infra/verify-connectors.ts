/**
 * Live connector check against the deployed Coordinator. Uploads one report to Box.
 *   COORDINATOR_URL=http://127.0.0.1:18100 npx tsx infra/verify-connectors.ts
 * Needs TOVU_OPERATOR_TOKEN, the same value the Coordinator was deployed with.
 * From a laptop: fly sprites proxy -s tovu-coordinator 18100:8080
 */
import type { BoxExportRecord, Investigation, SandboxTelemetry } from '../shared/types.js';

const base = process.env.COORDINATOR_URL!;
const auth = { authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN}` };
const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
  if (!ok) failures.push(name);
};
const call = async <T>(path: string, body?: unknown) =>
  (await (await fetch(base + path, body === undefined ? { headers: auth } : {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.TOVU_OPERATOR_TOKEN}` }, body: JSON.stringify(body),
  })).json()) as T;

const TERMINAL = ['COMPLETED', 'EXECUTION_FAILED', 'CLEANUP_FAILED', 'INSUFFICIENT_INFORMATION', 'NEEDS_REVIEW'];
async function investigate(body: object): Promise<Investigation> {
  const { id } = await call<Investigation>('/api/investigations', body);
  for (const deadline = Date.now() + 120_000; Date.now() < deadline; await new Promise((r) => setTimeout(r, 500))) {
    const inv = await call<Investigation>(`/api/investigations/${id}`);
    if (TERMINAL.includes(inv.status)) return inv;
  }
  throw new Error(`${id} did not finish`);
}

const { connectors } = await call<SandboxTelemetry>('/api/health');
check('every integration is in connector mode', Object.values(connectors).every((m) => m === 'connector'), JSON.stringify(connectors));

const ms = {
  issueUrl: 'https://github.com/vercel/ms/issues/145', packageName: 'ms', reportedVersion: '2.1.2',
  customTestCode: `console.log('TOVU_BUG_NOT_REPRODUCED: ' + require('ms')('1s')); process.exit(0);`,
};
const first = await investigate(ms);
check('GitHub: issue loaded', first.issueTitle.length > 0 && first.issueAuthor !== 'reporter', `"${first.issueTitle}", ${first.status}`);

const { export: record, error } = await call<{ export?: BoxExportRecord; error?: string }>(`/api/investigations/${first.id}/export`, {});
check('Box: report uploaded', record?.mode === 'box-api' && Boolean(record.fileId), record?.webUrl ?? error);

// Pinecone indexes a finished run and is eventually consistent, so allow it a moment.
await new Promise((r) => setTimeout(r, 10_000));
const [again, ai] = await Promise.all([
  investigate(ms),
  investigate({ issueUrl: 'https://github.com/ljharb/qs/issues/669' }),
]);
check('Pinecone: earlier run found as a duplicate', Boolean(again.potentialDuplicates?.some((d) => d.source === 'pinecone')), JSON.stringify(again.potentialDuplicates?.map((d) => [d.investigationId, d.source, d.similarity])));
check('AI: read the issue and wrote a test that reproduces it', ai.analysisMode === 'llm' && ai.verdict === 'REPRODUCED', `analysisMode ${ai.analysisMode}, ${ai.status}, ${ai.verdict}`);

console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
