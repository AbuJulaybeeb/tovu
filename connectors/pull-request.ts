import path from 'node:path';
import type { RunnerPackageSpec } from '../shared/types.js';
import { readNpmTarball, type TarFile } from './npm-bundle.js';
import { loadTarball, packSource, prepareNpmPackagesForRunner, type PreparedPackages, type SourceManifest } from './npm.js';

export interface PullRequestRef {
  number: number;
  /** The commit the pull request branched from, and its newest one. */
  baseSha: string;
  headSha: string;
  paths: string[];
}

const NOT_A_PACKAGE = /(?:^|\/)(?:node_modules|tests?|__tests__|fixtures?|examples?|docs|\.github)(?:\/|$)/;
const CODE = /\.[cm]?[jt]sx?$/;
const UNUSED = /\.(?:png|jpe?g|gif|svg|webp|ico|mp4|mov|webm|pdf|zip|t?gz|tar|br|woff2?|ttf)$/i;
const MAX_SOURCE_FILE = 1024 * 1024;

/** Neither a release nor runnable code exists, so there is nothing to test. */
export class UnsupportedProjectError extends Error {}

const sourceUrl = (repository: string, sha: string) => `https://codeload.github.com/${repository}/tar.gz/${sha}`;

// The same commits are read while analysing and again when preparing. A whole repository is large, so keep few.
const sources = new Map<string, Promise<TarFile[]>>();

function readSource(repository: string, sha: string): Promise<TarFile[]> {
  const url = sourceUrl(repository, sha);
  const known = sources.get(url);
  if (known) return known;
  if (sources.size >= 6) sources.delete(sources.keys().next().value!);
  const files = loadTarball(url, 60_000).then((tarball) =>
    // Copies, so that the few files kept do not hold on to the whole unpacked archive.
    readNpmTarball(tarball).filter((f) => !UNUSED.test(f.name)).map((f) => ({ ...f, data: Buffer.from(f.data) }))
  );
  sources.set(url, files);
  files.catch(() => sources.delete(url));
  return files;
}

/** In a repository with several packages, the folder of the one that most changed files belong to. */
export function packageDirOf(names: string[], changed: string[]): string {
  const dirs = names
    .filter((n) => path.posix.basename(n) === 'package.json' && !NOT_A_PACKAGE.test(n))
    .map((n) => (n === 'package.json' ? '' : path.posix.dirname(n)));
  const votes = new Map<string, number>();
  for (const file of changed.filter((f) => CODE.test(f) && !NOT_A_PACKAGE.test(f))) {
    const owner = dirs.filter((d) => d === '' || file.startsWith(`${d}/`)).sort((a, b) => b.length - a.length)[0];
    if (owner !== undefined) votes.set(owner, (votes.get(owner) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

function exportTarget(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(exportTarget).find(Boolean) ?? null;
  if (!value || typeof value !== 'object') return null;
  const conditions = value as Record<string, unknown>;
  for (const key of ['.', 'node', 'require', 'module-sync', 'default', 'import']) {
    const found = key in conditions && exportTarget(conditions[key]);
    if (found) return found;
  }
  return null;
}

/** Whether `require(name)` finds a file as the code stands, without a build step. */
export function runsFromSource(names: Set<string>, manifest: SourceManifest): boolean {
  const target = (manifest.exports ? exportTarget(manifest.exports) : manifest.main) || 'index.js';
  const entry = path.posix.normalize(target).replace(/^\.\//, '').replace(/\/$/, '');
  const candidates = entry === '.' ? ['index.js'] : [entry, `${entry}.js`, `${entry}.cjs`, `${entry}.json`, `${entry}/index.js`];
  return candidates.some((c) => /\.(?:[cm]?js|json)$/.test(c) && names.has(c));
}

interface SourcePackage {
  dir: string;
  files: TarFile[];
  manifest: SourceManifest;
}

function pickPackage(files: TarFile[], dir: string): SourcePackage | null {
  const prefix = dir ? `${dir}/` : '';
  const own = files
    .filter((f) => f.name.startsWith(prefix))
    .map((f) => ({ ...f, name: f.name.slice(prefix.length) }))
    // Tests and generated data are never loaded by `require`, and can outweigh the code many times.
    .filter((f) => !NOT_A_PACKAGE.test(f.name) && f.data.length <= MAX_SOURCE_FILE);
  const manifest = own.find((f) => f.name === 'package.json');
  if (!manifest) return null;
  try {
    return { dir, files: own, manifest: JSON.parse(manifest.data.toString('utf8')) as SourceManifest };
  } catch {
    return null;
  }
}

async function loadPackage(repository: string, sha: string, paths: string[], dir?: string): Promise<SourcePackage | null> {
  const files = await readSource(repository, sha);
  return pickPackage(files, dir ?? packageDirOf(files.map((f) => f.name), paths));
}

/** The npm name of the package a pull request changes. */
export async function packageNameOf(repository: string, pr: PullRequestRef): Promise<string | null> {
  return (await loadPackage(repository, pr.headSha, pr.paths))?.manifest.name ?? null;
}

const short = (sha: string) => sha.slice(0, 7);

/**
 * Packs the code before and after a pull request. TOVU never runs a build, since that would execute
 * the repository's own scripts next to its connectors. A project that needs one is tested on its
 * published release only, and `note` says so.
 */
export async function preparePullRequest(
  repository: string,
  pr: PullRequestRef,
  packageName: string,
  requestedVersion: string | null
): Promise<PreparedPackages & { note: string | null }> {
  const releaseOnly = async (why: string) => {
    const release = await prepareNpmPackagesForRunner(packageName, requestedVersion).catch((err: Error) => {
      if (!/was not found on/.test(err.message)) throw err;
      throw new UnsupportedProjectError(
        `${packageName} is not published on npm, and its code cannot run without a build step. TOVU tests packages, not whole apps.`
      );
    });
    return { ...release, latestPackage: null, resolvedLatestVersion: null, note: why };
  };

  const after = await loadPackage(repository, pr.headSha, pr.paths);
  if (!after || after.manifest.name !== packageName) {
    return releaseOnly(`The code of this pull request does not contain the package ${packageName}, so only the published release was tested.`);
  }
  const ready = (pkg: SourcePackage | null) => Boolean(pkg && runsFromSource(new Set(pkg.files.map((f) => f.name)), pkg.manifest));
  if (!ready(after)) {
    return releaseOnly('This project needs a build step before its code can run, and TOVU does not run build scripts, so only the published release was tested.');
  }

  const afterLabel = `PR #${pr.number} (${short(pr.headSha)})`;
  const latest = await packSource(packageName, afterLabel, after.files, after.manifest);

  let reported: { spec: RunnerPackageSpec; dependencies: number } | null = null;
  if (!requestedVersion) {
    const before = await loadPackage(repository, pr.baseSha, pr.paths, after.dir);
    if (before && ready(before)) reported = await packSource(packageName, `commit ${short(pr.baseSha)}`, before.files, before.manifest);
  }
  if (!reported) {
    const release = await prepareNpmPackagesForRunner(packageName, requestedVersion);
    reported = { spec: release.reportedPackage, dependencies: release.dependencyCount };
  }
  return {
    reportedPackage: reported.spec,
    latestPackage: latest.spec,
    resolvedReportedVersion: reported.spec.version,
    resolvedLatestVersion: latest.spec.version,
    dependencyCount: reported.dependencies,
    note: null,
  };
}
