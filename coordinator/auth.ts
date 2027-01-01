import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * Sign-in through Clerk, using nothing but its *publishable* key. The key names the Clerk
 * instance, and the instance publishes the public keys that verify its session tokens, so no
 * Clerk secret ever has to reach a Sprite.
 */

export interface Viewer {
  userId: string;
  /** Operators run the live checks: no usage limit, and they may act on any investigation. */
  operator: boolean;
}

export function getPublishableKey(): string | null {
  return process.env.CLERK_PUBLISHABLE_KEY?.trim() || null;
}

/** `pk_test_<base64("host$")>` → `https://host`, which is also the `iss` of every token. */
export function clerkIssuer(publishableKey: string): string {
  const encoded = publishableKey.match(/^pk_(?:test|live)_([A-Za-z0-9+/_=-]+)$/)?.[1];
  const host = encoded && Buffer.from(encoded, 'base64').toString('utf8');
  if (!host || !/^[a-z0-9.-]+\$$/i.test(host)) {
    throw new Error('CLERK_PUBLISHABLE_KEY is not a valid Clerk publishable key');
  }
  return `https://${host.slice(0, -1)}`;
}

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

async function verifySession(token: string, publishableKey: string): Promise<string> {
  const issuer = clerkIssuer(publishableKey);
  let keys = keySets.get(issuer);
  if (!keys) keySets.set(issuer, (keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))));

  const { payload } = await jwtVerify(token, keys, {
    issuer,
    algorithms: ['RS256'],
    clockTolerance: 30,
    requiredClaims: ['sub', 'exp'],
  });

  // The publishable key is public, so another site could mint tokens with it; `azp` says which did.
  const origins = (process.env.AUTH_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length > 0 && !origins.includes(String(payload.azp))) throw new Error('Unexpected origin');
  if (payload.sts === 'pending') throw new Error('Session is pending');
  return payload.sub!;
}

function isOperatorToken(token: string): boolean {
  const expected = process.env.TOVU_OPERATOR_TOKEN?.trim();
  if (!expected) return false;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(token), digest(expected));
}

const viewers = new WeakMap<Request, Viewer>();

/** The signed-in viewer of a request that passed `requireSignIn`. */
export function viewerOf(req: Request): Viewer {
  const viewer = viewers.get(req);
  if (!viewer) throw new Error('viewerOf() needs requireSignIn');
  return viewer;
}

const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

/** Who is reading, or null when nobody is signed in. */
export async function readerOf(req: Request): Promise<Viewer | null> {
  const token = bearer(req);
  if (token && isOperatorToken(token)) return { userId: 'operator', operator: true };
  const publishableKey = getPublishableKey();
  if (!publishableKey) return process.env.NODE_ENV === 'production' ? null : { userId: 'local-dev', operator: true };
  if (!token) return null;
  return verifySession(token, publishableKey).then((userId) => ({ userId, operator: false }), () => null);
}

export const requireSignIn: RequestHandler = async (req, res, next) => {
  const token = bearer(req);
  if (token && isOperatorToken(token)) {
    viewers.set(req, { userId: 'operator', operator: true });
    return next();
  }

  const publishableKey = getPublishableKey();
  if (!publishableKey) {
    // Local development needs no accounts, but a deployment must never be open by accident.
    if (process.env.NODE_ENV === 'production') {
      res.status(503).json({ error: 'Sign-in is not configured on this deployment, so it is read-only.' });
      return;
    }
    viewers.set(req, { userId: 'local-dev', operator: true });
    return next();
  }

  if (!token) {
    res.status(401).json({ error: 'Sign in with Google or GitHub to do this.' });
    return;
  }
  try {
    viewers.set(req, { userId: await verifySession(token, publishableKey), operator: false });
  } catch (err) {
    const code = (err as { code?: string }).code ?? (err instanceof Error ? err.message : 'unknown');
    console.warn(`[TOVU Auth] session refused: ${code}`);
    // Clerk's keys could not be fetched: the session may be fine, so do not ask for a new sign-in.
    if (!/^ERR_JW[TS]_|^ERR_JOSE_ALG|^ERR_JWKS_(?:NO|MULTIPLE)|^Unexpected origin|^Session is pending/.test(code)) {
      res.status(503).json({ error: 'The sign-in service did not answer. Try again in a moment.' });
      return;
    }
    res.status(401).json({ error: 'Your session has ended. Sign in again to do this.' });
    return;
  }
  next();
};
