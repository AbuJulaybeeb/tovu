import type { Investigation } from '../shared/types.js';
import { authedFetch, readFetch } from './auth.js';

/** Investigation actions shared by both interface modes. Each rejects with a message to show. */

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error || `${fallback} (HTTP ${res.status})`);
  return data;
}

const pathFor = (id: string, action: string) => `/api/investigations/${encodeURIComponent(id)}/${action}`;

export async function reviewInvestigation(id: string, action: 'approve' | 'quarantine'): Promise<Investigation> {
  const res = await authedFetch(pathFor(id, 'approve'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  return readJson(res, `Could not ${action} this investigation`);
}

export async function exportToBox(id: string): Promise<Investigation> {
  const res = await authedFetch(pathFor(id, 'export'), { method: 'POST' });
  return (await readJson<{ investigation: Investigation }>(res, 'Could not export to Box')).investigation;
}

export async function downloadReport(id: string): Promise<void> {
  const res = await readFetch(pathFor(id, 'evidence'));
  const { markdownReport } = await readJson<{ markdownReport: string }>(res, 'Could not download the report');
  const url = URL.createObjectURL(new Blob([markdownReport], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${id}-evidence-report.md`;
  link.click();
  URL.revokeObjectURL(url);
}
