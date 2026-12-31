import { describe, expect, it } from 'vitest';
import {
  CONTROLLED_FIXTURES,
  CURATED_JS_ISSUES,
  packFixtureTarballBase64,
} from '../fixtures/index.js';
import { inspectContentForSecurity } from '../coordinator/security.js';
import { analyzeGitHubIssue } from '../coordinator/analyzer.js';
import { buildPoliteMaintainerReply, evaluateDeterministicVerdict } from '../coordinator/verdict.js';
import { fetchGitHubIssue, parseGitHubIssueUrl } from '../connectors/github.js';
import { executeRunnerJob } from '../runner/sandbox.js';

describe('[BA-5] Controlled Fixtures (All Verdicts + Scene 4 Security Demo)', () => {
  it('covers REPRODUCED, fixed-in-latest, NOT_REPRODUCED, UNCLEAR, and NEEDS_REVIEW', () => {
    const ids = CONTROLLED_FIXTURES.map((f) => f.id);
    expect(ids).toContain('fx-reproduced-open');
    expect(ids).toContain('fx-fixed-in-latest');
    expect(ids).toContain('fx-not-reproduced');
    expect(ids).toContain('fx-unclear-runtime-error');
    expect(ids).toContain('fx-needs-review-scene4');
  });

  for (const fx of CONTROLLED_FIXTURES) {
    it(`executes ${fx.id} (${fx.label}) end-to-end with expected outcome`, async () => {
      const flags = inspectContentForSecurity(`${fx.issueTitle}\n${fx.issueBody}`, fx.testCode);

      if (fx.expectedNeedsReview) {
        expect(flags.length).toBeGreaterThan(0);
        const categories = new Set(flags.map((f) => f.category));
        expect(categories.has('PROMPT_INJECTION')).toBe(true);
        expect(categories.has('NETWORK_EXFILTRATION')).toBe(true);
      } else {
        expect(flags).toHaveLength(0);
      }

      const reportedTar = await packFixtureTarballBase64(
        fx.packageName,
        fx.reportedVersion,
        fx.reportedCode
      );
      const latestTar =
        fx.latestVersion && fx.latestCode
          ? await packFixtureTarballBase64(fx.packageName, fx.latestVersion, fx.latestCode)
          : null;

      const runnerResult = await executeRunnerJob({
        investigationId: `TOVU-${fx.id.toUpperCase()}`,
        packageName: fx.packageName,
        testCode: fx.testCode,
        runsPerVersion: 3,
        timeoutMs: 5000,
        reportedPackage: {
          name: fx.packageName,
          version: fx.reportedVersion,
          tarballBase64: reportedTar,
        },
        latestPackage:
          latestTar && fx.latestVersion
            ? { name: fx.packageName, version: fx.latestVersion, tarballBase64: latestTar }
            : null,
      });

      expect(runnerResult.cleanupConfirmed).toBe(true);
      expect(runnerResult.runnerIsolation.networkBlocked).toBe(true);
      expect(runnerResult.runnerIsolation.envKeysCount).toBe(0);

      const evaluation = evaluateDeterministicVerdict(
        runnerResult.reportedRuns,
        runnerResult.latestRuns
      );
      expect(evaluation.verdict).toBe(fx.expectedVerdict);
      expect(evaluation.fixedInLatest).toBe(fx.expectedFixedInLatest);

      const reply = buildPoliteMaintainerReply({
        issueAuthor: 'reporter',
        packageName: fx.packageName,
        reportedVersion: fx.reportedVersion,
        latestVersion: fx.latestVersion,
        evaluation,
      });
      expect(reply).toContain('@reporter');
      expect(reply).toContain(fx.packageName);
    }, 15000);
  }
});

describe('[BA-5] Curated 10 Real Public JavaScript GitHub Issues', () => {
  it('provides 10 unique curated JS issues with valid GitHub URLs and expected verdicts', () => {
    expect(CURATED_JS_ISSUES).toHaveLength(10);
    const urls = new Set(CURATED_JS_ISSUES.map((i) => i.issueUrl));
    expect(urls.size).toBe(10);

    for (const item of CURATED_JS_ISSUES) {
      const parsed = parseGitHubIssueUrl(item.issueUrl);
      expect(parsed.repository).toBe(item.repository);
      expect(parsed.issueNumber).toBe(item.issueNumber);
      expect(['REPRODUCED', 'NOT_REPRODUCED', 'UNCLEAR']).toContain(item.expectedVerdict);
    }
  });

  it('passes pre-execution security inspection and deterministic analysis for every curated issue', async () => {
    for (const item of CURATED_JS_ISSUES) {
      const flags = inspectContentForSecurity(`${item.title}\n${item.reproSnippet}`, '');
      expect(flags).toHaveLength(0);

      const analysis = await analyzeGitHubIssue({
        owner: item.repository.split('/')[0],
        repo: item.repository.split('/')[1],
        repository: item.repository,
        issueNumber: item.issueNumber,
        title: item.title,
        body: item.reproSnippet,
        author: 'community-user',
        state: 'closed',
        comments: [],
        repoPackageName: item.packageName,
      });

      // The two controls have no snippet, because nothing about them can run in plain Node.js.
      expect(analysis.sufficientInformation).toBe(item.expectedVerdict !== 'UNCLEAR');
      if (!analysis.sufficientInformation) continue;
      expect(analysis.packageName).toBe(item.packageName);
      expect(analysis.reportedVersion).toBe(item.reportedVersion);
      expect(analysis.generatedTest).toContain(`require('${item.packageName}`);
    }
  });

  // Opt-in live check: LIVE_GITHUB_VERIFY=1 npx vitest run tests/fixtures.test.ts
  it.skipIf(!process.env.LIVE_GITHUB_VERIFY)(
    'fetches all 10 curated issues live from GitHub API and confirms matching titles & closed state',
    async () => {
      for (const item of CURATED_JS_ISSUES) {
        const live = await fetchGitHubIssue(parseGitHubIssueUrl(item.issueUrl));
        expect(live.state).toBe('closed');
        expect(live.title).toBe(item.title);
      }
    },
    30000
  );
});
