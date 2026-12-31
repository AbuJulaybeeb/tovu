import { db } from './db.js';
import type { Viewer } from './auth.js';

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
