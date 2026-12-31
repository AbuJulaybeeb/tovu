import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ClerkProvider, UserButton, useAuth, useClerk } from '@clerk/react';

/** Whether this deployment has sign-in. Local development without a Clerk key runs without it. */
const AuthEnabled = createContext(false);

type ClerkClient = ReturnType<typeof useClerk>;
let clerk: ClerkClient | null = null;

// A popup keeps the page, and whatever was typed into its form, in place.
const SIGN_IN = { withSignUp: true, oauthFlow: 'popup' } as const;

interface AccountGate {
  /** Runs `then` once somebody is signed in, asking them to sign up first when nobody is. */
  requireAccount: (then: () => void) => void;
  /** Someone asked to go on, but Clerk is still loading. */
  waiting: boolean;
  /** Undefined while Clerk is loading or switching sessions, and when there is no sign-in. */
  signedIn?: boolean;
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
  const { isLoaded, isSignedIn } = useAuth();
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
    }),
    [pending, isLoaded, isSignedIn]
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
    <ClerkProvider publishableKey={publishableKey} routerPush={goTo} routerReplace={goTo}>
      <AuthEnabled.Provider value={true}>
        <ClerkGate>{children}</ClerkGate>
      </AuthEnabled.Provider>
    </ClerkProvider>
  );
}

/**
 * `fetch` for actions that need an account. When nobody is signed in it opens the sign-in dialog
 * and answers with the same 401 the Coordinator would, so callers show one kind of error.
 */
export async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (clerk) {
    const token = await clerk.session?.getToken();
    if (!token) {
      if (clerk.loaded) clerk.openSignIn(SIGN_IN);
      return Response.json(
        { error: clerk.loaded ? 'Sign in with Google or GitHub, then try again.' : 'Sign-in is still loading. Try again in a moment.' },
        { status: 401 }
      );
    }
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, { ...init, headers });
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
