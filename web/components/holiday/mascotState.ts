import type { Investigation, InvestigationStatus } from '../../../shared/types.js';

/**
 * Mascot states required by Issue #14.
 * These are presentation states derived from the real Investigation data.
 */
export type MascotState =
  | 'idle'
  | 'scanning'
  | 'NEEDS_REVIEW'
  | 'REPRODUCED'
  | 'NOT_REPRODUCED'
  | 'CONFIRMED';

export type MascotTone = 'neutral' | 'info' | 'danger' | 'success' | 'warning';

export interface MascotStateMeta {
  /** Short label shown on the companion card. */
  label: string;
  /** Plain-language line that describes the real state to the user. */
  message: string;
  /** Semantic tone used by badges and accents. */
  tone: MascotTone;
}

export const MASCOT_STATE_META: Record<MascotState, MascotStateMeta> = {
  idle: {
    label: 'Idle',
    message: 'Standing by for the next bug report.',
    tone: 'neutral',
  },
  scanning: {
    label: 'Scanning',
    message: 'Reading the issue and checking it for security flags.',
    tone: 'info',
  },
  NEEDS_REVIEW: {
    label: 'Needs review',
    message: 'The security gate flagged this report. Human review is needed.',
    tone: 'danger',
  },
  REPRODUCED: {
    label: 'Reproduced',
    message: 'The bug reproduced 3/3. The evidence is ready.',
    tone: 'success',
  },
  NOT_REPRODUCED: {
    label: 'Not reproduced',
    message: 'The runs came back clean. The bug did not reproduce.',
    tone: 'warning',
  },
  CONFIRMED: {
    label: 'Cleanup confirmed',
    message: 'The runner was wiped and restored to a clean checkpoint.',
    tone: 'success',
  },
};

/** Real Investigation.status values that mean work is still in progress. */
const ACTIVE_STATUSES: ReadonlySet<InvestigationStatus> = new Set<InvestigationStatus>([
  'QUEUED',
  'ANALYSING',
  'INSPECTING',
  'PREPARING',
  'EXECUTING',
  'EVALUATING',
]);

/** Returns the most recently updated investigation, or null for empty input. */
export function getLatestInvestigation(
  investigations: Investigation[] | null | undefined
): Investigation | null {
  if (!Array.isArray(investigations) || investigations.length === 0) return null;

  let latest: Investigation | null = null;
  let latestTime = -Infinity;

  for (const inv of investigations) {
    if (!inv) continue;
    const raw = inv.updatedAt || inv.createdAt;
    const time = raw ? Date.parse(raw) : NaN;
    const safeTime = Number.isFinite(time) ? time : 0;
    if (latest === null || safeTime >= latestTime) {
      latest = inv;
      latestTime = safeTime;
    }
  }

  return latest;
}

/**
 * Maps real investigation state to a mascot presentation state.
 *
 * Priority:
 * 1. Any unresolved security concern (NEEDS_REVIEW status or FLAGGED security
 *    status) -> NEEDS_REVIEW. This outranks scanning so an alert is never
 *    hidden by another investigation's active state.
 * 2. Any active investigation (queued, analysing, inspecting, preparing,
 *    executing, evaluating) -> scanning.
 * 3. Latest investigation with confirmed cleanup -> CONFIRMED. This is shown
 *    even when that investigation also has a reproduced or not-reproduced
 *    verdict, so the cleanup confirmation stays visible.
 * 4. Latest investigation verdict -> REPRODUCED / NOT_REPRODUCED.
 * 5. Anything else, including missing or unknown values -> idle.
 */
export function deriveMascotState(
  investigations: Investigation[] | null | undefined
): MascotState {
  if (!Array.isArray(investigations) || investigations.length === 0) return 'idle';

  const valid = investigations.filter(Boolean);

  if (
    valid.some((inv) => inv.status === 'NEEDS_REVIEW' || inv.securityStatus === 'FLAGGED')
  ) {
    return 'NEEDS_REVIEW';
  }

  if (valid.some((inv) => ACTIVE_STATUSES.has(inv.status))) {
    return 'scanning';
  }

  const latest = getLatestInvestigation(valid);
  if (!latest) return 'idle';

  if (latest.cleanupStatus === 'CONFIRMED') return 'CONFIRMED';
  if (latest.verdict === 'REPRODUCED') return 'REPRODUCED';
  if (latest.verdict === 'NOT_REPRODUCED') return 'NOT_REPRODUCED';

  return 'idle';
}

/** Maps a mascot tone to the existing scoped Holiday badge classes. */
export function mascotBadgeClass(tone: MascotTone): string {
  switch (tone) {
    case 'info':
      return ' retro-badge--info';
    case 'danger':
      return ' retro-badge--danger';
    case 'success':
      return ' retro-badge--success';
    case 'warning':
      return ' retro-badge--warning';
    default:
      return '';
  }
}
