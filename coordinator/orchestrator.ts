import { EventEmitter } from 'node:events';
import type {
  Investigation,
  InvestigationEvent,
  RunnerJobRequest,
  RunnerJobResponse,
} from '../shared/types.js';
import {
  appendEvent,
  getInvestigation,
  nextInvestigationId,
  saveInvestigation,
} from './db.js';
import { fetchGitHubIssue, githubUrl, parseGitHubIssueUrl } from '../connectors/github.js';
import { packageNameOf, preparePullRequest, UnsupportedProjectError } from '../connectors/pull-request.js';
import { isPullRequest, showVersion, sidesOf } from '../shared/labels.js';
import { latestReleaseAt, prepareNpmPackagesForRunner } from '../connectors/npm.js';
import { findPotentialDuplicates, indexInvestigationInPinecone, ownerTag } from '../connectors/pinecone.js';
import { analyzeGitHubIssue } from './analyzer.js';
import { addedCode, inspectContentForSecurity } from './security.js';
import {
  buildPoliteMaintainerReply,
  buildPullRequestReply,
  evaluateDeterministicVerdict,
  evaluatePullRequest,
} from './verdict.js';
import { resolveRunnerUrl, RunnerClient } from './runner-client.js';
import { investigationsOf, ownerOf } from './usage.js';
import type { Viewer } from './auth.js';
import { executeRunnerJob } from '../runner/sandbox.js';

export const sseBus = new EventEmitter();
sseBus.setMaxListeners(100);

const RUNNER_URL = resolveRunnerUrl();
const RUNNER_SECRET = process.env.RUNNER_SHARED_SECRET || 'tovu-local-runner-secret';
const runner = RUNNER_URL ? new RunnerClient(RUNNER_URL, RUNNER_SECRET) : null;

function emitEvent(
  investigationId: string,
  phase: InvestigationEvent['phase'],
  level: InvestigationEvent['level'],
  message: string
): void {
  const evt = appendEvent(investigationId, phase, level, message);
  sseBus.emit(`event:${investigationId}`, evt);
}

function updateAndBroadcast(inv: Investigation): void {
  inv.updatedAt = new Date().toISOString();
  saveInvestigation(inv);
  sseBus.emit(`state:${inv.id}`, inv);
}

export interface CreateInvestigationInput {
  issueUrl: string;
  packageName?: string;
  reportedVersion?: string;
  customTestCode?: string;
}

export async function createAndStartInvestigation(
  input: CreateInvestigationInput,
  viewer: Viewer
): Promise<Investigation> {
  const parsed = parseGitHubIssueUrl(input.issueUrl);
  const id = nextInvestigationId();
  const now = new Date().toISOString();

  const inv: Investigation = {
    id,
    issueUrl: parsed.canonicalUrl,
    repository: parsed.repository,
    issueNumber: parsed.issueNumber,
    issueTitle: `Loading ${parsed.repository}#${parsed.issueNumber}...`,
    issueAuthor: '',
    issueState: 'unknown',
    issueBody: '',
    packageName: input.packageName?.trim() || null,
    reportedVersion: input.reportedVersion?.trim() || null,
    latestVersion: null,
    status: 'QUEUED',
    verdict: 'PENDING',
    verdictReason: 'Investigation queued.',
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
    createdAt: now,
    updatedAt: now,
    durationMs: null,
  };

  saveInvestigation(inv);
  emitEvent(id, 'QUEUED', 'info', `Investigation ${id} created for ${parsed.repository}#${parsed.issueNumber}`);

  // On Vercel serverless, await pipeline inside the request lifecycle so the function doesn't freeze before completion
  if (process.env.VERCEL) {
    await runPreExecutionPipeline(id, input, viewer);
    return getInvestigation(id) || inv;
  }

  // On persistent servers (local / Fly.io Sprite), run asynchronously so SSE streams live telemetry immediately
  void runPreExecutionPipeline(id, input, viewer);
  return inv;
}

async function runPreExecutionPipeline(
  id: string,
  input: CreateInvestigationInput,
  viewer: Viewer
): Promise<void> {
  const startedAt = Date.now();
  const inv = getInvestigation(id);
  if (!inv) return;

  try {
    // 1. ANALYSING — Fetch live GitHub issue
    inv.status = 'ANALYSING';
    updateAndBroadcast(inv);
    emitEvent(id, 'ANALYSING', 'info', `Fetching live GitHub ${parseGitHubIssueUrl(inv.issueUrl).kind === 'pull' ? 'pull request' : 'issue'} ${inv.repository}#${inv.issueNumber}...`);

    const parsed = parseGitHubIssueUrl(inv.issueUrl);
    const ghIssue = await fetchGitHubIssue(parsed);

    inv.issueTitle = ghIssue.title;
    inv.issueAuthor = ghIssue.author;
    inv.issueState = ghIssue.state;
    inv.issueBody = ghIssue.body;
    const pr = ghIssue.pullRequest;
    if (pr) {
      // GitHub also opens a pull request under /issues/<number>.
      inv.issueUrl = githubUrl(inv.repository, 'pull', inv.issueNumber);
      inv.pullRequest = { number: pr.number, baseSha: pr.baseSha, headSha: pr.headSha, paths: pr.paths };
      ghIssue.repoPackageName = (await packageNameOf(inv.repository, pr).catch(() => null)) ?? ghIssue.repoPackageName;
    }
    updateAndBroadcast(inv);

    emitEvent(
      id,
      'ANALYSING',
      'success',
      `Loaded "${ghIssue.title}" by @${ghIssue.author} (${ghIssue.state})`
    );

    if (pr) {
      emitEvent(id, 'ANALYSING', 'info', `The pull request changes ${pr.paths.length} file(s): ${pr.paths.slice(0, 4).join(', ')}${pr.paths.length > 4 ? '…' : ''}`);
    }

    // Check semantic duplicate memory (Pinecone or local cosine)
    const duplicates = await findPotentialDuplicates(inv, investigationsOf(viewer), viewer.operator ? null : ownerTag(viewer.userId));
    if (duplicates.length > 0) {
      inv.potentialDuplicates = duplicates;
      emitEvent(
        id,
        'CONNECTOR',
        'info',
        `Semantic memory found ${duplicates.length} related past investigation(s) (top similarity: ${Math.round(duplicates[0].similarity * 100)}%).`
      );
      updateAndBroadcast(inv);
    }

    // Extract package, version, and generate minimal JS reproduction test
    const analysis = await analyzeGitHubIssue(ghIssue, {
      packageName: input.packageName,
      reportedVersion: input.reportedVersion,
      customTestCode: input.customTestCode,
    });

    inv.analysisMode = analysis.analysisMode;
    inv.packageName = analysis.packageName;
    inv.reportedVersion = analysis.reportedVersion;
    inv.extractedSummary = analysis.summary;
    inv.expectedBehavior = analysis.expectedBehavior;
    inv.actualBehavior = analysis.actualBehavior;
    inv.generatedTest = analysis.generatedTest;

    if (analysis.aiError) {
      emitEvent(id, 'ANALYSING', 'warn', 'The AI did not answer, so only code already in the issue can be tested.');
    } else if (analysis.analysisMode === 'llm') {
      emitEvent(id, 'ANALYSING', 'success', analysis.sufficientInformation ? `AI read the ${pr ? 'pull request' : 'issue'} and wrote a minimal test.` : `AI read the ${pr ? 'pull request' : 'issue'} and found nothing that can be tested in plain Node.js.`);
    }

    // 2. INSPECTING — Scan issue body + generated test for prompt injection / hostile payloads
    inv.status = 'INSPECTING';
    updateAndBroadcast(inv);
    emitEvent(id, 'INSPECTING', 'info', 'Running security & prompt-injection inspection on issue text and test script...');

    const fullIssueText = `${ghIssue.title}\n${ghIssue.body}\n${ghIssue.comments.join('\n')}`;
    const flags = inspectContentForSecurity(fullIssueText, analysis.generatedTest, pr ? addedCode(pr.files) : '');
    inv.securityFlags = flags;

    if (flags.length > 0) {
      inv.securityStatus = 'FLAGGED';
      inv.status = 'NEEDS_REVIEW';
      inv.verdict = 'UNCLEAR';
      inv.verdictReason = `Security inspector flagged ${flags.length} suspicious pattern(s): ${flags.map((f) => f.category).join(', ')}. Execution paused pending human approval.`;
      inv.durationMs = Date.now() - startedAt;
      updateAndBroadcast(inv);

      emitEvent(
        id,
        'SECURITY',
        'warn',
        `SECURITY GATE TRIGGERED: ${flags.length} flag(s) detected (${flags.map((f) => f.id).join(', ')}). Awaiting explicit human approval before touching Runner Sprite.`
      );
      return;
    }

    emitEvent(id, 'SECURITY', 'success', 'Security inspection passed with 0 flags.');

    if (!analysis.sufficientInformation || !analysis.packageName || !analysis.generatedTest) {
      inv.status = 'INSUFFICIENT_INFORMATION';
      inv.verdict = 'UNCLEAR';
      inv.verdictReason =
        analysis.insufficientReason || 'Issue lacks sufficient information to build a deterministic JS test.';
      // Asking for a version and input data makes no sense for, say, a documentation change.
      if (!pr) inv.suggestedReply = buildPoliteMaintainerReply({
        issueAuthor: inv.issueAuthor,
        packageName: inv.packageName || inv.repository,
        reportedVersion: inv.reportedVersion || 'unknown',
        latestVersion: null,
        evaluation: {
          verdict: 'UNCLEAR',
          reason: inv.verdictReason,
          fixedInLatest: false,
          stillPresentInLatest: false,
        },
      });
      inv.durationMs = Date.now() - startedAt;
      updateAndBroadcast(inv);
      emitEvent(id, 'INSUFFICIENT_INFORMATION', 'warn', inv.verdictReason);
      return;
    }

    if (!pr && !inv.reportedVersion && ghIssue.createdAt) {
      inv.reportedVersion = await latestReleaseAt(analysis.packageName, ghIssue.createdAt).catch(() => null);
      if (inv.reportedVersion) {
        updateAndBroadcast(inv);
        emitEvent(id, 'ANALYSING', 'info', `The issue names no version, so TOVU tests ${inv.reportedVersion}, the newest release on the day it was opened.`);
      }
    }

    // Proceed straight into isolated Runner execution
    await executeApprovedInvestigation(id, startedAt);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    inv.status = 'EXECUTION_FAILED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = `Investigation failed before execution: ${msg}`;
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);
    emitEvent(id, 'EXECUTION_FAILED', 'error', msg);
  }
}

export async function approveAndExecuteInvestigation(
  id: string,
  action: 'approve' | 'quarantine'
): Promise<Investigation> {
  const inv = getInvestigation(id);
  if (!inv) {
    throw new Error(`Investigation ${id} not found.`);
  }
  if (inv.status !== 'NEEDS_REVIEW') {
    throw new Error(`Investigation ${id} is in state ${inv.status} and does not require review.`);
  }

  if (action === 'quarantine') {
    inv.securityStatus = 'QUARANTINED';
    inv.status = 'COMPLETED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = 'Quarantined by reviewer due to suspicious or hostile content. Code was never executed.';
    inv.cleanupStatus = 'CONFIRMED';
    updateAndBroadcast(inv);
    emitEvent(id, 'SECURITY', 'warn', 'Investigation QUARANTINED by human reviewer. Runner was never invoked.');
    return inv;
  }

  inv.securityStatus = 'APPROVED_BY_HUMAN';
  // Leave NEEDS_REVIEW now: execution may queue behind another job, and a second approve
  // in the meantime must not run this one twice.
  inv.status = 'PREPARING';
  updateAndBroadcast(inv);
  emitEvent(
    id,
    'SECURITY',
    'warn',
    'Human reviewer approved execution inside air-gapped Runner Sprite (outbound network blocked, 0 keys).'
  );

  if (process.env.VERCEL) {
    await executeApprovedInvestigation(id, Date.now());
    return getInvestigation(id) || inv;
  }

  void executeApprovedInvestigation(id, Date.now());
  return inv;
}

function executeApprovedInvestigation(id: string, startedAt: number): Promise<void> {
  const execute = () => runApprovedInvestigation(id, startedAt);
  return runner ? runner.exclusive(execute) : execute();
}

async function runApprovedInvestigation(id: string, startedAt: number): Promise<void> {
  const inv = getInvestigation(id);
  if (!inv || !inv.packageName || !inv.generatedTest) return;

  try {
    // 3. PREPARING — Coordinator downloads real npm tarballs so Runner stays 100% air-gapped
    inv.status = 'PREPARING';
    updateAndBroadcast(inv);
    emitEvent(
      id,
      'PREPARING',
      'info',
      isPullRequest(inv)
        ? `Coordinator downloading ${inv.packageName} as it was before the pull request and with it, so the Runner stays offline...`
        : `Coordinator downloading real npm tarballs for "${inv.packageName}" (reported: ${inv.reportedVersion || 'latest'}) so Runner stays offline...`
    );

    const source = inv.pullRequest
      ? await preparePullRequest(inv.repository, inv.pullRequest, inv.packageName, inv.reportedVersion)
      : null;
    const prepared = source ?? (await prepareNpmPackagesForRunner(inv.packageName, inv.reportedVersion));
    if (source?.note) emitEvent(id, 'PREPARING', 'warn', source.note);
    const asked = inv.reportedVersion?.replace(/^[v^~=\s]+/, '').trim();
    if (asked && !`${prepared.resolvedReportedVersion}.`.startsWith(`${asked}.`)) {
      emitEvent(
        id,
        'PREPARING',
        'warn',
        `${inv.packageName}@${asked} is not published on npm. Testing ${prepared.resolvedReportedVersion} instead.`
      );
    }
    if (prepared.dependencyCount > 0) {
      emitEvent(
        id,
        'PREPARING',
        'info',
        `Packed ${prepared.dependencyCount} ${prepared.dependencyCount === 1 ? 'dependency' : 'dependencies'} of ${inv.packageName}@${prepared.resolvedReportedVersion} for offline use.`
      );
    }
    inv.reportedVersion = prepared.resolvedReportedVersion;
    inv.latestVersion = prepared.resolvedLatestVersion;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      'PREPARING',
      'success',
      prepared.latestPackage
        ? `Prepared ${inv.packageName}: ${showVersion(prepared.resolvedReportedVersion)} and ${showVersion(prepared.latestPackage.version)}.`
        : `Prepared ${inv.packageName}: ${showVersion(prepared.resolvedReportedVersion)}${source ? '' : ' (already the latest version)'}.`
    );

    // 4. EXECUTING — Send job to Isolated Runner Sprite
    inv.status = 'EXECUTING';
    updateAndBroadcast(inv);
    emitEvent(
      id,
      'RUNNER',
      'info',
      runner
        ? `Dispatching 3x isolated runs per version to the Runner (${RUNNER_URL})...`
        : 'Dispatching 3x isolated runs per version to the embedded sandbox...'
    );

    const runnerReq: RunnerJobRequest = {
      investigationId: inv.id,
      packageName: inv.packageName,
      testCode: inv.generatedTest,
      runsPerVersion: 3,
      timeoutMs: Number(process.env.RUNNER_TIMEOUT_MS || 8000),
      reportedPackage: prepared.reportedPackage,
      latestPackage: prepared.latestPackage,
    };

    let runnerData: RunnerJobResponse;
    if (runner) {
      runnerData = await runner.run(runnerReq);
    } else {
      emitEvent(
        id,
        'RUNNER',
        'info',
        'Executing inside isolated child-process sandbox (air-gapped net-guard, stripped env, /tmp ephemeral wipe)...'
      );
      runnerData = await executeRunnerJob(runnerReq);
    }
    inv.reportedRuns = runnerData.reportedRuns;
    inv.latestRuns = runnerData.latestRuns;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      'RUNNER',
      'info',
      `${sidesOf(inv).before}, ${showVersion(runnerData.reportedRuns.version)}: ${runnerData.reportedRuns.bugReproducedCount}/${runnerData.reportedRuns.totalRuns} reproduced, ${runnerData.reportedRuns.passedWithoutBugCount}/${runnerData.reportedRuns.totalRuns} passed.`
    );

    if (runnerData.latestRuns) {
      emitEvent(
        id,
        'RUNNER',
        'info',
        `${sidesOf(inv).after}, ${showVersion(runnerData.latestRuns.version)}: ${runnerData.latestRuns.bugReproducedCount}/${runnerData.latestRuns.totalRuns} reproduced, ${runnerData.latestRuns.passedWithoutBugCount}/${runnerData.latestRuns.totalRuns} passed.`
      );
    }

    const blockedTotal =
      runnerData.reportedRuns.attempts.reduce((s, a) => s + a.networkBlockedAttempts, 0) +
      (runnerData.latestRuns?.attempts.reduce((s, a) => s + a.networkBlockedAttempts, 0) || 0);

    if (blockedTotal > 0) {
      emitEvent(
        id,
        'SECURITY',
        'warn',
        `Air-gap guard actively intercepted ${blockedTotal} outbound network / privileged API attempt(s) inside Runner!`
      );
    }

    if (runnerData.cleanupCheckpointId) {
      emitEvent(id, 'CLEANUP', 'info', `Runner restoring checkpoint ${runnerData.cleanupCheckpointId}...`);
    }
    const cleanup = runner
      ? await runner.confirmCleanup(runnerData)
      : { confirmed: runnerData.cleanupConfirmed, elapsedMs: 0, reason: 'a run workspace could not be wiped' };
    inv.cleanupCheckpointId = runnerData.cleanupCheckpointId;
    inv.cleanupStatus = cleanup.confirmed ? 'CONFIRMED' : 'FAILED';

    const restored = runnerData.cleanupCheckpointId
      ? `Runner restored to checkpoint ${runnerData.cleanupCheckpointId} and verified clean in ${(cleanup.elapsedMs / 1000).toFixed(1)}s.`
      : 'Runner workspaces wiped (no Sprite checkpoint configured).';
    emitEvent(
      id,
      'CLEANUP',
      cleanup.confirmed ? 'success' : 'error',
      cleanup.confirmed ? restored : `Runner cleanup could not be verified: ${cleanup.reason}.`
    );

    // 5. EVALUATING — Deterministic Verdict Engine (pure code)
    inv.status = 'EVALUATING';
    updateAndBroadcast(inv);

    const evaluation = source
      ? evaluatePullRequest(runnerData.reportedRuns, runnerData.latestRuns, source.note)
      : evaluateDeterministicVerdict(runnerData.reportedRuns, runnerData.latestRuns);
    inv.verdict = evaluation.verdict;
    inv.verdictReason = evaluation.reason;
    inv.suggestedReply = source
      ? buildPullRequestReply(inv.issueAuthor, inv.packageName, evaluation)
      : buildPoliteMaintainerReply({
          issueAuthor: inv.issueAuthor,
          packageName: inv.packageName,
          reportedVersion: inv.reportedVersion,
          latestVersion: inv.latestVersion,
          evaluation,
        });

    inv.status = cleanup.confirmed ? 'COMPLETED' : 'CLEANUP_FAILED';
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);

    emitEvent(
      id,
      inv.status,
      inv.verdict === 'REPRODUCED' ? 'success' : inv.verdict === 'NOT_REPRODUCED' ? 'info' : 'warn',
      `Deterministic Verdict: ${inv.verdict} — ${inv.verdictReason}`
    );

    // Index in Pinecone memory if configured
    void indexInvestigationInPinecone(inv, ownerTag(ownerOf(id)));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const unsupported = err instanceof UnsupportedProjectError;
    inv.status = unsupported ? 'UNSUPPORTED_PROJECT' : 'EXECUTION_FAILED';
    inv.verdict = 'UNCLEAR';
    inv.verdictReason = unsupported ? msg : `Execution failed: ${msg}`;
    inv.durationMs = Date.now() - startedAt;
    updateAndBroadcast(inv);
    emitEvent(id, inv.status, unsupported ? 'warn' : 'error', msg);
  }
}
