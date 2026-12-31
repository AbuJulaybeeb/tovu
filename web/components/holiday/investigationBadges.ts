import type { CleanupStatus, Investigation } from '../../../shared/types.js';

export interface BadgeDef {
  text: string;
  className: string;
}

export function investigationBadge(inv: Investigation): BadgeDef {
  if (inv.securityStatus === 'QUARANTINED') return { text: 'QUARANTINED', className: ' retro-badge--dark' };
  if (inv.status === 'NEEDS_REVIEW') return { text: 'NEEDS REVIEW', className: ' retro-badge--danger' };
  if (inv.verdict === 'REPRODUCED') return { text: 'REPRODUCED', className: ' retro-badge--success' };
  if (inv.verdict === 'NOT_REPRODUCED') return { text: 'NOT REPRODUCED', className: ' retro-badge--warning' };
  if (inv.verdict === 'UNCLEAR') return { text: 'UNCLEAR', className: ' retro-badge--danger' };
  return { text: inv.status.replace(/_/g, ' '), className: '' };
}

export function cleanupBadge(cleanup: CleanupStatus): BadgeDef {
  if (cleanup === 'CONFIRMED') return { text: 'CLEANUP CONFIRMED', className: ' retro-badge--success' };
  if (cleanup === 'FAILED') return { text: 'CLEANUP FAILED', className: ' retro-badge--danger' };
  return { text: 'CLEANUP PENDING', className: ' retro-badge--warning' };
}
