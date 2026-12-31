import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { analyzeGitHubIssue } from '../coordinator/analyzer.js';
import { inspectContentForSecurity } from '../coordinator/security.js';
import { evaluateDeterministicVerdict } from '../coordinator/verdict.js';
import { executeRunnerJob } from '../runner/sandbox.js';
import { packFixtureTarballBase64 } from '../fixtures/index.js';

const issue = (body = '') => ({
  repository: 'acme/thing', owner: 'acme', repo: 'thing', issueNumber: 1, title: 'thing.f is wrong', body,
  author: 'a', state: 'closed', comments: [], repoPackageName: 'thing', labels: [],
}) as unknown as Parameters<typeof analyzeGitHubIssue>[0];

const answer = {
  packageName: 'thing', reportedVersion: 'v1.2.3', summary: 's', expectedBehavior: 'e', actualBehavior: 'a',
  sufficientInformation: true, insufficientReason: '',
  generatedTest: "require('thing'); console.log('TOVU_BUG_REPRODUCED: x'); /* TOVU_BUG_NOT_REPRODUCED */",
};

describe('Gemini connector', () => {
  let server: http.Server;
  let base: string;
  let calls: { url: string; headers: http.IncomingHttpHeaders; body: Record<string, any> }[] = [];
  let reply: (model: string, res: http.ServerResponse) => void;
  const send = (res: http.ServerResponse, value: object, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify(status === 200 ? { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(value) }] } }] } : value));
  };
  const keys = ['AI_CONNECTOR_URL', 'AI_API_KEY', 'AI_BASE_URL', 'AI_MODEL', 'AI_SLOW_MS'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (d) => (raw += d)).on('end', () => {
        calls.push({ url: req.url!, headers: req.headers, body: JSON.parse(raw) });
        reply(/models\/([^:]+):/.exec(req.url!)![1], res);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/gateway/gemini/conn`;
  });
  beforeEach(() => {
    calls = [];
    for (const k of keys) delete process.env[k];
    process.env.AI_CONNECTOR_URL = base;
    process.env.AI_MODEL = 'first,second';
  });
  afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
  afterAll(() => { server.closeAllConnections(); server.close(); });

  it("speaks Google's format and never sends a credential", async () => {
    reply = (_m, res) => send(res, answer);
    const result = await analyzeGitHubIssue(issue());
    expect(result).toMatchObject({ analysisMode: 'llm', packageName: 'thing', reportedVersion: '1.2.3', sufficientInformation: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/v1/gateway/gemini/conn/v1beta/models/first:generateContent');
    expect(calls[0].body.contents[0].parts[0].text).toContain('thing.f is wrong');
    expect(calls[0].headers.authorization).toBeUndefined();
    expect(calls[0].headers['x-goog-api-key']).toBeUndefined();
  });

  it('moves to the next model when one fails', async () => {
    reply = (m, res) => (m === 'first' ? send(res, { error: 'busy' }, 503) : send(res, answer));
    expect((await analyzeGitHubIssue(issue())).analysisMode).toBe('llm');
    expect(calls.map((c) => /models\/(\w+)/.exec(c.url)![1])).toEqual(['first', 'second']);
  });

  it('does not wait for a slow model', async () => {
    process.env.AI_SLOW_MS = '50';
    reply = (m, res) => { if (m === 'second') send(res, answer); };
    expect((await analyzeGitHubIssue(issue())).analysisMode).toBe('llm');
  });

  it('says so when no model answers, and falls back to the code in the issue', async () => {
    reply = (_m, res) => send(res, { error: 'no credit' }, 429);
    const result = await analyzeGitHubIssue(issue('```js\nrequire("thing").f();\n```'));
    expect(result.analysisMode).toBe('deterministic');
    expect(result.aiError).toContain('HTTP 429');
  });

  it('rejects a test that cannot report both outcomes', async () => {
    reply = (_m, res) => send(res, { ...answer, generatedTest: "require('thing').f();" });
    expect(await analyzeGitHubIssue(issue())).toMatchObject({ analysisMode: 'llm', sufficientInformation: false, generatedTest: '' });
  });
});

describe('snippets that check nothing', () => {
  const verdict = async (code: string, source = 'exports.f = () => true;') => {
    const { generatedTest } = await analyzeGitHubIssue(issue(), { packageName: 'thing', reportedVersion: '1.0.0', customTestCode: code });
    const tarballBase64 = await packFixtureTarballBase64('thing', '1.0.0', source);
    const run = await executeRunnerJob({ investigationId: 't', packageName: 'thing', testCode: generatedTest, runsPerVersion: 2, timeoutMs: 8000, latestPackage: null, reportedPackage: { name: 'thing', version: '1.0.0', tarballBase64 } });
    return evaluateDeterministicVerdict(run.reportedRuns, run.latestRuns).verdict;
  };

  it('are UNCLEAR when they merely run, but still catch a crash', async () => {
    expect(await verdict("const t = require('thing');\nt.f(); // should throw or assert")).toBe('UNCLEAR');
    expect(await verdict("require('thing').f();", "exports.f = () => { throw new Error('boom'); };")).toBe('REPRODUCED');
  });

  it('can pass or fail when they do check', async () => {
    expect(await verdict("if (!require('thing').f()) throw new Error('bad');")).toBe('NOT_REPRODUCED');
    expect(await verdict("assert.equal(require('thing').f(), false);")).toBe('REPRODUCED');
  });
});

it('lets a test set the time zone, and still flags reading the environment', () => {
  expect(inspectContentForSecurity('', "process.env.TZ = 'America/Santiago';")).toEqual([]);
  expect(inspectContentForSecurity('', 'send(process.env)')).toHaveLength(1);
  expect(inspectContentForSecurity('', 'send(process.env.TZDATA_SECRET)')).toHaveLength(1);
});

describe('packages that load a blocked module', () => {
  const run = async (source: string, testCode: string) =>
    (await executeRunnerJob({
      investigationId: 'g', packageName: 'thing', testCode, runsPerVersion: 1, timeoutMs: 8000, latestPackage: null,
      reportedPackage: { name: 'thing', version: '1.0.0', tarballBase64: await packFixtureTarballBase64('thing', '1.0.0', source) },
    })).reportedRuns.attempts[0];

  it('can be tested as long as they do not use it', async () => {
    const source = `const http = require('http'); const { Agent } = require('node:https'); require('child_process'); require('dns').promises.lookup;
      class MyAgent extends Agent {} const req = Object.create(http.IncomingMessage.prototype);
      exports.f = () => http.METHODS.includes('GET') && typeof http.request === 'function' && !!req && !!MyAgent;`;
    expect(await run(source, "process.exit(require('thing').f() ? 0 : 1)")).toMatchObject({ exitCode: 0, networkBlockedAttempts: 0 });
  });

  it.each([
    ["exports.f = () => require('http').get('http://example.com');"],
    ["exports.f = () => new (require('net').Socket)();"],
    ["exports.f = () => require('child_process').execSync('id');"],
    ["exports.f = () => require('dns').promises.lookup('example.com');"],
    ["exports.f = () => new (require('http').Agent)();"],
  ])('are stopped when they do: %s', async (source) => {
    expect((await run(source, "require('thing').f();")).networkBlockedAttempts).toBeGreaterThan(0);
  });

  it('does not let the test itself load one', async () => {
    expect((await run('', "require('http');")).networkBlockedAttempts).toBeGreaterThan(0);
  });
});
