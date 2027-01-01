import type { PullRequestRef } from './pull-request.js';
import { buildGatewayEndpoint, isValidGatewayUrl, normalizeGatewayBaseUrl } from './gateway.js';

export interface ParsedGitHubIssueUrl {
  owner: string;
  repo: string;
  repository: string;
  issueNumber: number;
  kind: 'issue' | 'pull';
  canonicalUrl: string;
}

export interface GitHubIssueData {
  owner: string;
  repo: string;
  repository: string;
  issueNumber: number;
  title: string;
  body: string;
  author: string;
  state: string;
  comments: string[];
  repoPackageName: string | null;
  /** ISO time the issue was opened. */
  createdAt?: string;
  /** Present when the number belongs to a pull request. */
  pullRequest?: PullRequestData;
}

export interface PullRequestData extends PullRequestRef {
  files: Array<{ path: string; patch: string }>;
  /** The issue it says it fixes, which often describes the problem better. */
  linkedIssue: { number: number; title: string; body: string } | null;
}

export const githubUrl = (repository: string, kind: 'issue' | 'pull', number: number) =>
  `https://github.com/${repository}/${kind === 'pull' ? 'pull' : 'issues'}/${number}`;

export function parseGitHubIssueUrl(rawUrl: string): ParsedGitHubIssueUrl {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(issues|pull)\/(\d+)(?:[/?#].*)?$/i
  );
  if (!match) {
    throw new Error(
      'Use the link of a GitHub issue or pull request, such as https://github.com/<owner>/<repo>/issues/<number> or .../pull/<number>'
    );
  }
  const [, owner, repo, type, numStr] = match;
  const kind = type.toLowerCase() === 'pull' ? 'pull' : 'issue';
  const issueNumber = Number.parseInt(numStr, 10);
  return {
    owner,
    repo,
    repository: `${owner}/${repo}`,
    issueNumber,
    kind,
    canonicalUrl: githubUrl(`${owner}/${repo}`, kind, issueNumber),
  };
}

function getGitHubBaseAndHeaders(): { baseUrl: string; headers: Record<string, string> } {
  const connectorUrl = isValidGatewayUrl(process.env.GITHUB_CONNECTOR_URL)
    ? process.env.GITHUB_CONNECTOR_URL!.trim()
    : '';
  const token = process.env.GITHUB_TOKEN?.trim();

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TOVU-Secure-Bug-Reproduction-Agent/1.0',
  };

  if (connectorUrl) {
    // Fly.io Sprites Connector holds the token outside the app
    return { baseUrl: normalizeGatewayBaseUrl(connectorUrl), headers };
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return { baseUrl: 'https://api.github.com', headers };
}

export function getGitHubConnectorMode(): 'connector' | 'token' | 'public-api' {
  if (isValidGatewayUrl(process.env.GITHUB_CONNECTOR_URL)) return 'connector';
  if (process.env.GITHUB_TOKEN?.trim()) return 'token';
  return 'public-api';
}

export async function fetchGitHubIssue(parsed: ParsedGitHubIssueUrl): Promise<GitHubIssueData> {
  const { baseUrl, headers } = getGitHubBaseAndHeaders();

  const issueRes = await fetch(
    buildGatewayEndpoint(baseUrl, `/repos/${parsed.owner}/${parsed.repo}/issues/${parsed.issueNumber}`),
    { headers, signal: AbortSignal.timeout(12000) }
  );

  if (issueRes.status === 404) {
    throw new Error(`GitHub issue ${parsed.repository}#${parsed.issueNumber} was not found or is private.`);
  }
  if (issueRes.status === 403) {
    throw new Error(
      'GitHub API rate limit reached. Configure GITHUB_TOKEN or Fly.io GITHUB_CONNECTOR_URL.'
    );
  }
  if (!issueRes.ok) {
    throw new Error(`GitHub API error (${issueRes.status}): ${await issueRes.text()}`);
  }

  const issueJson = (await issueRes.json()) as {
    title?: string;
    created_at?: string;
    body?: string | null;
    state?: string;
    user?: { login?: string };
    repository_url?: string;
    pull_request?: { merged_at?: string | null };
  };

  // Transferred issues redirect, so follow the issue to the repository it lives in now.
  const liveRepository =
    issueJson.repository_url?.match(/\/repos\/([^/]+\/[^/]+)$/)?.[1] ?? parsed.repository;
  const repoUrl = buildGatewayEndpoint(baseUrl, `/repos/${liveRepository}`);

  // Our credential can read its owner's private repositories; whoever submits a URL must not.
  if (getGitHubConnectorMode() !== 'public-api') {
    const repoRes = await fetch(repoUrl, { headers, signal: AbortSignal.timeout(8000) });
    const isPublic = repoRes.ok && ((await repoRes.json()) as { private?: boolean }).private === false;
    if (!isPublic) {
      throw new Error(`GitHub issue ${parsed.repository}#${parsed.issueNumber} was not found or is private.`);
    }
  }

  // Fetch up to 5 comments for additional reproduction context
  let comments: string[] = [];
  try {
    const commentsRes = await fetch(
      `${repoUrl}/issues/${parsed.issueNumber}/comments?per_page=5`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (commentsRes.ok) {
      const commentsJson = (await commentsRes.json()) as Array<{ body?: string }>;
      comments = commentsJson.map((c) => c.body || '').filter(Boolean);
    }
  } catch {
    // Non-fatal
  }

  // Try to read package.json from repository root to confirm JavaScript/npm package name
  let repoPackageName: string | null = null;
  try {
    const pkgRes = await fetch(`${repoUrl}/contents/package.json`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (pkgRes.ok) {
      const pkgData = (await pkgRes.json()) as { content?: string; encoding?: string };
      if (pkgData.content && pkgData.encoding === 'base64') {
        const decoded = Buffer.from(pkgData.content, 'base64').toString('utf8');
        const parsedPkg = JSON.parse(decoded) as { name?: string };
        if (parsedPkg.name) {
          repoPackageName = parsedPkg.name;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  const pullRequest = issueJson.pull_request
    ? await fetchPullRequest(repoUrl, headers, parsed.issueNumber, issueJson.body || '')
    : undefined;

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    repository: parsed.repository,
    issueNumber: parsed.issueNumber,
    title: issueJson.title || `Issue #${parsed.issueNumber}`,
    body: issueJson.body || '',
    author: issueJson.user?.login || 'reporter',
    state: issueJson.pull_request?.merged_at ? 'merged' : issueJson.state || 'open',
    pullRequest,
    createdAt: issueJson.created_at,
    comments,
    repoPackageName,
  };
}

async function getJson<T>(url: string, headers: Record<string, string>): Promise<T | null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  return res.ok ? ((await res.json()) as T) : null;
}

async function fetchPullRequest(
  repoUrl: string,
  headers: Record<string, string>,
  number: number,
  body: string
): Promise<PullRequestData> {
  const pull = await getJson<{ base: { sha: string }; head: { sha: string } }>(`${repoUrl}/pulls/${number}`, headers);
  if (!pull) throw new Error(`GitHub did not return the code of pull request #${number}.`);
  const linked = body.match(/\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?):?\s+(?:https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/|#)(\d+)/i)?.[1];
  const [files, comparison, issue] = await Promise.all([
    getJson<Array<{ filename: string; patch?: string }>>(`${repoUrl}/pulls/${number}/files?per_page=100`, headers),
    // The base branch moves on, so compare with the commit this work started from.
    getJson<{ merge_base_commit?: { sha?: string } }>(`${repoUrl}/compare/${pull.base.sha}...${pull.head.sha}?per_page=1`, headers).catch(() => null),
    linked ? getJson<{ title?: string; body?: string | null }>(`${repoUrl}/issues/${linked}`, headers).catch(() => null) : null,
  ]);
  return {
    number,
    baseSha: comparison?.merge_base_commit?.sha ?? pull.base.sha,
    headSha: pull.head.sha,
    paths: (files ?? []).map((f) => f.filename),
    files: (files ?? []).map((f) => ({ path: f.filename, patch: f.patch ?? '' })),
    linkedIssue: issue ? { number: Number(linked), title: issue.title ?? '', body: issue.body ?? '' } : null,
  };
}
