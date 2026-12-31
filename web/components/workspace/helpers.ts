import type {
  CleanupStatus,
  Investigation,
  SecurityFlag,
  SecurityStatus,
  Verdict,
  VersionRunSummary,
} from '../../../shared/types.js';

/** Exact flat JSON shape returned by GET /api/investigations/:id/evidence. */
export interface EvidencePayload {
  id: string;
  verdict: Verdict;
  verdictReason: string;
  securityStatus: SecurityStatus;
  securityFlags: SecurityFlag[];
  generatedTest: string;
  reportedRuns: VersionRunSummary | null;
  latestRuns: VersionRunSummary | null;
  cleanupStatus: CleanupStatus;
  cleanupCheckpointId: string | null;
  suggestedReply: string;
  markdownReport: string;
}

export function mergeEvidencePayload(
  base: Investigation,
  payload: Partial<EvidencePayload>
): Investigation {
  return {
    ...base,
    verdict: payload.verdict ?? base.verdict,
    verdictReason: payload.verdictReason ?? base.verdictReason,
    securityStatus: payload.securityStatus ?? base.securityStatus,
    securityFlags: Array.isArray(payload.securityFlags) ? payload.securityFlags : base.securityFlags,
    generatedTest: typeof payload.generatedTest === 'string' ? payload.generatedTest : base.generatedTest,
    reportedRuns: payload.reportedRuns !== undefined ? payload.reportedRuns : base.reportedRuns,
    latestRuns: payload.latestRuns !== undefined ? payload.latestRuns : base.latestRuns,
    cleanupStatus: payload.cleanupStatus ?? base.cleanupStatus,
    cleanupCheckpointId:
      payload.cleanupCheckpointId !== undefined
        ? payload.cleanupCheckpointId
        : base.cleanupCheckpointId,
    suggestedReply:
      typeof payload.suggestedReply === 'string' ? payload.suggestedReply : base.suggestedReply,
  };
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Follows new lines by scrolling the box itself; `scrollIntoView` would move the whole page. */
export function scrollToEnd(box: HTMLElement | null): void {
  box?.scrollTo({ top: box.scrollHeight });
}
