import semver from 'semver';
import type { RunnerPackageSpec } from '../shared/types.js';
import { bundleNpmTarballs, type BundlePart, type TarFile } from './npm-bundle.js';

interface NpmVersion {
  version: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  optionalDependencies?: Record<string, string>;
  dist?: { tarball?: string };
}

interface NpmRegistryMetadata {
  name: string;
  'dist-tags'?: Record<string, string>;
  versions?: Record<string, NpmVersion>;
}

/** The Runner accepts 25 MB of JSON for both versions together. */
const MAX_BUNDLE_BASE64 = 11 * 1024 * 1024;
const MAX_PACKAGES = 150;
const METADATA_TTL_MS = 10 * 60_000;
const MAX_CACHED_TARBALLS = 300;

const metadataCache = new Map<string, { at: number; data: Promise<NpmRegistryMetadata> }>();
const tarballCache = new Map<string, Promise<Buffer>>();

async function loadMetadata(packageName: string): Promise<NpmRegistryMetadata> {
  const encoded = encodeURIComponent(packageName).replace('%40', '@');
  const res = await fetch(`https://registry.npmjs.org/${encoded}`, {
    // The abbreviated document: versions, dependencies and tarballs, without READMEs.
    headers: { Accept: 'application/vnd.npm.install-v1+json, application/json;q=0.8' },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) throw new Error(`npm package "${packageName}" was not found on registry.npmjs.org.`);
  if (!res.ok) throw new Error(`npm registry error (${res.status}) for "${packageName}".`);
  return (await res.json()) as NpmRegistryMetadata;
}

function fetchNpmMetadata(packageName: string): Promise<NpmRegistryMetadata> {
  const cached = metadataCache.get(packageName);
  if (cached && Date.now() - cached.at < METADATA_TTL_MS) return cached.data;
  const data = loadMetadata(packageName);
  metadataCache.set(packageName, { at: Date.now(), data });
  data.catch(() => metadataCache.delete(packageName));
  return data;
}

/** The newest stable release that existed at `iso`: what a reporter who names no version was using. */
export async function latestReleaseAt(packageName: string, iso: string): Promise<string | null> {
  const encoded = encodeURIComponent(packageName).replace('%40', '@');
  // Only the full document has publication times.
  const res = await fetch(`https://registry.npmjs.org/${encoded}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) return null;
  const { time = {}, versions = {} } = (await res.json()) as { time?: Record<string, string>; versions?: Record<string, unknown> };
  return newestReleaseBefore(time, Object.keys(versions), iso);
}

export function newestReleaseBefore(time: Record<string, string>, published: string[], iso: string): string | null {
  const available = published.filter((v) => !semver.prerelease(v) && time[v] && Date.parse(time[v]) <= Date.parse(iso));
  return semver.rsort(available)[0] ?? null;
}

export async function loadTarball(url: string, timeoutMs = 20_000): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`Failed to download ${url} (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function downloadTarball(url: string): Promise<Buffer> {
  const cached = tarballCache.get(url);
  if (cached) return cached;
  if (tarballCache.size >= MAX_CACHED_TARBALLS) tarballCache.delete(tarballCache.keys().next().value!);
  const data = loadTarball(url);
  tarballCache.set(url, data);
  data.catch(() => tarballCache.delete(url));
  return data;
}

function resolveVersion(meta: NpmRegistryMetadata, requested: string | null): string {
  const versions = Object.keys(meta.versions || {});
  const latest = meta['dist-tags']?.latest || versions[versions.length - 1];
  if (!requested) return latest;

  const cleaned = requested.replace(/^[v^~=\s]+/, '').trim();
  if (meta.versions?.[cleaned]) return cleaned;

  // Match prefix (e.g. "4.17" -> first matching 4.17.x)
  const prefixMatch = versions.find((v) => v.startsWith(`${cleaned}.`));
  if (prefixMatch) return prefixMatch;

  return latest;
}

/** The version npm would pick: the `latest` tag if it fits the range, else the newest that does. */
function pickVersion(meta: NpmRegistryMetadata, range: string): NpmVersion | null {
  const tagged = meta['dist-tags']?.[range];
  const latest = meta['dist-tags']?.latest;
  const version =
    tagged ??
    (latest && semver.satisfies(latest, range) ? latest : semver.maxSatisfying(Object.keys(meta.versions ?? {}), range));
  return (version && meta.versions?.[version]) || null;
}

/** `npm:other@^1` installs `other` under this name. Git, file and URL ranges are not on the registry. */
function parseSpec(name: string, spec: string): { source: string; range: string } | null {
  const alias = spec.match(/^npm:(@?[^@]+)(?:@(.+))?$/);
  if (alias) return { source: alias[1], range: alias[2] || 'latest' };
  if (/^(?:git|file:|https?:|link:|workspace:|[\w-]+\/)/.test(spec)) return null;
  return { source: name, range: spec || '*' };
}

function requiredBy(pkg: NpmVersion): Array<[string, string]> {
  const peers = Object.entries(pkg.peerDependencies ?? {}).filter(([n]) => !pkg.peerDependenciesMeta?.[n]?.optional);
  const deps = Object.entries(pkg.dependencies ?? {}).filter(([n]) => !(n in (pkg.optionalDependencies ?? {})));
  return [...deps, ...peers];
}

/**
 * Lays dependencies out as npm does: at the top when that name is free, else beside the package
 * that needs a different version. Returns where each one goes, relative to the root package.
 */
async function resolveDependencies(root: NpmVersion): Promise<Array<{ dir: string; pkg: NpmVersion }>> {
  const placed = new Map<string, NpmVersion>();
  const queue: Array<{ dir: string; pkg: NpmVersion }> = [{ dir: '', pkg: root }];

  for (let next = queue.shift(); next; next = queue.shift()) {
    const { dir, pkg } = next;
    const wanted = requiredBy(pkg);
    const metas = await Promise.all(
      wanted.map(async ([name, spec]) => {
        const parsed = parseSpec(name, spec);
        return parsed && { ...parsed, meta: await fetchNpmMetadata(parsed.source) };
      })
    );
    for (const [i, [name, spec]] of wanted.entries()) {
      const found = metas[i];
      const version = found && pickVersion(found.meta, found.range);
      if (!found || !version?.dist?.tarball) throw new Error(`Cannot resolve the dependency ${name}@${spec}.`);

      // What Node would find when `pkg` requires `name`: its own node_modules, then each parent's.
      let visible: NpmVersion | undefined;
      for (let at: string | null = dir; at !== null && !visible; at = parentDir(at)) visible = placed.get(join(at, name));
      if (visible && (visible.version === version.version || semver.satisfies(visible.version, found.range))) continue;

      const target = visible ? join(dir, name) : join('', name);
      placed.set(target, version);
      if (placed.size > MAX_PACKAGES) throw new Error(`It has more than ${MAX_PACKAGES} dependencies, too many for the sandbox.`);
      queue.push({ dir: target, pkg: version });
    }
  }
  return [...placed].map(([dir, pkg]) => ({ dir, pkg }));
}

const join = (dir: string, name: string) => `${dir ? `${dir}/` : ''}node_modules/${name}`;

function parentDir(dir: string): string | null {
  if (!dir) return null;
  const at = dir.lastIndexOf('/node_modules/');
  return at === -1 ? '' : dir.slice(0, at);
}

/** The parts of a repository's own package.json that decide how it loads and what it needs. */
export interface SourceManifest extends Omit<NpmVersion, 'version' | 'dist'> {
  name?: string;
  main?: string;
  exports?: unknown;
}

/** Packs unpublished source code, with its dependencies from npm. */
export function packSource(name: string, version: string, files: TarFile[], manifest: SourceManifest) {
  return buildPackage(name, { ...manifest, version }, files);
}

async function buildPackage(
  name: string,
  root: NpmVersion,
  source?: TarFile[]
): Promise<{ spec: RunnerPackageSpec; dependencies: number }> {
  if (!source && !root.dist?.tarball) throw new Error(`No tarball URL found for ${name}@${root.version}.`);
  const dependencies = await resolveDependencies(root);
  const parts: BundlePart[] = await Promise.all(
    [{ dir: '', pkg: root }, ...dependencies].map(async ({ dir, pkg }) => ({
      dir,
      content: (pkg === root && source) || (await downloadTarball(pkg.dist!.tarball!)),
    }))
  );
  const tarballBase64 = bundleNpmTarballs(parts).toString('base64');
  if (tarballBase64.length > MAX_BUNDLE_BASE64) throw new Error(`${name}@${root.version} is too large for the sandbox.`);
  return { spec: { name, version: root.version, tarballBase64 }, dependencies: dependencies.length };
}

export interface PreparedPackages {
  reportedPackage: RunnerPackageSpec;
  latestPackage: RunnerPackageSpec | null;
  resolvedReportedVersion: string;
  /** Null when there is nothing to compare with. */
  resolvedLatestVersion: string | null;
  /** How many dependencies were packed with the reported version. */
  dependencyCount: number;
}

export async function prepareNpmPackagesForRunner(
  packageName: string,
  requestedReportedVersion: string | null
): Promise<PreparedPackages> {
  const meta = await fetchNpmMetadata(packageName);
  const latestVersion = meta['dist-tags']?.latest;
  if (!latestVersion || !meta.versions?.[latestVersion]) {
    throw new Error(`Unable to resolve latest release tarball for "${packageName}".`);
  }
  const reportedVersion = resolveVersion(meta, requestedReportedVersion);
  const reported = await buildPackage(packageName, meta.versions[reportedVersion]);
  const latest = latestVersion === reportedVersion ? null : await buildPackage(packageName, meta.versions[latestVersion]);

  return {
    reportedPackage: reported.spec,
    latestPackage: latest?.spec ?? null,
    resolvedReportedVersion: reportedVersion,
    resolvedLatestVersion: latestVersion,
    dependencyCount: reported.dependencies,
  };
}
