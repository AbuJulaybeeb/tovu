import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportInvestigationToBox } from '../connectors/box.js';
import { fetchGitHubIssue, parseGitHubIssueUrl } from '../connectors/github.js';
import type { Investigation } from '../shared/types.js';

const GATEWAY = 'http://sprite.internal/v1/gateway';
const parsed = parseGitHubIssueUrl('https://github.com/acme/widget/issues/7');

/** Answers by URL suffix and records what was requested. */
function stubGateway(routes: Record<string, unknown>) {
  const requested: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    requested.push(url);
    expect(new Headers(init?.headers).has('authorization')).toBe(false);
    const body = routes[url.replace(GATEWAY, '')];
    return body ? Response.json(body) : Response.json({}, { status: 404 });
  });
  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GitHub connector", () => {
  const issue = { title: 'T', body: 'B', repository_url: 'https://api.github.com/repos/acme/widget' };

  it('loads an issue from a public repository', async () => {
    vi.stubEnv('GITHUB_CONNECTOR_URL', `${GATEWAY}/github/id`);
    stubGateway({ '/github/id/repos/acme/widget/issues/7': issue, '/github/id/repos/acme/widget': { private: false } });
    expect((await fetchGitHubIssue(parsed)).title).toBe('T');
  });

  it('refuses a private repository the connector can read', async () => {
    vi.stubEnv('GITHUB_CONNECTOR_URL', `${GATEWAY}/github/id`);
    stubGateway({ '/github/id/repos/acme/widget/issues/7': issue, '/github/id/repos/acme/widget': { private: true } });
    await expect(fetchGitHubIssue(parsed)).rejects.toThrow(/not found or is private/);
  });

  it('refuses an issue that was transferred into a private repository', async () => {
    vi.stubEnv('GITHUB_CONNECTOR_URL', `${GATEWAY}/github/id`);
    stubGateway({
      '/github/id/repos/acme/widget/issues/7': { ...issue, repository_url: 'https://api.github.com/repos/acme/secret' },
      '/github/id/repos/acme/widget': { private: false },
      '/github/id/repos/acme/secret': { private: true },
    });
    await expect(fetchGitHubIssue(parsed)).rejects.toThrow(/not found or is private/);
  });
});

describe('Box connector', () => {
  it("uploads through the gateway's upload path", async () => {
    vi.stubEnv('BOX_CONNECTOR_URL', `${GATEWAY}/box/id`);
    const requested = stubGateway({ '/box/id/upload/files/content': { entries: [{ id: '42' }] } });
    const inv = { id: 'inv_1', repository: 'acme/widget', issueNumber: 7, securityStatus: 'SAFE', securityFlags: [] };
    const record = await exportInvestigationToBox(inv as unknown as Investigation);
    expect(requested).toEqual([`${GATEWAY}/box/id/upload/files/content`]);
    expect(record).toMatchObject({ mode: 'box-api', fileId: '42' });
  });
});
