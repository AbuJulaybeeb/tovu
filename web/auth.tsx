import React, { createContext, useContext, useEffect } from 'react';
import { ClerkProvider, UserButton, useAuth, useClerk } from '@clerk/react';

/** Whether this deployment has sign-in. Local development without a Clerk key runs without it. */
const AuthEnabled = createContext(false);

type ClerkClient = ReturnType<typeof useClerk>;
let clerk: ClerkClient | null = null;

// A popup keeps the page, and whatever was typed into its form, in place.
const SIGN_IN = { withSignUp: true, oauthFlow: 'popup' } as const;

function ClerkBridge() {
  const client = useClerk();
  useEffect(() => {
    clerk = client;
    return () => {
      clerk = null;
    };
  }, [client]);
  return null;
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
    <ClerkProvider publishableKey={publishableKey}>
      <AuthEnabled.Provider value={true}>
        <ClerkBridge />
        {children}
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
