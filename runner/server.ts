import 'dotenv/config';
import express from 'express';
import { z } from 'zod';
import { executeRunnerJob, ISOLATION_MODE } from './sandbox.js';
import {
  CHECKPOINT_ID,
  INSTANCE_ID,
  countCredentialEnvKeys,
  isDirty,
  markDirty,
  measureHostEgressBlocked,
  restoreCheckpoint,
} from './lifecycle.js';

const app = express();
app.use(express.json({ limit: '25mb' }));

const RUNNER_PORT = Number(process.env.RUNNER_PORT || 4200);
const RUNNER_HOST = process.env.RUNNER_HOST || '127.0.0.1';
const RUNNER_SECRET = process.env.RUNNER_SHARED_SECRET || 'tovu-local-runner-secret';

if (!process.env.RUNNER_SHARED_SECRET && !['127.0.0.1', 'localhost', '::1'].includes(RUNNER_HOST)) {
  console.error('[TOVU Runner] RUNNER_SHARED_SECRET is required when listening beyond loopback.');
  process.exit(1);
}

let busy = false;
let restoreError: string | null = null;
let hostEgressBlocked: boolean | null = null;

const PackageSpecSchema = z.object({
  name: z.string().min(1).max(214),
  version: z.string().min(1).max(64),
  tarballBase64: z.string().min(10),
});

const RunnerJobSchema = z.object({
  investigationId: z.string().min(1).max(64),
  packageName: z.string().min(1).max(214),
  testCode: z.string().min(1).max(64000),
  runsPerVersion: z.number().int().min(1).max(5).default(3),
  timeoutMs: z.number().int().min(1000).max(15000).default(8000),
  reportedPackage: PackageSpecSchema,
  latestPackage: PackageSpecSchema.nullable(),
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'tovu-isolated-runner',
    instanceId: INSTANCE_ID,
    ready: !busy && !isDirty(),
    dirty: isDirty(),
    checkpointId: CHECKPOINT_ID,
    restoreError,
    isolationMode: ISOLATION_MODE,
    hostEgressBlocked,
    // On the Runner Sprite this is the measured host policy. In local `process` mode only
    // the test child is blocked, by net-guard.cjs; see hostEgressBlocked for the host.
    networkBlocked: ISOLATION_MODE === 'namespace' ? hostEgressBlocked === true : true,
    envKeysCount: countCredentialEnvKeys(),
  });
});

async function restoreAfterJob(): Promise<void> {
  restoreError = await restoreCheckpoint();
  console.error(`[TOVU Runner] ${restoreError}. Refusing further jobs.`);
}

app.post('/run', async (req, res) => {
  const authHeader = req.header('x-tovu-runner-secret');
  if (authHeader !== RUNNER_SECRET) {
    res.status(401).json({ error: 'Unauthorized runner request' });
    return;
  }

  const parsed = RunnerJobSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid runner job payload', details: parsed.error.flatten() });
    return;
  }

  if (busy || isDirty()) {
    res.status(503).json({ error: 'Runner is busy or being restored to its clean checkpoint' });
    return;
  }

  busy = true;
  try {
    markDirty(parsed.data.investigationId);
    const result = await executeRunnerJob(parsed.data);
    res.json({ ...result, cleanupCheckpointId: CHECKPOINT_ID, runnerInstanceId: INSTANCE_ID });
  } catch (err) {
    res.status(500).json({
      error: 'Runner execution failed',
      message: err instanceof Error ? err.message : String(err),
    });
  }

  if (!CHECKPOINT_ID) {
    busy = false;
    return;
  }
  // Restoring kills this process, so let the evidence leave first. `busy` stays set.
  if (res.writableFinished || res.destroyed) void restoreAfterJob();
  else res.once('close', () => void restoreAfterJob());
});

app.listen(RUNNER_PORT, RUNNER_HOST, () => {
  console.log(`[TOVU Runner] Isolated sandbox worker listening on http://${RUNNER_HOST}:${RUNNER_PORT}`);
  console.log(`[TOVU Runner] isolation=${ISOLATION_MODE} checkpoint=${CHECKPOINT_ID ?? 'none (workspace wipe only)'}`);
  void measureHostEgressBlocked().then((blocked) => {
    hostEgressBlocked = blocked;
    console.log(`[TOVU Runner] Host egress ${blocked ? 'blocked' : 'OPEN'}`);
  });
  // A marker at boot means a job ended without a completed restore.
  if (isDirty()) void restoreAfterJob();
});
