import { describe, expect, it } from 'vitest';
import type { Investigation } from '../shared/types.js';
import { isSafeHttpUrl, mergeEvidencePayload } from '../web/components/workspace/helpers.js';

const BASE_INV: Investigation = {
  id: 'inv-test-1',
  issueUrl: 'https://github.com/npm/node-semver/issues/564',
  repository: 'npm/node-semver',
  issueNumber: 564,
  issueTitle: 'Whitespace ReDoS',
  issueAuthor: 'reporter',
  issueState: 'open',
  issueBody: 'body',
  packageName: 'semver',
  reportedVersion: '7.5.1',
  latestVersion: '7.5.4',
  status: 'COMPLETED',
  verdict: 'PENDING',
  verdictReason: 'stale',
  securityStatus: 'NO_FLAGS',
  securityFlags: [],
  analysisMode: 'deterministic',
  extractedSummary: 'summary',
  expectedBehavior: 'fast',
  actualBehavior: 'slow',
  generatedTest: '// old',
  reportedRuns: null,
  latestRuns: null,
  potentialDuplicates: [],
  suggestedReply: 'old reply',
  cleanupStatus: 'PENDING',
  cleanupCheckpointId: null,
  boxExport: null,
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
  durationMs: 1200,
};

describe('Workspace page helpers (R-01, R-05)', () => {
  it('merges the flat GET /api/investigations/:id/evidence payload into Investigation', () => {
    const merged = mergeEvidencePayload(BASE_INV, {
      id: 'inv-test-1',
      verdict: 'REPRODUCED',
      verdictReason: 'Reproduced 3/3 on 7.5.1 and fixed 3/3 on 7.5.4',
      generatedTest: 'console.log("repro");',
      cleanupStatus: 'CONFIRMED',
      cleanupCheckpointId: 'v1',
      suggestedReply: 'Confirmed fixed in 7.5.4',
    });

    expect(merged.verdict).toBe('REPRODUCED');
    expect(merged.verdictReason).toContain('Reproduced 3/3');
    expect(merged.generatedTest).toBe('console.log("repro");');
    expect(merged.cleanupStatus).toBe('CONFIRMED');
    expect(merged.cleanupCheckpointId).toBe('v1');
    expect(merged.suggestedReply).toBe('Confirmed fixed in 7.5.4');
    // Preserves fields not present on the flat /evidence payload
    expect(merged.repository).toBe('npm/node-semver');
    expect(merged.issueTitle).toBe('Whitespace ReDoS');
  });

  it('allows only http/https Box export URLs and blocks javascript: / data: schemes', () => {
    expect(isSafeHttpUrl('https://app.box.com/file/12345')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:4100/vault/report.md')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
    expect(isSafeHttpUrl(undefined)).toBe(false);
  });
});
