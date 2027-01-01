import type { Verdict, VersionRunSummary } from '../shared/types.js';

export interface VerdictEvaluation {
  verdict: Verdict;
  reason: string;
  fixedInLatest: boolean;
  stillPresentInLatest: boolean;
}

/** Printed by the harness when a snippet ran to its end but never looked at a result. */
export const UNCHECKED_NOTE = 'Snippet ran without an error, but it does not check any result.';

/**
 * Deterministic Verdict Engine — Pure code decides, NEVER the LLM.
 *
 * Rules:
 * - REPRODUCED: 3/3 (100% of runs) on reportedVersion reproduced the reported bug with 0 errors/timeouts/blocks.
 * - NOT_REPRODUCED: 3/3 (100% of runs) on reportedVersion passed cleanly without triggering the bug.
 * - UNCLEAR: the test checks no result, any run timed out, triggered a sandbox security block, threw an unrelated runtime/setup error,
 *            or runs disagreed (flaky/non-deterministic).
 */
export function evaluateDeterministicVerdict(
  reported: VersionRunSummary,
  latest: VersionRunSummary | null
): VerdictEvaluation {
  const total = reported.totalRuns;
  const anyBlocked = reported.attempts.some((a) => a.networkBlockedAttempts > 0);
  const anyTimeout = reported.attempts.some((a) => a.timedOut);

  if (anyBlocked) {
    return {
      verdict: 'UNCLEAR',
      reason: `Sandbox security guard blocked outbound network or privileged API call during execution on v${reported.version}. Investigation halted safely without trusting output.`,
      fixedInLatest: false,
      stillPresentInLatest: false,
    };
  }

  if (anyTimeout) {
    return {
      verdict: 'UNCLEAR',
      reason: `Execution exceeded sandbox timeout on v${reported.version} (${reported.errorCount}/${total} failed runs).`,
      fixedInLatest: false,
      stillPresentInLatest: false,
    };
  }

  if (reported.bugReproducedCount === total && total > 0) {
    const fixedInLatest = Boolean(
      latest && latest.passedWithoutBugCount === latest.totalRuns && latest.totalRuns > 0
    );
    const stillPresentInLatest = Boolean(
      latest && latest.bugReproducedCount === latest.totalRuns && latest.totalRuns > 0
    );

    if (fixedInLatest && latest) {
      return {
        verdict: 'REPRODUCED',
        reason: `Reproduced in ${reported.bugReproducedCount}/${total} isolated runs on reported v${reported.version}, and confirmed FIXED (${latest.passedWithoutBugCount}/${latest.totalRuns} passing) on latest v${latest.version}.`,
        fixedInLatest: true,
        stillPresentInLatest: false,
      };
    }

    if (stillPresentInLatest && latest) {
      return {
        verdict: 'REPRODUCED',
        reason: `Reproduced in ${reported.bugReproducedCount}/${total} isolated runs on v${reported.version} and STILL reproduces (${latest.bugReproducedCount}/${latest.totalRuns}) on latest v${latest.version}.`,
        fixedInLatest: false,
        stillPresentInLatest: true,
      };
    }

    return {
      verdict: 'REPRODUCED',
      reason: `Deterministically reproduced in ${reported.bugReproducedCount}/${total} isolated sandbox runs on v${reported.version}.`,
      fixedInLatest: false,
      stillPresentInLatest: false,
    };
  }

  if (reported.passedWithoutBugCount === total && total > 0) {
    if (reported.attempts.every((a) => a.stdout.includes(UNCHECKED_NOTE))) {
      return {
        verdict: 'UNCLEAR',
        reason: `The snippet ran ${total}/${total} times on v${reported.version} without an error, but it does not check any result, so this neither confirms nor rules out the reported bug.`,
        fixedInLatest: false,
        stillPresentInLatest: false,
      };
    }
    return {
      verdict: 'NOT_REPRODUCED',
      reason: `Executed the reported steps ${total}/${total} times on v${reported.version} with 0 failures. The reported bug did not trigger in an isolated environment.`,
      fixedInLatest: false,
      stillPresentInLatest: false,
    };
  }

  if (reported.bugReproducedCount > 0 && reported.passedWithoutBugCount > 0) {
    return {
      verdict: 'UNCLEAR',
      reason: `Non-deterministic outcome on v${reported.version}: ${reported.bugReproducedCount}/${total} reproduced, ${reported.passedWithoutBugCount}/${total} passed. Marked UNCLEAR for maintainer review.`,
      fixedInLatest: false,
      stillPresentInLatest: false,
    };
  }

  return {
    verdict: 'UNCLEAR',
    reason: `Test execution encountered an unrelated setup or runtime error in ${reported.errorCount}/${total} runs on v${reported.version}.`,
    fixedInLatest: false,
    stillPresentInLatest: false,
  };
}

/**
 * The same test on the code before and after a pull request. Each side is judged by the rules
 * above; this only says what the pair means. `note` explains why the second side is missing.
 */
export function evaluatePullRequest(
  before: VersionRunSummary,
  after: VersionRunSummary | null,
  note: string | null
): VerdictEvaluation {
  const old = evaluateDeterministicVerdict(before, null);
  const now = after && evaluateDeterministicVerdict(after, null);
  const runs = (s: VersionRunSummary) => `${s.bugReproducedCount}/${s.totalRuns}`;
  const result = (verdict: Verdict, reason: string, fixed = false, present = false): VerdictEvaluation => ({
    verdict,
    reason,
    fixedInLatest: fixed,
    stillPresentInLatest: present,
  });

  if (old.verdict === 'UNCLEAR') return result('UNCLEAR', `Before the pull request: ${old.reason}`);
  if (!after || !now) {
    const found = old.verdict === 'REPRODUCED' ? 'The problem shows' : 'The problem does not show';
    return result(old.verdict, `${found} in the published release ${before.version} (${runs(before)} runs). ${note ?? ''}`.trim());
  }
  if (now.verdict === 'UNCLEAR') {
    return result('UNCLEAR', `The problem shows in ${runs(before)} runs before the pull request, but the test gave no clear result with it: ${now.reason}`);
  }
  if (old.verdict === 'REPRODUCED') {
    return now.verdict === 'NOT_REPRODUCED'
      ? result('REPRODUCED', `The pull request fixes the problem: it shows in ${runs(before)} runs before the change and in ${runs(after)} with it.`, true)
      : result('REPRODUCED', `The pull request does not fix the problem: it shows in ${runs(before)} runs before the change and still in ${runs(after)} with it.`, false, true);
  }
  return now.verdict === 'REPRODUCED'
    ? result('REPRODUCED', `The pull request introduces the problem: it shows in ${runs(before)} runs before the change and in ${runs(after)} with it.`, false, true)
    : result('NOT_REPRODUCED', `The test passes both before the pull request and with it, so it does not show what the change does.`);
}

export function buildPullRequestReply(author: string, packageName: string, evaluation: VerdictEvaluation): string {
  return [
    `Hi ${author ? `@${author}` : 'there'}, thanks for this pull request!`,
    '',
    `We ran one minimal test of \`${packageName}\` three times in an isolated environment on the code before this change, and three times with it where that was possible.`,
    '',
    evaluation.reason,
    '',
    evaluation.fixedInLatest
      ? 'The test is attached, in case it is useful as a regression test.'
      : 'If the test misses the point of the change, could you share a short snippet that shows the difference?',
  ].join('\n');
}

export function buildPoliteMaintainerReply(params: {
  issueAuthor: string;
  packageName: string;
  reportedVersion: string;
  latestVersion: string | null;
  evaluation: VerdictEvaluation;
}): string {
  const { issueAuthor, packageName, reportedVersion, latestVersion, evaluation } = params;
  const mention = issueAuthor ? `@${issueAuthor}` : 'there';

  if (evaluation.verdict === 'REPRODUCED' && evaluation.fixedInLatest && latestVersion) {
    return [
      `Hi ${mention}, thanks for reporting this!`,
      '',
      `We ran a minimal isolated reproduction against \`${packageName}@${reportedVersion}\` (3/3 runs confirmed the issue) and also tested \`${packageName}@${latestVersion}\` (3/3 runs passed cleanly).`,
      '',
      `It looks like this has already been resolved in \`v${latestVersion}\`. Could you try upgrading to \`${packageName}@${latestVersion}\` and let us know if you still run into this?`,
    ].join('\n');
  }

  if (evaluation.verdict === 'REPRODUCED') {
    const latestNote =
      evaluation.stillPresentInLatest && latestVersion
        ? ` and confirmed it still reproduces on the latest release (\`v${latestVersion}\`)`
        : '';
    return [
      `Hi ${mention}, thank you for the clear report!`,
      '',
      `We reproduced this deterministically in 3/3 isolated sandbox runs against \`${packageName}@${reportedVersion}\`${latestNote}.`,
      '',
      `We've attached a minimal reproduction test case so a maintainer can jump straight into fixing it.`,
    ].join('\n');
  }

  if (evaluation.verdict === 'NOT_REPRODUCED') {
    return [
      `Hi ${mention}, thanks for taking the time to file this issue.`,
      '',
      `We ran a minimal test based on the reported steps 3/3 times against \`${packageName}@${reportedVersion}\` in a clean Node.js environment, and the issue did not trigger under those conditions.`,
      '',
      `Could you share a minimal runnable snippet, Node.js version, or any extra configuration/input needed so we can re-verify?`,
    ].join('\n');
  }

  return [
    `Hi ${mention}, thanks for reporting this!`,
    '',
    `We attempted to reproduce this in an isolated environment against \`${packageName}@${reportedVersion}\`, but the outcome was inconclusive (${evaluation.reason}).`,
    '',
    `If you can share the exact package version, input data, and expected vs. actual output, we'd be glad to take another look.`,
  ].join('\n');
}
