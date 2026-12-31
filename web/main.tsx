import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App.js';
import { AuthProvider } from './auth.js';

async function loadPublishableKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/config', { signal: AbortSignal.timeout(8000) });
    return ((await res.json()) as { clerkPublishableKey: string | null }).clerkPublishableKey;
  } catch {
    // The page is still useful for reading, and the Coordinator refuses anonymous actions anyway.
    return null;
  }
}

void loadPublishableKey().then((publishableKey) => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <AuthProvider publishableKey={publishableKey}>
        <App />
      </AuthProvider>
    </React.StrictMode>
  );
});
