# TOVU — Locked API & Event Contract (v2 — Unified TypeScript Stack)

> **Purpose:** Single source of truth between Coordinator (`coordinator/server.ts`, `shared/types.ts`) and Frontend (`web/` — both Modern Curve Workspace and 1998 Holiday Desktop OS modes).  
> All TypeScript types are canonically defined in [`shared/types.ts`](../shared/types.ts).

**Local Dev Coordinator:** `http://127.0.0.1:4100` (proxied at `/api` via Vite on `:5173`)  
**Live Fly.io Deployment:** `https://tovu-coordinator-api.fly.dev`  
**Content-Type:** `application/json` (except SSE stream: `text/event-stream`)

---

## 1. Canonical Enums (`shared/types.ts`)

```ts
export type InvestigationStatus =
  | 'QUEUED'
  | 'ANALYSING'
  | 'INSPECTING'
  | 'NEEDS_REVIEW'
  | 'PREPARING'
  | 'EXECUTING'
  | 'EVALUATING'
  | 'COMPLETED'
  | 'INSUFFICIENT_INFORMATION'
  | 'UNSUPPORTED_PROJECT'
  | 'EXECUTION_FAILED'
  | 'CLEANUP_FAILED';

export type Verdict = 'REPRODUCED' | 'NOT_REPRODUCED' | 'UNCLEAR' | 'PENDING';

export type SecurityStatus =
  | 'NO_FLAGS'
  | 'FLAGGED'
  | 'APPROVED_BY_HUMAN'
  | 'QUARANTINED';

export type CleanupStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';
```

---

## 2. REST & SSE Endpoints

### 2.0 Sign-in, limits and ownership
Reading is public. The three `POST` routes need `Authorization: Bearer <Clerk session token>`; the web app sends it through `authedFetch` (`web/auth.tsx`).

| Status | Meaning |
|---|---|
| `401` | Not signed in, or the session is expired, forged or from another site |
| `403` | `approve` / `export` on an investigation someone else started |
| `429` | Usage limit reached: `USAGE_LIMIT_PER_USER` (10) or `USAGE_LIMIT_TOTAL` (100) per rolling 24 hours |
| `503` | A production deployment has no `CLERK_PUBLISHABLE_KEY`, so it is read-only |

- `GET /api/config` returns `{ clerkPublishableKey: string | null }`. The key is public, and the Coordinator verifies sessions with Clerk's public keys, so no Clerk secret is stored anywhere.
- Without a key, local development needs no account.

### 2.1 `GET /health` & `GET /api/health`
- `GET /health`: Lightweight liveness probe (`{ status: "ok", service: "tovu-coordinator", node, timestamp }`).
- `GET /api/health`: Returns live `SandboxTelemetry` consumed by the UI header, Security Centre, and Connectors panel:

```json
{
  "coordinatorOnline": true,
  "runnerOnline": true,
  "runnerNetworkBlocked": true,
  "runnerEnvKeysCount": 0,
  "lastCheckpointId": "v5",
  "lastCleanupAt": "2026-12-26T08:00:00.000Z",
  "totalRunsCompleted": 3,
  "connectors": {
    "github": "connector",
    "ai": "connector",
    "box": "connector",
    "pinecone": "connector"
  }
}
```

---

### 2.2 `POST /api/investigations` — Create & Start Investigation

**Request:**
```json
{
  "issueUrl": "https://github.com/npm/node-semver/issues/564",
  "packageName": "semver",
  "reportedVersion": "7.5.1",
  "customTestCode": ""
}
```
*(Only `issueUrl` is required; `packageName`, `reportedVersion`, and `customTestCode` are optional overrides.)*

**Response `201 Created`:** Full `Investigation` object (`shared/types.ts`).  
**Errors:** `400` invalid URL/payload; `409` active duplicate investigation already running for that URL.

---

### 2.3 `GET /api/investigations` — List Investigation History

**Response `200 OK`:**
```json
{
  "investigations": [
    {
      "id": "TOVU-001",
      "issueUrl": "https://github.com/npm/node-semver/issues/564",
      "repository": "npm/node-semver",
      "issueNumber": 564,
      "status": "COMPLETED",
      "verdict": "REPRODUCED",
      "securityStatus": "NO_FLAGS",
      "cleanupStatus": "CONFIRMED"
    }
  ]
}
```

---

### 2.4 `GET /api/investigations/:id` — Retrieve Investigation Details

**Response `200 OK`:** Full `Investigation` object (including `securityFlags`, `generatedTest`, `reportedRuns`, `latestRuns`, `potentialDuplicates`, `suggestedReply`, `cleanupCheckpointId`, `boxExport`).  
**Errors:** `404` if not found.

---

### 2.5 `GET /api/investigations/:id/events` — Stream Live Telemetry (SSE)

Streams real-time persisted history on connect (supporting seamless reconnection) followed by live transitions via `sseBus`:

- **`event: log`** — `InvestigationEvent`:
  ```json
  {
    "id": 12,
    "investigationId": "TOVU-001",
    "timestamp": "2026-12-26T08:05:12.000Z",
    "phase": "RUNNER",
    "level": "info",
    "message": "Reported v7.5.1: 3/3 reproduced, 0/3 passed."
  }
  ```
- **`event: state`** — Full updated `Investigation` snapshot.

> **Security Rule:** Every `message`, `stdout`, and `stderr` field MUST be rendered as escaped plain text (never `dangerouslySetInnerHTML`).

---

### 2.6 `GET /api/investigations/:id/evidence` — Retrieve Structured Evidence & Report

**Response `200 OK`:**
```json
{
  "id": "TOVU-001",
  "verdict": "REPRODUCED",
  "verdictReason": "...",
  "securityStatus": "NO_FLAGS",
  "securityFlags": [],
  "generatedTest": "...",
  "reportedRuns": { "version": "7.5.1", "label": "reported", "totalRuns": 3, "bugReproducedCount": 3, "attempts": [] },
  "latestRuns": { "version": "7.6.3", "label": "latest", "totalRuns": 3, "bugReproducedCount": 0, "attempts": [] },
  "cleanupStatus": "CONFIRMED",
  "cleanupCheckpointId": "v5",
  "suggestedReply": "...",
  "markdownReport": "# TOVU Investigation Report..."
}
```

---

### 2.7 `POST /api/investigations/:id/approve` — Human-in-the-Loop Security Gate

Approves or quarantines an investigation paused in `NEEDS_REVIEW`.

**Request:**
```json
{
  "action": "approve"
}
```
*(Allowed `action` values: `"approve"` | `"quarantine"`)*

**Response `200 OK`:** Updated `Investigation` object (`APPROVED_BY_HUMAN` → enters `PREPARING`/`EXECUTING`, or `QUARANTINED` → Runner is never invoked).

---

### 2.8 `POST /api/investigations/:id/export` — Export to Box Evidence Vault

Exports the Markdown investigation report to Box (`Tovu/Investigations/` or `Tovu/Quarantine/`) via the Box Connector.

**Response `200 OK`:**
```json
{
  "export": {
    "exportedAt": "2026-12-26T08:08:00.000Z",
    "folder": "Tovu/Investigations",
    "fileName": "TOVU-001-report.md",
    "fileId": "123456789",
    "webUrl": "https://app.box.com/file/123456789",
    "mode": "box-api"
  },
  "investigation": { "id": "TOVU-001" }
}
```

---

> `cleanupCheckpointId` and `lastCheckpointId` are real Sprite checkpoint IDs, or `null` when the Runner has no checkpoint configured (local dev, embedded mode) and only wipes its workspaces.

---

## 3. Contract Discipline

1. Canonical types live in [`shared/types.ts`](../shared/types.ts) — both `coordinator/` and `web/` import directly from it and are type-checked together via `npm run lint` (`tsc --noEmit`).
2. Never introduce breaking renames to existing endpoints or fields without updating both `shared/types.ts` and this document in the same PR.
