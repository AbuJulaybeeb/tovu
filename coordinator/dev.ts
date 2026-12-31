import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';

// Local development only. `.env.local` also holds deployment secrets, so take just the public
// Clerk key from it. A shared `.env` would hand the key to the Runner, which must hold none.
if (process.env.CLERK_PUBLISHABLE_KEY === undefined && existsSync('.env.local')) {
  const key = parse(readFileSync('.env.local')).CLERK_PUBLISHABLE_KEY;
  if (key) process.env.CLERK_PUBLISHABLE_KEY = key;
}

await import('./server.js');
