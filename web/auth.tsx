import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ClerkProvider, UserButton, useAuth, useClerk } from '@clerk/react';

/** Whether this deployment has sign-in. Local development without a Clerk key runs without it. */
const AuthEnabled = createContext(false);

type ClerkClient = ReturnType<typeof useClerk>;
let clerk: ClerkClient | null = null;

// A popup keeps the page, and whatever was typed into its form, in place.
const SIGN_IN = { withSignUp: true, oauthFlow: 'popup' } as const;

// Clerk's windows use the site's own colours from index.css, so they follow dark mode too.
const APPEARANCE: React.ComponentProps<typeof ClerkProvider>['appearance'] = {
  variables: {
    colorPrimary: 'var(--accent-lemon)',
    colorPrimaryForeground: '#0a0d0b',
    colorBackground: 'var(--bg-surface)',
    colorForeground: 'var(--text-primary)',
    colorMuted: 'var(--bg-surface-2)',
    colorMutedForeground: 'var(--text-secondary)',
    colorNeutral: 'var(--text-primary)',
    colorInput: 'var(--bg-surface)',
    colorInputForeground: 'var(--text-primary)',
    colorRing: 'var(--accent-lemon-dark)',
    colorModalBackdrop: 'rgba(10, 13, 11, 0.6)',
    borderRadius: '0.75rem',
    fontFamily: "'Inter', sans-serif",
  },
  elements: {
    headerTitle: { fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif", fontWeight: 800 },
    formButtonPrimary: { fontWeight: 700 },
    socialButtonsBlockButtonText: { color: 'var(--text-primary)' },
    // Lime text is unreadable on white.
    footerActionLink: { color: 'var(--accent-text)', '&:hover': { color: 'var(--accent-text)' } },
    formFieldAction: { color: 'var(--accent-text)' },
    formResendCodeLink: { color: 'var(--accent-text)' },
    identityPreviewEditButton: { color: 'var(--accent-text)' },
  },
};

interface AccountGate {
  /** Runs `then` once somebody is signed in, asking them to sign up first when nobody is. */
  requireAccount: (then: () => void) => void;
  /** Someone asked to go on, but Clerk is still loading. */
  waiting: boolean;
  /** Undefined while Clerk is loading or switching sessions, and when there is no sign-in. */
  signedIn?: boolean;
  /** Changes when a different person is signed in. */
  userId?: string | null;
}

const AccountGateContext = createContext<AccountGate>({ requireAccount: (then) => then(), waiting: false });

export const useAccountGate = () => useContext(AccountGateContext);

/** Calls `onSignOut` when a signed-in person signs out, here or in another tab. */
export function useOnSignOut(onSignOut: () => void) {
  const { signedIn } = useAccountGate();
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (signedIn === undefined) return;
    if (wasSignedIn.current && !signedIn) onSignOut();
    wasSignedIn.current = signedIn;
  }, [signedIn, onSignOut]);
}

/** If Clerk cannot load, go on without an account: reading is public, and actions still ask. */
const CLERK_TIMEOUT_MS = 20_000;

function ClerkGate({ children }: { children: React.ReactNode }) {
  const client = useClerk();
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [pending, setPending] = useState<(() => void) | null>(null);

  useEffect(() => {
    clerk = client;
    return () => {
      clerk = null;
    };
  }, [client]);

  useEffect(() => {
    if (!pending) return;
    const proceed = () => {
      setPending(null);
      pending();
    };
    if (isSignedIn) return proceed();
    if (isLoaded) return client.openSignUp({ oauthFlow: 'popup' });
    const timer = setTimeout(proceed, CLERK_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pending, isLoaded, isSignedIn, client]);

  const gate = useMemo<AccountGate>(
    () => ({
      requireAccount: (then) => setPending(() => then),
      waiting: Boolean(pending) && !isLoaded,
      signedIn: isSignedIn,
      userId,
    }),
    [pending, isLoaded, isSignedIn, userId]
  );
  return <AccountGateContext.Provider value={gate}>{children}</AccountGateContext.Provider>;
}

/** The app has one page, so returning to it after sign-in must not reload it. */
function goTo(to: string) {
  const url = new URL(to, window.location.href);
  if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) window.location.assign(url);
}

export function AuthProvider({
  publishableKey,
  children,
}: {
  publishableKey: string | null;
  children: React.ReactNode;
}) {
  if (!publishableKey) return <>{children}</>;
  return (
    <ClerkProvider publishableKey={publishableKey} appearance={APPEARANCE} routerPush={goTo} routerReplace={goTo}>
      <AuthEnabled.Provider value={true}>
        <ClerkGate>{children}</ClerkGate>
      </AuthEnabled.Provider>
    </ClerkProvider>
  );
}

const failure = (error: string, status: number) => Response.json({ error }, { status });

/** The current session token, or null when nobody is signed in. Rejects when Clerk does not answer. */
async function sessionToken(skipCache = false): Promise<string | null> {
  return (await clerk?.session?.getToken({ skipCache })) ?? null;
}

async function fetchAs(token: string, url: string, init: RequestInit): Promise<Response> {
  const send = (t: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${t}`);
    return fetch(url, { ...init, headers });
  };
  const res = await send(token);
  if (res.status !== 401) return res;
  // A token lasts a minute, and a laptop that slept can still hold an old one. Nothing ran yet.
  const fresh = await sessionToken(true).catch(() => null);
  return fresh && fresh !== token ? send(fresh) : res;
}

/** `fetch` for reading the signed-in person's own data. Never opens a dialog. */
export async function readFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await sessionToken();
  return token ? fetchAs(token, url, init) : fetch(url, init);
}

/**
 * `fetch` for actions that need an account. When nobody is signed in it opens the sign-in dialog
 * and answers with the same 401 the Coordinator would, so callers show one kind of error.
 */
export async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!clerk) return fetch(url, init);
  if (!clerk.loaded) return failure('Sign-in is still loading. Try again in a moment.', 401);
  let token: string | null;
  try {
    token = await sessionToken();
  } catch {
    return failure('Could not reach the sign-in service. Check your connection and try again.', 503);
  }
  if (!token) {
    clerk.openSignIn(SIGN_IN);
    return failure('Sign in with Google or GitHub, then try again.', 401);
  }
  return fetchAs(token, url, init);
}

/**
 * Signing out, for a visible "Log out" button. `signedIn` is false when nobody is, and when the
 * deployment has no sign-in. `useOnSignOut` then returns people to the landing page.
 */
export function useLogOut() {
  const { signedIn } = useAccountGate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const logOut = async () => {
    if (busy || !clerk) return;
    setBusy(true);
    setError(null);
    try {
      await clerk.signOut();
    } catch {
      setError('Could not log out. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return { signedIn: Boolean(signedIn), busy, error, logOut };
}

function ClerkAccountButton({ className }: { className: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const client = useClerk();
  if (!isLoaded) return null;
  if (isSignedIn) return <UserButton />;
  return (
    <button type="button" className={className} onClick={() => client.openSignIn(SIGN_IN)}>
      Sign in
    </button>
  );
}

/** "Sign in", or the account menu once signed in. Nothing when the deployment has no sign-in. */
export function AccountButton({ className = '' }: { className?: string }) {
  return useContext(AuthEnabled) ? <ClerkAccountButton className={className} /> : null;
}
