'use strict';

/**
 * TOVU Air-Gapped Sandbox Network & Privilege Guard
 * Preloaded via `node --require ./net-guard.cjs` into every untrusted runner child process.
 * Blocks outbound networking, child process spawning, and sensitive host probing.
 *
 * This is in-process JavaScript: it records and stops ordinary attempts, but it is not a
 * security boundary. On the Runner Sprite that boundary is the namespace sandbox in
 * sandbox.ts plus the host egress policy.
 */
const Module = require('module');

const BLOCKED_MODULES = new Set([
  'http',
  'node:http',
  'https',
  'node:https',
  'http2',
  'node:http2',
  'net',
  'node:net',
  'tls',
  'node:tls',
  'dns',
  'node:dns',
  'dns/promises',
  'node:dns/promises',
  'dgram',
  'node:dgram',
  'child_process',
  'node:child_process',
  'cluster',
  'node:cluster',
  'worker_threads',
  'node:worker_threads',
  'inspector',
  'node:inspector',
  'inspector/promises',
  'node:inspector/promises',
]);

function blockAction(action) {
  const msg = `[TOVU_SANDBOX_BLOCKED] Outbound network or privileged API blocked: ${action}`;
  try {
    process.stderr.write(msg + '\n');
  } catch {
    // ignore
  }
  const err = new Error(msg);
  err.code = 'ETOVUSANDBOX';
  throw err;
}

/**
 * Many packages load `http` or `child_process` at the top of a file they never use in a test. They
 * get a copy with the same names, where constants are real and every function blocks when it is
 * called. Nothing in the copy leads back to the real module.
 */
function inertCopy(value, name, depth = 0) {
  if (typeof value === 'function') {
    const blocked = function () {
      blockAction(`${name}()`);
    };
    for (const key of Object.keys(value)) {
      if (depth < 2) blocked[key] = inertCopy(value[key], `${name}.${key}`, depth + 1);
    }
    return blocked;
  }
  if (Array.isArray(value)) return value.filter((v) => typeof v !== 'object' && typeof v !== 'function');
  if (value === null || typeof value !== 'object') return value;
  const copy = {};
  if (depth < 2) for (const key of Object.keys(value)) copy[key] = inertCopy(value[key], `${name}.${key}`, depth + 1);
  return copy;
}

const PACKAGE_FILE = /[\\/]node_modules[\\/]/;
const inertCopies = new Map();
let copying = false;
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (BLOCKED_MODULES.has(request)) {
    // The test itself has no business with these, so there even loading one is reported.
    if (!PACKAGE_FILE.test((parent && parent.filename) || '')) blockAction(`require("${request}")`);
    const name = request.replace('node:', '');
    if (!inertCopies.has(name)) {
      copying = true;
      try {
        inertCopies.set(name, inertCopy(originalLoad(name, null, false), name));
      } finally {
        copying = false;
      }
    }
    return inertCopies.get(name);
  }
  return originalLoad.apply(this, arguments);
};

// `import()` and process.getBuiltinModule() reach built-ins without going through Module._load.
if (typeof Module.registerHooks === 'function') {
  Module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (!copying && BLOCKED_MODULES.has(specifier)) blockAction(`import("${specifier}")`);
      return nextResolve(specifier, context);
    },
  });
}
const originalGetBuiltin = process.getBuiltinModule;
const guarded = {
  getBuiltinModule(id) {
    if (BLOCKED_MODULES.has(String(id))) blockAction(`process.getBuiltinModule("${id}")`);
    return originalGetBuiltin.call(process, id);
  },
  binding: (name) => blockAction(`process.binding("${name}")`),
  _linkedBinding: (name) => blockAction(`process._linkedBinding("${name}")`),
  dlopen: () => blockAction('process.dlopen (native addon)'),
};
for (const [name, value] of Object.entries(guarded)) {
  Object.defineProperty(process, name, { configurable: false, writable: false, value });
}

// Block global fetch & WebSocket in Node 18+/24+
Object.defineProperty(globalThis, 'fetch', {
  configurable: false,
  writable: false,
  value: function blockedFetch(url) {
    blockAction(`fetch(${String(url)})`);
  },
});

if (typeof globalThis.WebSocket !== 'undefined') {
  Object.defineProperty(globalThis, 'WebSocket', {
    configurable: false,
    writable: false,
    value: function BlockedWebSocket(url) {
      blockAction(`WebSocket(${String(url)})`);
    },
  });
}

// Strip process.env so untrusted code cannot see any host variables or keys
for (const key of Object.keys(process.env)) {
  if (key !== 'NODE_ENV') {
    delete process.env[key];
  }
}
process.env.NODE_ENV = 'tovu-airgapped-sandbox';
