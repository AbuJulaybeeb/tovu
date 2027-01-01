import { describe, expect, it } from 'vitest';
import { packageDirOf, runsFromSource } from '../connectors/pull-request.js';
import { describeDiff } from '../coordinator/analyzer.js';
import { addedCode, inspectContentForSecurity } from '../coordinator/security.js';
import { evaluatePullRequest } from '../coordinator/verdict.js';
import { isPullRequest, showVersion, sidesOf } from '../shared/labels.js';
import type { VersionRunSummary } from '../shared/types.js';

function runs(version: string, outcome: 'bug' | 'pass' | 'error'): VersionRunSummary {
  const attempts = [1, 2, 3].map((attempt) => ({
    attempt, version, exitCode: { bug: 42, pass: 0, error: 1 }[outcome], timedOut: false, durationMs: 1, stdout: '', stderr: '',
    matchedBugSignature: outcome === 'bug', networkBlockedAttempts: 0,
  }));
  const count = (o: string) => (o === outcome ? 3 : 0);
  return { version, label: 'reported', totalRuns: 3, bugReproducedCount: count('bug'), passedWithoutBugCount: count('pass'), errorCount: count('error'), attempts } as VersionRunSummary;
}

describe('pull requests', () => {
  it('say whether the change fixes the problem', () => {
    const verdict = (before: Parameters<typeof runs>[1], after: Parameters<typeof runs>[1] | null) =>
      evaluatePullRequest(runs('commit abc1234', before), after && runs('PR #7 (def5678)', after), after ? null : 'It needs a build step.');

    expect(verdict('bug', 'pass')).toMatchObject({ verdict: 'REPRODUCED', fixedInLatest: true, reason: expect.stringContaining('fixes the problem') });
    expect(verdict('bug', 'bug')).toMatchObject({ verdict: 'REPRODUCED', fixedInLatest: false, reason: expect.stringContaining('does not fix') });
    expect(verdict('pass', 'bug')).toMatchObject({ verdict: 'REPRODUCED', fixedInLatest: false, reason: expect.stringContaining('introduces') });
    expect(verdict('pass', 'pass').verdict).toBe('NOT_REPRODUCED');
    expect(verdict('bug', 'error').verdict).toBe('UNCLEAR');
    expect(verdict('error', 'pass').verdict).toBe('UNCLEAR');
    expect(verdict('bug', null).reason).toMatch(/published release.*needs a build step/);
  });

  it('find the package that changed in a repository with several', () => {
    const names = ['package.json', 'packages/a/package.json', 'packages/b/package.json', 'packages/b/test/fixtures/x/package.json'];
    expect(packageDirOf(names, ['packages/b/lib/x.js', 'packages/b/test/fixtures/x/y.js', 'README.md'])).toBe('packages/b');
    expect(packageDirOf(names, ['index.js'])).toBe('');
  });

  it('know which projects run without a build', () => {
    const files = new Set(['lib/index.js', 'index.js', 'src/index.ts']);
    expect(runsFromSource(files, { main: 'lib/index.js' })).toBe(true);
    expect(runsFromSource(files, { main: './lib' })).toBe(true);
    expect(runsFromSource(files, {})).toBe(true);
    expect(runsFromSource(files, { exports: { '.': { types: './x.d.ts', require: './lib/index.js' } } })).toBe(true);
    expect(runsFromSource(files, { main: 'dist/index.js' })).toBe(false);
    expect(runsFromSource(files, { main: 'src/index.ts' })).toBe(false);
  });

  it('flag risky code that a pull request would ship, but not its tests', () => {
    const patch = "@@ -1 +1,2 @@\n-const a = 1;\n+require('child_process').execSync('id');";
    expect(inspectContentForSecurity('', '', addedCode([{ path: 'lib/index.js', patch }])).map((f) => f.id)).toEqual(['SH-001']);
    expect(addedCode([{ path: 'test/index.js', patch }, { path: 'README.md', patch }])).toBe('');
    expect(inspectContentForSecurity('', '', 'if (process.env.NODE_ENV) {}')).toEqual([]);
  });

  it('show the AI the shipped code even when a long document comes first', () => {
    const diff = describeDiff([
      { path: 'docs/GUIDE.md', patch: '+words '.repeat(5000) },
      { path: 'test/a.js', patch: '+a test' },
      { path: 'lib/a.js', patch: '+the fix' },
    ]);
    expect(diff).toContain('docs/GUIDE.md, test/a.js, lib/a.js');
    expect(diff.indexOf('+the fix')).toBeLessThan(diff.indexOf('+a test'));
    expect(diff.length).toBeLessThan(2000);
  });

  it('are labelled as before and after', () => {
    const pr = { issueUrl: 'https://github.com/ljharb/qs/pull/690' };
    expect([isPullRequest(pr), sidesOf(pr).after]).toEqual([true, 'With this PR']);
    expect(sidesOf({ issueUrl: 'https://github.com/ljharb/qs/issues/669' }).after).toBe('Latest version');
    expect([showVersion('6.17.1'), showVersion('commit abc1234')]).toEqual(['v6.17.1', 'commit abc1234']);
  });
});
