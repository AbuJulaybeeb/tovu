import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bundleNpmTarballs, readNpmTarball } from '../connectors/npm-bundle.js';
import { newestReleaseBefore, prepareNpmPackagesForRunner } from '../connectors/npm.js';
import { analyzeGitHubIssue } from '../coordinator/analyzer.js';
import type { GitHubIssueData } from '../connectors/github.js';
import { packFixtureTarballBase64 } from '../fixtures/index.js';
import { executeRunnerJob } from '../runner/sandbox.js';

type Manifest = { dependencies?: Record<string, string>; peerDependencies?: Record<string, string>; code: string };

/** A small npm registry: `{ 'name@1.0.0': manifest }`, where the last version listed is `latest`. */
function stubRegistry(packages: Record<string, Manifest>) {
  const entries = Object.entries(packages).map(([id, manifest]) => {
    const at = id.lastIndexOf('@');
    return { name: id.slice(0, at), version: id.slice(at + 1), ...manifest };
  });
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    requests.push(input);
    const { pathname } = new URL(input);
    const tarball = entries.find((e) => pathname === `/${e.name}/-/${e.version}.tgz`);
    if (tarball) return new Response(new Uint8Array(Buffer.from(await packFixtureTarballBase64(tarball.name, tarball.version, tarball.code), 'base64')));
    const found = entries.filter((e) => decodeURIComponent(pathname) === `/${e.name}`);
    if (found.length === 0) return new Response('{}', { status: 404 });
    return Response.json({
      name: found[0].name,
      'dist-tags': { latest: found.at(-1)!.version },
      versions: Object.fromEntries(
        found.map(({ code: _code, ...e }) => [e.version, { ...e, dist: { tarball: `https://registry.npmjs.org/${e.name}/-/${e.version}.tgz` } }])
      ),
    });
  });
  return requests;
}

const run = async (name: string, version: string, testCode: string) => {
  const { reportedPackage } = await prepareNpmPackagesForRunner(name, version);
  vi.unstubAllGlobals();
  const { reportedRuns } = await executeRunnerJob({
    investigationId: 'npm-test',
    packageName: name,
    testCode,
    runsPerVersion: 1,
    timeoutMs: 8000,
    reportedPackage,
    latestPackage: null,
  });
  return reportedRuns.attempts[0];
};

afterEach(() => vi.unstubAllGlobals());

describe('npm packages with dependencies', () => {
  it('runs a package offline with nested and conflicting dependency versions', async () => {
    stubRegistry({
      'app-a@1.0.0': { dependencies: { 'mid-a': '^1.0.0', 'leaf-a': '^2.0.0' }, code: "module.exports = [require('leaf-a'), require('mid-a')].join('+');" },
      'mid-a@1.2.0': { dependencies: { 'leaf-a': '^1.0.0' }, code: "module.exports = 'mid(' + require('leaf-a') + ')';" },
      'leaf-a@1.5.0': { code: "module.exports = 'leaf1';" },
      'leaf-a@2.1.0': { code: "module.exports = 'leaf2';" },
    });
    const attempt = await run('app-a', '1.0.0', "console.log(require('app-a'));");
    expect(attempt.stdout).toBe('leaf2+mid(leaf1)');
    expect(attempt.exitCode).toBe(0);
  });

  it('copes with circular dependencies and required peers', async () => {
    stubRegistry({
      'app-b@1.0.0': { dependencies: { 'loop-b': '*' }, peerDependencies: { 'peer-b': '1' }, code: "module.exports = require('loop-b') + require('peer-b');" },
      'loop-b@1.0.0': { dependencies: { 'app-b': '*' }, code: "module.exports = 'loop';" },
      'peer-b@1.0.0': { code: "module.exports = 'peer';" },
    });
    expect((await run('app-b', '1.0.0', "console.log(require('app-b'));")).stdout).toBe('looppeer');
  });

  it('refuses dependencies that are not on the npm registry', async () => {
    const requests = stubRegistry({
      'app-c@1.0.0': { dependencies: { 'evil-c': 'http://169.254.169.254/latest' }, code: '' },
    });
    await expect(prepareNpmPackagesForRunner('app-c', '1.0.0')).rejects.toThrow('evil-c');
    expect(requests.every((url) => url.startsWith('https://registry.npmjs.org/'))).toBe(true);
  });

  it('keeps long file names and never writes outside the package', async () => {
    const tarball = Buffer.from(await packFixtureTarballBase64('x', '1.0.0', 'module.exports = 1;'), 'base64');
    const deep = `node_modules/${'very-long-package-name-'.repeat(6)}x`;
    const names = readNpmTarball(bundleNpmTarballs([{ dir: '', content: tarball }, { dir: deep, content: tarball }])).map((f) => f.name);
    expect(names).toContain(`${deep}/index.js`);
    expect(names.some((n) => n.startsWith('..') || path.isAbsolute(n))).toBe(false);
  });
});

describe('reproduction snippets', () => {
  const issue = (code: string): GitHubIssueData => ({
    owner: 'o', repo: 'thing', repository: 'o/thing', issueNumber: 1, title: 'Bug', author: 'a', state: 'open', comments: [], repoPackageName: 'thing',
    body: `\`\`\`js\n${code}\n\`\`\``,
  });
  const runSnippet = async (code: string) => {
    const { generatedTest } = await analyzeGitHubIssue(issue(code));
    const { reportedRuns } = await executeRunnerJob({
      investigationId: 'snippet', packageName: 'thing', testCode: generatedTest, runsPerVersion: 1, timeoutMs: 8000, latestPackage: null,
      reportedPackage: { name: 'thing', version: '1.0.0', tarballBase64: await packFixtureTarballBase64('thing', '1.0.0', 'exports.bad = () => missingInside; exports.ok = () => 1;') },
    });
    return reportedRuns.attempts[0];
  };

  it('adds a forgotten import of the package', async () => {
    const attempt = await runSnippet("if (thing.ok() !== 1) throw new Error('wrong');");
    expect(attempt).toMatchObject({ exitCode: 0, matchedBugSignature: false });
  });

  it('does not count an incomplete snippet as a reproduced bug', async () => {
    expect(await runSnippet('console.log(somethingElse.parse(1));')).toMatchObject({ exitCode: 1, matchedBugSignature: false });
    expect(await runSnippet("require('not-installed-here');")).toMatchObject({ exitCode: 1, matchedBugSignature: false });
  });

  it('still reports a ReferenceError thrown inside the package', async () => {
    expect(await runSnippet("const thing = require('thing');\nthing.bad();")).toMatchObject({ exitCode: 42, matchedBugSignature: true });
  });
});

it('finds the release that was current on a given day', () => {
  const time = { created: '2020-01-01', '1.0.0': '2020-01-02', '2.0.0-beta.1': '2020-01-03', '1.1.0': '2020-01-04', '1.0.1': '2020-01-05', '2.0.0': '2020-02-01', '9.9.9': '2020-01-02' };
  const published = ['1.0.0', '2.0.0-beta.1', '1.1.0', '1.0.1', '2.0.0'];
  expect(newestReleaseBefore(time, published, '2020-01-10')).toBe('1.1.0');
  expect(newestReleaseBefore(time, published, '2019-01-10')).toBeNull();
});
