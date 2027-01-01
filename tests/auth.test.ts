import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.TOVU_DB_PATH = `${process.env.TMPDIR || '/tmp'}/tovu-auth-test-${process.pid}.sqlite`;
});

import { clerkIssuer } from '../coordinator/auth.js';
import { db } from '../coordinator/db.js';
import { createCoordinatorApp } from '../coordinator/server.js';

const HOST = 'tovu-test.clerk.accounts.dev';
const ISSUER = `https://${HOST}`;
const KEY = `pk_test_${Buffer.from(`${HOST}$`).toString('base64')}`;
const SITE = 'https://tovu.example';

let server: http.Server;
let base: string;
let privateKey: CryptoKey;
let issueNumber = 0;

const realFetch = globalThis.fetch;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwks = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] };
  // Clerk's public keys come from here; GitHub answers 404 so every pipeline ends at once.
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${ISSUER}/.well-known/jwks.json`) return Response.json(jwks);
    if (url.startsWith(base)) return realFetch(input, init);
    return Response.json({}, { status: 404 });
  });
  server = http.createServer(createCoordinatorApp()).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await new Promise((r) => server.close(r));
});

afterEach(() => {
  vi.unstubAllEnvs();
  db.exec('DELETE FROM submissions');
});

function configure(env: Record<string, string> = {}) {
  vi.stubEnv('CLERK_PUBLISHABLE_KEY', KEY);
  vi.stubEnv('AUTH_ALLOWED_ORIGINS', SITE);
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
}

async function session(
  userId: string,
  { claims = {}, issuer = ISSUER, expires = '60s', key = privateKey }: {
    claims?: Record<string, unknown>; issuer?: string; expires?: string; key?: CryptoKey;
  } = {}
) {
  return new SignJWT({ azp: SITE, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject(userId).setIssuer(issuer).setIssuedAt().setExpirationTime(expires).sign(key);
}

const post = async (route: string, body: unknown, token?: string) => {
  const res = await fetch(base + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as { id: string; error?: string } };
};
const investigate = (token?: string) =>
  post('/api/investigations', { issueUrl: `https://github.com/acme/widget/issues/${++issueNumber}` }, token);

describe('sign-in', () => {
  it('reads the Clerk instance from the publishable key and rejects a malformed one', () => {
    expect(clerkIssuer(KEY)).toBe(ISSUER);
    expect(() => clerkIssuer('sk_test_secret')).toThrow();
    expect(() => clerkIssuer(`pk_test_${Buffer.from('evil.com/path$').toString('base64')}`)).toThrow();
  });

  it('refuses anonymous actions', async () => {
    configure();
    expect((await investigate()).status).toBe(401);
    expect((await post('/api/investigations/TOVU-001/approve', {})).status).toBe(401);
    expect((await post('/api/investigations/TOVU-001/export', {})).status).toBe(401);
  });

  it('accepts a real session', async () => {
    configure();
    expect((await investigate(await session('user_a'))).status).toBe(201);
  });

  it('refuses forged, expired, foreign and pending sessions', async () => {
    configure();
    const other = await generateKeyPair('RS256');
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: 'user_a', iss: ISSUER, exp: 9999999999, azp: SITE })
    ).toString('base64url')}.`;
    const bad = {
      forged: await session('user_a', { key: other.privateKey }),
      expired: await session('user_a', { expires: '-1m' }),
      'another Clerk app': await session('user_a', { issuer: 'https://other.clerk.accounts.dev' }),
      'another site': await session('user_a', { claims: { azp: 'https://evil.example' } }),
      pending: await session('user_a', { claims: { sts: 'pending' } }),
      unsigned,
      garbage: 'not-a-token',
    };
    for (const [name, token] of Object.entries(bad)) expect((await investigate(token)).status, name).toBe(401);
  });

  it('is read-only in production when sign-in is not configured', async () => {
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect((await investigate()).status).toBe(503);
  });
});

describe('privacy', () => {
  const read = async (route: string, headers: Record<string, string> = {}) => {
    const res = await fetch(base + route, { headers });
    const text = route.endsWith('/events') ? '' : await res.text();
    await res.body?.cancel().catch(() => {});
    return { status: res.status, ids: text.includes('"investigations"') ? (JSON.parse(text).investigations as Array<{ id: string }>).map((i) => i.id) : [] };
  };
  const as = (token: string) => ({ authorization: `Bearer ${token}` });

  it('shows each person only their own investigations', async () => {
    configure();
    vi.stubEnv('TOVU_OPERATOR_TOKEN', 'op-secret');
    const [a, b] = [await session('user_a'), await session('user_b')];
    const mine = (await investigate(a)).body.id;
    const theirs = (await investigate('op-secret')).body.id;

    expect((await read('/api/investigations', as(a))).ids).toEqual([mine]);
    expect((await read('/api/investigations', as(b))).ids).toEqual([]);
    expect((await read('/api/investigations')).ids).toEqual([]);
    expect((await read('/api/investigations', as('op-secret'))).ids).toEqual(expect.arrayContaining([mine, theirs]));
    for (const route of ['', '/events', '/evidence']) {
      expect((await read(`/api/investigations/${mine}${route}`, as(a))).status, route).toBe(200);
      expect((await read(`/api/investigations/${mine}${route}`, as(b))).status, route).toBe(404);
      expect((await read(`/api/investigations/${mine}${route}`)).status, route).toBe(401);
      expect((await read(`/api/investigations/${theirs}${route}`, as(a))).status, route).toBe(404);
    }
  });

  it('starts a separate job when somebody else is already checking the same issue', async () => {
    configure();
    const issueUrl = 'https://github.com/acme/widget/issues/9999';
    const ids = await Promise.all(
      ['user_a', 'user_b'].map(async (u) => (await post('/api/investigations', { issueUrl }, await session(u))).body.id)
    );
    expect(new Set(ids).size).toBe(2);
  });
});

describe('usage limits', () => {
  it('caps each person, and failed requests do not count', async () => {
    configure({ USAGE_LIMIT_PER_USER: '2' });
    const a = await session('user_a');
    expect((await post('/api/investigations', { issueUrl: 'https://example.com/nope' }, a)).status).toBe(400);
    expect([(await investigate(a)).status, (await investigate(a)).status]).toEqual([201, 201]);
    const third = await investigate(a);
    expect(third.status).toBe(429);
    expect(third.body.error).toMatch(/all 2 investigations/);
    expect((await investigate(await session('user_b'))).status).toBe(201);
  });

  it('holds under simultaneous requests', async () => {
    configure({ USAGE_LIMIT_PER_USER: '3' });
    const a = await session('user_a');
    const statuses = await Promise.all(Array.from({ length: 8 }, () => investigate(a).then((r) => r.status)));
    expect(statuses.filter((s) => s === 201)).toHaveLength(3);
  });

  it('caps everyone together', async () => {
    configure({ USAGE_LIMIT_TOTAL: '1' });
    expect((await investigate(await session('user_a'))).status).toBe(201);
    expect((await investigate(await session('user_b'))).status).toBe(429);
  });

  it('frees up after 24 hours', async () => {
    configure({ USAGE_LIMIT_PER_USER: '1' });
    const a = await session('user_a');
    await investigate(a);
    db.exec(`UPDATE submissions SET created_at = created_at - ${25 * 60 * 60 * 1000}`);
    expect((await investigate(a)).status).toBe(201);
  });
});

describe('ownership', () => {
  it('lets only the submitter or an operator act on an investigation', async () => {
    configure({ TOVU_OPERATOR_TOKEN: 'operator-secret' });
    const { body } = await investigate(await session('user_a'));
    const act = async (token: string) =>
      (await post(`/api/investigations/${body.id}/approve`, { action: 'quarantine' }, token)).status;
    expect(await act(await session('user_b'))).toBe(403);
    expect(await act('wrong-secret')).toBe(401);
    expect(await act(await session('user_a'))).not.toBe(403);
    expect(await act('operator-secret')).not.toBe(403);
  });

  it('never exposes who submitted an investigation', async () => {
    configure();
    await investigate(await session('user_private'));
    expect(await (await fetch(`${base}/api/investigations`)).text()).not.toContain('user_private');
  });
});
