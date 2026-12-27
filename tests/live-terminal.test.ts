import { describe, expect, it } from 'vitest';
import {
  checkpointPresentation,
  computeBlockedNetworkCount,
  isInvestigationEvent,
  isPhaseBadge,
  normalizeLevel,
} from '../web/components/holiday/LiveTerminalWindow.js';
import type { Investigation } from '../shared/types.js';

function makeInvestigation(overrides: Partial<Investigation> = {}): Investigation {
  return {
    id: 'TOVU-001',
    issueUrl: 'https://github.com/npm/node-semver/issues/564',
    repository: 'npm/node-semver',
    issueNumber: 564,
    issueTitle: 'Test issue',
    issueAuthor: 'octocat',
    issueState: 'open',
    issueBody: '',
    packageName: 'semver',
    reportedVersion: '7.5.1',
    latestVersion: '7.6.3',
    status: 'COMPLETED',
    verdict: 'REPRODUCED',
    verdictReason: '',
    securityStatus: 'NO_FLAGS',
    securityFlags: [],
    analysisMode: 'deterministic',
    extractedSummary: '',
    expectedBehavior: '',
    actualBehavior: '',
    generatedTest: '',
    reportedRuns: null,
    latestRuns: null,
    potentialDuplicates: [],
    suggestedReply: '',
    cleanupStatus: 'PENDING',
    cleanupCheckpointId: null,
    boxExport: null,
    createdAt: '2026-12-26T08:00:00.000Z',
    updatedAt: '2026-12-26T08:00:00.000Z',
    durationMs: null,
    ...overrides,
  };
}

describe('LiveTerminalWindow helpers', () => {
  it('validates investigation events and rejects malformed payloads', () => {
    const valid = {
      id: 1,
      investigationId: 'TOVU-001',
      timestamp: '2026-12-26T08:05:12.000Z',
      phase: 'RUNNER',
      level: 'info',
      message: '<script>alert(1)</script>',
    };
    expect(isInvestigationEvent(valid)).toBe(true);

    expect(isInvestigationEvent(null)).toBe(false);
    expect(isInvestigationEvent({ id: '1' })).toBe(false);
    expect(isInvestigationEvent({ ...valid, message: 42 })).toBe(false);
  });

  it('recognises only documented phase badges', () => {
    expect(isPhaseBadge('RUNNER')).toBe(true);
    expect(isPhaseBadge('CONNECTOR')).toBe(true);
    expect(isPhaseBadge('EXECUTING')).toBe(false);
    expect(isPhaseBadge(123)).toBe(false);
  });

  it('normalizes unknown log levels', () => {
    expect(normalizeLevel('error')).toBe('error');
    expect(normalizeLevel('anything')).toBe('unknown');
  });

  it('computes blocked network counts from run attempts', () => {
    const investigation = makeInvestigation({
      reportedRuns: {
        version: '7.5.1',
        label: 'reported',
        totalRuns: 3,
        bugReproducedCount: 3,
        passedWithoutBugCount: 0,
        errorCount: 0,
        attempts: [
          { attempt: 1, version: '7.5.1', exitCode: 0, timedOut: false, durationMs: 1, stdout: '', stderr: '', matchedBugSignature: true, networkBlockedAttempts: 2 },
        ],
      },
      latestRuns: {
        version: '7.6.3',
        label: 'latest',
        totalRuns: 3,
        bugReproducedCount: 0,
        passedWithoutBugCount: 3,
        errorCount: 0,
        attempts: [
          { attempt: 1, version: '7.6.3', exitCode: 0, timedOut: false, durationMs: 1, stdout: '', stderr: '', matchedBugSignature: false, networkBlockedAttempts: 1 },
        ],
      },
    });
    expect(computeBlockedNetworkCount(investigation)).toBe(3);
  });

  it('returns null blocked count when no runs exist', () => {
    expect(computeBlockedNetworkCount(makeInvestigation())).toBeNull();
    expect(computeBlockedNetworkCount(null)).toBeNull();
  });

  it('confirms checkpoint restoration only when cleanup is confirmed', () => {
    const confirmed = makeInvestigation({ cleanupStatus: 'CONFIRMED', cleanupCheckpointId: 'v1' });
    expect(checkpointPresentation(confirmed)).toMatchObject({ state: 'confirmed', label: 'Restored' });

    const pending = makeInvestigation({ cleanupStatus: 'PENDING', cleanupCheckpointId: null });
    expect(checkpointPresentation(pending)).toMatchObject({ state: 'pending', label: 'Pending' });

    const failed = makeInvestigation({ cleanupStatus: 'FAILED', cleanupCheckpointId: 'v1' });
    expect(checkpointPresentation(failed)).toMatchObject({ state: 'failed', label: 'Failed' });

    expect(checkpointPresentation(null)).toMatchObject({ state: 'unavailable', label: 'Unavailable' });
  });
});