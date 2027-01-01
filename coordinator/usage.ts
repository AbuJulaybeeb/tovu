import { db } from './db.js';
import type { Viewer } from './auth.js';
import type { Investigation } from '../shared/types.js';

/** Who started what. Kept out of the Investigation record, which anyone can read. */
db.exec(`
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    investigation_id TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_submissions_inv ON submissions(investigation_id);
`);

const DAY_MS = 24 * 60 * 60 * 1000;

function limit(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export class UsageLimitError extends Error {}

/**
 * Takes one of the viewer's investigations for the last 24 hours, or throws. The total cap
 * exists because accounts are free: it is what actually bounds the AI bill.
 */
export function reserveSubmission(viewer: Viewer): number {
  const since = Date.now() - DAY_MS;
  if (!viewer.operator) {
    const { mine, total } = db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(user_id = ?), 0) AS mine
         FROM submissions WHERE created_at > ? AND user_id != 'operator'`
      )
      .get(viewer.userId, since) as { mine: number; total: number };
    const perUser = limit('USAGE_LIMIT_PER_USER', 10);
    if (mine >= perUser) {
      throw new UsageLimitError(`You have used all ${perUser} investigations for the last 24 hours. Try again later.`);
    }
    if (total >= limit('USAGE_LIMIT_TOTAL', 100)) {
      throw new UsageLimitError('TOVU has reached its limit for the last 24 hours. Try again later.');
    }
  }
  const { lastInsertRowid } = db
    .prepare('INSERT INTO submissions (user_id, created_at) VALUES (?, ?)')
    .run(viewer.userId, Date.now());
  return Number(lastInsertRowid);
}

export function assignSubmission(reservation: number, investigationId: string): void {
  db.prepare('UPDATE submissions SET investigation_id = ? WHERE id = ?').run(investigationId, reservation);
}

/** Gives a reservation back when no investigation came of it. */
export function releaseSubmission(reservation: number): void {
  db.prepare('DELETE FROM submissions WHERE id = ?').run(reservation);
}

export function mayManage(viewer: Viewer, investigationId: string): boolean {
  if (viewer.operator) return true;
  return Boolean(
    db
      .prepare('SELECT 1 FROM submissions WHERE investigation_id = ? AND user_id = ?')
      .get(investigationId, viewer.userId)
  );
}

const parse = (rows: unknown[]) => (rows as Array<{ data_json: string }>).map((r) => JSON.parse(r.data_json) as Investigation);

/** The viewer's own investigations, newest first. Operators see everyone's. */
export function investigationsOf(viewer: Viewer): Investigation[] {
  return viewer.operator
    ? parse(db.prepare('SELECT data_json FROM investigations ORDER BY created_at DESC LIMIT 100').all())
    : parse(
        db
          .prepare(
            `SELECT data_json FROM investigations
             WHERE id IN (SELECT investigation_id FROM submissions WHERE user_id = ?)
             ORDER BY created_at DESC LIMIT 100`
          )
          .all(viewer.userId)
      );
}

/** A job of this viewer that is still running for the same issue, so a double click starts one. */
export function activeInvestigationOf(viewer: Viewer, issueUrl: string): Investigation | null {
  const [active] = parse(
    db
      .prepare(
        `SELECT data_json FROM investigations
         WHERE issue_url = ? AND status IN ('QUEUED','ANALYSING','INSPECTING','PREPARING','EXECUTING','EVALUATING')
           AND id IN (SELECT investigation_id FROM submissions WHERE user_id = ?)
         ORDER BY created_at DESC LIMIT 1`
      )
      .all(issueUrl, viewer.userId)
  );
  return active ?? null;
}

export function ownerOf(investigationId: string): string {
  const row = db.prepare('SELECT user_id FROM submissions WHERE investigation_id = ?').get(investigationId);
  return (row as { user_id: string } | undefined)?.user_id ?? 'unknown';
}
