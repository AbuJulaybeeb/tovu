import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express, { type RequestHandler } from 'express';
import cors from 'cors';
import { z } from 'zod';
import {
  getEvents,
  getInvestigation,
  runnerHistory,
  saveInvestigation,
} from './db.js';
import {
  approveAndExecuteInvestigation,
  createAndStartInvestigation,
  sseBus,
} from './orchestrator.js';
import { getPublishableKey, readerOf, requireSignIn, viewerOf } from './auth.js';
import {
  activeInvestigationOf,
  assignSubmission,
  investigationsOf,
  mayManage,
  releaseSubmission,
  reserveSubmission,
  UsageLimitError,
} from './usage.js';
import { fetchRunnerHealth, resolveRunnerUrl, type RunnerHealth } from './runner-client.js';
import { getGitHubConnectorMode, parseGitHubIssueUrl } from '../connectors/github.js';
import { getAiConnectorMode } from './analyzer.js';
import {
  buildInvestigationMarkdownReport,
  exportInvestigationToBox,
  getBoxConnectorMode,
} from '../connectors/box.js';
import { getPineconeConnectorMode } from '../connectors/pinecone.js';
import type { Investigation, InvestigationEvent, SandboxTelemetry } from '../shared/types.js';

export function createCoordinatorApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const RUNNER_URL = resolveRunnerUrl();

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'tovu-coordinator',
      node: process.version,
      timestamp: new Date().toISOString(),
    });
  });

  const CreateInvestigationSchema = z.object({
    issueUrl: z.string().url(),
    packageName: z.string().max(214).optional(),
    reportedVersion: z.string().max(64).optional(),
    customTestCode: z.string().max(64000).optional(),
  });

  const ApproveSchema = z.object({
    action: z.enum(['approve', 'quarantine']).default('approve'),
  });

  app.get('/api/health', async (_req, res) => {
    // Embedded mode has no separate Runner: the test child is stripped and net-guarded.
    const runnerHealth: RunnerHealth | null = RUNNER_URL
      ? await fetchRunnerHealth(RUNNER_URL)
      : { ok: true, networkBlocked: true, envKeysCount: 0 };

    // Counted here because a restored Runner starts over with no history.
    const { executed, lastCleanup } = runnerHistory();

    const telemetry: SandboxTelemetry = {
      coordinatorOnline: true,
      runnerOnline: Boolean(runnerHealth?.ok),
      runnerNetworkBlocked: Boolean(runnerHealth?.networkBlocked),
      runnerEnvKeysCount: runnerHealth?.envKeysCount ?? 0,
      lastCheckpointId: lastCleanup?.checkpointId ?? null,
      lastCleanupAt: lastCleanup?.at ?? null,
      totalRunsCompleted: executed,
      connectors: {
        github: getGitHubConnectorMode(),
        ai: getAiConnectorMode(),
        box: getBoxConnectorMode(),
        pinecone: getPineconeConnectorMode(),
      },
    };

    res.json(telemetry);
  });

  app.get('/api/config', (_req, res) => {
    res.json({ clerkPublishableKey: getPublishableKey() });
  });

  const requireOwner: RequestHandler<{ id: string }> = (req, res, next) => {
    if (mayManage(viewerOf(req as never), req.params.id)) return next();
    res.status(403).json({ error: 'Only the person who started this investigation can do this.' });
  };

  // 1. POST /api/investigations
  app.post('/api/investigations', requireSignIn, async (req, res) => {
    const parsed = CreateInvestigationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const canonical = parseGitHubIssueUrl(parsed.data.issueUrl);
      const viewer = viewerOf(req);
      const existingActive = activeInvestigationOf(viewer, canonical.canonicalUrl);
      if (existingActive) {
        res.status(200).json(existingActive);
        return;
      }

      const reservation = reserveSubmission(viewer);
      let inv: Investigation;
      try {
        inv = await createAndStartInvestigation(parsed.data, viewer);
      } catch (err) {
        releaseSubmission(reservation);
        throw err;
      }
      assignSubmission(reservation, inv.id);
      res.status(201).json(inv);
    } catch (err) {
      res.status(err instanceof UsageLimitError ? 429 : 400).json({
        error: err instanceof Error ? err.message : 'Unable to create investigation',
      });
    }
  });

  // 2. GET /api/investigations
  app.get('/api/investigations', async (req, res) => {
    const viewer = await readerOf(req);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ investigations: viewer ? investigationsOf(viewer) : [] });
  });

  /** An investigation is private to the person who started it, and to operators. */
  const requireReader: RequestHandler<{ id: string }> = async (req, res, next) => {
    const viewer = await readerOf(req as never);
    res.setHeader('Cache-Control', 'private, no-store');
    if (viewer && mayManage(viewer, req.params.id)) return next();
    if (viewer) res.status(404).json({ error: `Investigation ${req.params.id} not found` });
    else res.status(401).json({ error: 'Sign in to see your investigations.' });
  };

  // 3. GET /api/investigations/:id
  app.get('/api/investigations/:id', requireReader, (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }
    res.json(inv);
  });

  // 4. GET /api/investigations/:id/events (SSE live stream)
  app.get('/api/investigations/:id/events', requireReader, (req, res) => {
    const id = req.params.id;
    const inv = getInvestigation(id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${id} not found` });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Replay existing persisted events so reconnecting clients catch up seamlessly
    const history = getEvents(id);
    for (const evt of history) {
      res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
    }
    res.write(`event: state\ndata: ${JSON.stringify(inv)}\n\n`);

    const onEvent = (evt: InvestigationEvent) => {
      res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
    };
    const onState = (updated: Investigation) => {
      res.write(`event: state\ndata: ${JSON.stringify(updated)}\n\n`);
    };

    sseBus.on(`event:${id}`, onEvent);
    sseBus.on(`state:${id}`, onState);

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseBus.off(`event:${id}`, onEvent);
      sseBus.off(`state:${id}`, onState);
    });
  });

  // 5. GET /api/investigations/:id/evidence
  app.get('/api/investigations/:id/evidence', requireReader, (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }

    res.json({
      id: inv.id,
      verdict: inv.verdict,
      verdictReason: inv.verdictReason,
      securityStatus: inv.securityStatus,
      securityFlags: inv.securityFlags,
      generatedTest: inv.generatedTest,
      reportedRuns: inv.reportedRuns,
      latestRuns: inv.latestRuns,
      cleanupStatus: inv.cleanupStatus,
      cleanupCheckpointId: inv.cleanupCheckpointId,
      suggestedReply: inv.suggestedReply,
      markdownReport: buildInvestigationMarkdownReport(inv),
    });
  });

  // 6. POST /api/investigations/:id/approve
  app.post('/api/investigations/:id/approve', requireSignIn, requireOwner, async (req, res) => {
    const parsed = ApproveSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval action' });
      return;
    }

    try {
      const inv = await approveAndExecuteInvestigation(req.params.id, parsed.data.action);
      res.json(inv);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Approval failed' });
    }
  });

  // 7. POST /api/investigations/:id/export (Box Evidence Vault)
  app.post('/api/investigations/:id/export', requireSignIn, requireOwner, async (req, res) => {
    const inv = getInvestigation(req.params.id);
    if (!inv) {
      res.status(404).json({ error: `Investigation ${req.params.id} not found` });
      return;
    }

    try {
      const record = await exportInvestigationToBox(inv);
      inv.boxExport = record;
      inv.updatedAt = new Date().toISOString();
      saveInvestigation(inv);
      res.json({ export: record, investigation: inv });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  // Serve built frontend in production (Express 5 compatible SPA fallback)
  const distWebDir = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(distWebDir)) {
    app.use(express.static(distWebDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distWebDir, 'index.html'));
    });
  }

  return app;
}

// Only start listening if invoked directly (not imported by Vitest)
// (server.ts from source, server.mjs when bundled for the Coordinator Sprite)
const isDirectRun = /[\\/]coordinator[\\/](server\.(ts|mjs)|dev\.ts)$/.test(path.resolve(process.argv[1] ?? ''));

if (isDirectRun) {
  const PORT = Number(process.env.PORT || 4100);
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createCoordinatorApp();
  app.listen(PORT, HOST, () => {
    console.log(`[TOVU Coordinator] API listening on http://${HOST}:${PORT}`);
  });
}
