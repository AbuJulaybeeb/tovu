/**
 * TOVU Deterministic Verdict Engine
 *
 * The AI model generates and explains tests, but application logic strictly
 * determines the final verdict from 3 clean execution attempts per version.
 */

export function getVerdict(runs) {
  if (!Array.isArray(runs) || runs.length !== 3 || runs.some((run) => !run || !run.valid)) {
    return "UNCLEAR";
  }

  if (runs.every((run) => run.matchesReportedFailure === true)) {
    return "REPRODUCED";
  }

  if (runs.every((run) => run.completedSteps === true && run.matchesReportedFailure === false)) {
    return "NOT_REPRODUCED";
  }

  return "UNCLEAR";
}

export function summarizeVersionVerdicts({
  reportedVersion,
  latestVersion,
  reportedRuns,
  latestRuns,
}) {
  const reported = getVerdict(reportedRuns);
  const latest = getVerdict(latestRuns);

  let overall = "UNCLEAR";
  let summary =
    "Execution evidence was insufficient, inconsistent, or encountered a setup error. Manual review is recommended.";

  if (reported === "REPRODUCED" && latest === "REPRODUCED") {
    overall = "REPRODUCED";
    summary = `Reproduced on both reported (${reportedVersion}) and latest (${latestVersion}) versions across all 3 clean runs each.`;
  } else if (reported === "REPRODUCED" && latest === "NOT_REPRODUCED") {
    overall = "REPRODUCED";
    summary = `Reproduced on reported version (${reportedVersion}), but not reproduced on latest (${latestVersion}). This issue may already be resolved in the latest release.`;
  } else if (reported === "NOT_REPRODUCED" && latest === "NOT_REPRODUCED") {
    overall = "NOT_REPRODUCED";
    summary = `All 3 clean runs completed without triggering the reported failure on ${reportedVersion} and ${latestVersion}. Note: NOT_REPRODUCED does not imply the report is fake or invalid.`;
  } else if (reported === "NOT_REPRODUCED" && latest === "REPRODUCED") {
    overall = "REPRODUCED";
    summary = `Not reproduced on reported version (${reportedVersion}), but reproduced on latest (${latestVersion}) across all 3 clean runs.`;
  }

  return {
    overall,
    reported,
    latest,
    summary,
  };
}

