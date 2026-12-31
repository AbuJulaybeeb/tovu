import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  buildGatewayEndpoint,
  isValidGatewayUrl,
  normalizeGatewayBaseUrl,
} from '../connectors/gateway.js';
import { exportInvestigationToBox, getBoxConnectorMode } from '../connectors/box.js';
import {
  findPotentialDuplicates,
  getPineconeConnectorMode,
  indexInvestigationInPinecone,
} from '../connectors/pinecone.js';
import { fetchGitHubIssue, getGitHubConnectorMode, parseGitHubIssueUrl } from '../connectors/github.js';
import { analyzeGitHubIssue, getAiConnectorMode } from '../coordinator/analyzer.js';
import { createCoordinatorApp } from '../coordinator/server.js';
import type { Investigation } from '../shared/types.js';

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
}

const ENV_KEYS = [
  'BOX_CONNECTOR_URL',
  'BOX_ACCESS_TOKEN',
  'PINECONE_CONNECTOR_URL',
  'PINECONE_API_KEY',
  'PINECONE_INDEX_HOST',
  'GITHUB_CONNECTOR_URL',
  'GITHUB_TOKEN',
  'AI_CONNECTOR_URL',
  'AI_API_KEY',
  'AI_CHAT_PATH',
  'RUNNER_MODE',
] as const;

const savedEnv: Record<string, string | undefined> = {};

function makeTestInvestigation(): Investigation {
  const now = new Date().toISOString();
  return {
    id: 'TOVU-CONN-01',
    issueUrl: 'https://github.com/ljharb/qs/issues/669',
    repository: 'ljharb/qs',
    issueNumber: 669,
    issueTitle: 'qs arrayLimit overflow merge',
    issueAuthor: 'tester',
    issueState: 'closed',
    issueBody: 'Version 6.14.0\n```js\nconst qs = require("qs");\n```',
    packageName: 'qs',
    reportedVersion: '6.14.0',
    latestVersion: '6.14.1',
    status: 'COMPLETED',
    verdict: 'REPRODUCED',
    verdictReason: '3/3 reproduced on v6.14.0, fixed on v6.14.1',
    securityStatus: 'NO_FLAGS',
    securityFlags: [],
    analysisMode: 'llm',
    extractedSummary: 'arrayLimit overflow merges [] into index 0',
    expectedBehavior: 'Append value cleanly',
    actualBehavior: 'Merged into index 0',
    generatedTest: "const qs = require('qs'); process.exit(42);",
    reportedRuns: null,
    latestRuns: null,
    potentialDuplicates: [],
    suggestedReply: 'Fixed in latest.',
    cleanupStatus: 'CONFIRMED',
    cleanupCheckpointId: 'v1',
    boxExport: null,
    createdAt: now,
    updatedAt: now,
    durationMs: 1240,
  };
}

describe('[BA-6] Fly.io Sprites Connector Gateway Wiring & Zero-Secret Verification', () => {
  let gatewayServer: http.Server;
  let gatewayBase: string;
  const recorded: RecordedRequest[] = [];

  beforeAll(async () => {
    for (const k of ENV_KEYS) savedEnv[k] = process.env[k];

    gatewayServer = http.createServer((req, res) => {
      const url = req.url || '/';
      recorded.push({ method: req.method || 'GET', url, headers: { ...req.headers } });

      req.on('data', () => undefined);
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');

        if (url.includes('/v1/gateway/box/') && url.endsWith('/upload/files/content')) {
          res.end(JSON.stringify({ entries: [{ id: 'box-file-9001' }] }));
          return;
        }
        if (url.includes('/v1/gateway/pinecone/') && url.endsWith('/query')) {
          res.end(
            JSON.stringify({
              matches: [
                {
                  id: 'TOVU-PREV-77',
                  score: 0.91,
                  metadata: {
                    repository: 'ljharb/qs',
                    issueNumber: 600,
                    title: 'Previous qs arrayLimit issue',
                    verdict: 'REPRODUCED',
                  },
                },
              ],
            })
          );
          return;
        }
        if (url.includes('/v1/gateway/pinecone/') && url.endsWith('/vectors/upsert')) {
          res.end(JSON.stringify({ upsertedCount: 1 }));
          return;
        }
        if (url.includes('/v1/gateway/github/') && url.endsWith('/issues/669')) {
          res.end(
            JSON.stringify({
              title: 'qs arrayLimit overflow merge',
              body: 'Version 6.14.0\n```js\nconst qs = require("qs");\n```',
              state: 'closed',
              user: { login: 'octocat' },
            })
          );
          return;
        }
        if (url.includes('/v1/gateway/github/') && url.endsWith('/repos/ljharb/qs')) {
          res.end(JSON.stringify({ private: false }));
          return;
        }
        if (url.includes('/v1/gateway/github/') && url.includes('/comments')) {
          res.end(JSON.stringify([]));
          return;
        }
        if (url.includes('/v1/gateway/github/') && url.endsWith('/contents/package.json')) {
          res.end(
            JSON.stringify({
              encoding: 'base64',
              content: Buffer.from(JSON.stringify({ name: 'qs' })).toString('base64'),
            })
          );
          return;
        }
        if (url.includes('/v1/gateway/openai/') && url.endsWith('/chat/completions')) {
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      packageName: 'qs',
                      reportedVersion: '6.14.0',
                      summary: 'arrayLimit overflow merge',
                      expectedBehavior: 'Append value',
                      actualBehavior: 'Merged into index 0',
                      sufficientInformation: true,
                      generatedTest: "const qs = require('qs'); process.exit(42);",
                    }),
                  },
                },
              ],
            })
          );
          return;
        }

        res.statusCode = 404;
        res.end(JSON.stringify({ error: `Unhandled gateway path: ${url}` }));
      });
    });

    await new Promise<void>((resolve) => {
      gatewayServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = gatewayServer.address() as AddressInfo;
    gatewayBase = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(() => {
    recorded.length = 0;
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => gatewayServer.close(() => resolve()));
  });

  it('validates and normalizes Fly.io Sprites Connector Gateway URLs and rejects malformed ones', () => {
    expect(isValidGatewayUrl('http://sprite.internal/v1/gateway/box/conn_abc123')).toBe(true);
    expect(isValidGatewayUrl('https://api.sprites.dev/v1/gateway/pinecone/conn_xyz')).toBe(true);
    expect(isValidGatewayUrl('not-a-valid-url')).toBe(false);
    expect(isValidGatewayUrl('ftp://invalid-host')).toBe(false);
    expect(isValidGatewayUrl('')).toBe(false);

    expect(
      buildGatewayEndpoint('http://sprite.internal/v1/gateway/openai/conn_1/v1/', '/v1/chat/completions')
    ).toBe('http://sprite.internal/v1/gateway/openai/conn_1/v1/chat/completions');
    expect(
      buildGatewayEndpoint('http://sprite.internal/v1/gateway/box/conn_1/', '/api/2.0/files/content')
    ).toBe('http://sprite.internal/v1/gateway/box/conn_1/api/2.0/files/content');
    expect(() => normalizeGatewayBaseUrl('ftp://invalid-host')).toThrow();
  });

  it('routes Box, Pinecone, GitHub (all 3 endpoints), and AI through Connector URLs with ZERO raw auth headers', async () => {
    process.env.BOX_CONNECTOR_URL = `${gatewayBase}/v1/gateway/box/conn_box1`;
    process.env.BOX_ACCESS_TOKEN = 'should-never-be-sent';
    process.env.PINECONE_CONNECTOR_URL = `${gatewayBase}/v1/gateway/pinecone/conn_pc1`;
    process.env.PINECONE_API_KEY = 'should-never-be-sent';
    process.env.GITHUB_CONNECTOR_URL = `${gatewayBase}/v1/gateway/github/conn_gh1`;
    process.env.GITHUB_TOKEN = 'should-never-be-sent';
    process.env.AI_CONNECTOR_URL = `${gatewayBase}/v1/gateway/openai/conn_ai1`;
    process.env.AI_API_KEY = 'should-never-be-sent';

    expect(getBoxConnectorMode()).toBe('connector');
    expect(getPineconeConnectorMode()).toBe('connector');
    expect(getGitHubConnectorMode()).toBe('connector');
    expect(getAiConnectorMode()).toBe('connector');

    const inv = makeTestInvestigation();

    const boxRecord = await exportInvestigationToBox(inv);
    expect(boxRecord.mode).toBe('box-api');
    expect(boxRecord.fileId).toBe('box-file-9001');

    const dupes = await findPotentialDuplicates(inv, []);
    expect(dupes).toHaveLength(1);
    expect(dupes[0].source).toBe('pinecone');
    await indexInvestigationInPinecone(inv);

    const ghIssue = await fetchGitHubIssue(parseGitHubIssueUrl(inv.issueUrl));
    expect(ghIssue.repoPackageName).toBe('qs');

    const aiAnalysis = await analyzeGitHubIssue(ghIssue);
    expect(aiAnalysis.analysisMode).toBe('llm');
    expect(aiAnalysis.packageName).toBe('qs');

    // Verify all 3 GitHub paths + Box + Pinecone query/upsert + AI completions were routed via gateway
    const urls = recorded.map((r) => r.url);
    expect(urls.some((u) => u.endsWith('/issues/669'))).toBe(true);
    expect(urls.some((u) => u.includes('/issues/669/comments'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/contents/package.json'))).toBe(true);

    // Critical security guarantee: Connector Gateway holds the secret outside the Sprite.
    for (const req of recorded) {
      expect(req.headers.authorization).toBeUndefined();
      expect(req.headers['api-key']).toBeUndefined();
    }
  });

  it('reports mode: "connector" in GET /api/health for valid URLs and ignores malformed URLs', async () => {
    process.env.RUNNER_MODE = 'embedded';
    process.env.BOX_CONNECTOR_URL = 'http://sprite.internal/v1/gateway/box/conn_box';
    process.env.PINECONE_CONNECTOR_URL = 'not-a-valid-url';
    process.env.GITHUB_CONNECTOR_URL = 'http://sprite.internal/v1/gateway/github/conn_gh';
    process.env.AI_CONNECTOR_URL = 'ftp://bad-protocol';

    const app = createCoordinatorApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
      expect(res.status).toBe(200);
      const health = (await res.json()) as {
        runnerEnvKeysCount: number;
        connectors: Record<string, string>;
      };
      expect(health.runnerEnvKeysCount).toBe(0);
      expect(health.connectors.box).toBe('connector');
      expect(health.connectors.github).toBe('connector');
      // Malformed URLs must NOT falsely report 'connector'
      expect(health.connectors.pinecone).toBe('local-semantic');
      expect(health.connectors.ai).toBe('deterministic-parser');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('confirms zero raw API keys are committed in connectors, coordinator, runner, fixtures, or .env.example', async () => {
    const root = process.cwd();
    const dirs = ['connectors', 'coordinator', 'runner', 'fixtures'];
    const files: string[] = [path.join(root, '.env.example')];

    for (const d of dirs) {
      const entries = await fs.readdir(path.join(root, d));
      for (const e of entries) {
        if (e.endsWith('.ts') || e.endsWith('.cjs') || e.endsWith('.js')) {
          files.push(path.join(root, d, e));
        }
      }
    }

    const secretPatterns = [
      /\bsk-[A-Za-z0-9]{20,}\b/,
      /\bghp_[A-Za-z0-9]{20,}\b/,
      /\bpcsk_[A-Za-z0-9_-]{20,}\b/,
      /\bAIza[0-9A-Za-z_-]{30,}\b/,
    ];

    for (const file of files) {
      const content = await fs.readFile(file, 'utf8');
      for (const pat of secretPatterns) {
        expect(pat.test(content), `Potential raw secret found in ${file}`).toBe(false);
      }
    }
  });
});
