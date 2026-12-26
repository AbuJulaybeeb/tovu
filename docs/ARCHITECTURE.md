# TOVU — System Architecture

> **Tagline:** *Reproduce the bug. Not the risk.*  
> **Event:** Fly.io Hack-mas 2026 (December 26, 2026 – January 1, 2027)  
> **Organization:** `jibril-raji-qasim` on Fly.io  
> **Initial Supported Ecosystem:** JavaScript / Node.js libraries (`node --test`)

---

## 1. Architectural Philosophy

Most AI developer tools read an issue and *guess* whether a bug exists. TOVU instead **investigates, executes, verifies, and produces deterministic execution evidence** without ever exposing the maintainer's laptop, credentials, or production environment to untrusted code.

TOVU enforces a strict **Control Plane vs. Execution Plane** separation across two distinct Fly.io Sprites:

1. **Persistent Coordinator Sprite (Control Plane / Intelligence Engine):**
   - Runs the Node.js API server, SSE event broker, SQLite state store, GitHub Issue Reader, Suspicious-Content Inspector, AI Test Generator, Job Orchestrator, and Deterministic Verdict Engine.
   - Communicates with external services (AI model provider, GitHub API, Pinecone, Box) exclusively via **Fly.io Sprites Connectors** (zero raw credentials stored on disk inside the Sprite).
   - **Never executes untrusted repository code or generated tests locally.**

2. **Isolated Runner Sprite (Execution Plane / Secure Execution Engine):**
   - Hardware-isolated Linux microVM forked from or restored to a verified clean checkpoint.
   - Receives only the approved reproduction test script, target package specification, and bounded execution configuration.
   - Assigned **zero Sprites Connector access policies** and locked behind **host-enforced egress network policies**.
   - Destroyed or restored to its verified clean checkpoint (`~300ms` snapshot rollback) immediately after every investigation.

---

## 2. High-Level Topology

```mermaid
flowchart TD
    UI["TOVU 1998 Holiday Desktop OS\n(Next.js + React + Tailwind)\nInvestigation Centre | Live Terminal | Evidence Viewer | Security Centre | Vault"]

    UI -->|"HTTPS REST API\n(/api/investigations/*)"| COORD
    COORD -->|"Server-Sent Events (SSE)\n(/api/investigations/:id/events)"| UI

    subgraph COORD_BOX["Persistent Coordinator Sprite (Control Plane)"]
        COORD["Node.js API & Orchestrator"]
        GH["GitHub Issue Reader"]
        SEC["Suspicious-Content & Prompt-Injection Inspector"]
        AI["AI Test Generator & Reply Drafter"]
        VERDICT["Deterministic Verdict Engine"]
        DB[("SQLite Database\n(Investigations, Runs, Events, Security Flags)")]

        COORD --> GH
        COORD --> SEC
        COORD --> AI
        COORD --> VERDICT
        COORD <--> DB
    end

    subgraph CONN_BOX["Fly.io Sprites Connector Gateway (Org-Level Credentials)"]
        GW_AI["AI Model Connector\n(Pluggable: OpenRouter / LLM)"]
        GW_GH["GitHub Connector"]
        GW_PC["Pinecone Connector\n(Semantic Duplicate Memory)"]
        GW_BOX["Box Connector\n(Evidence Vault Export)"]
    end

    subgraph RUNNER_BOX["Isolated Runner Sprite (Zero Keys / Egress Locked)"]
        PREP["Clean Checkpoint Restore / Fork"]
        RUN_REP["3x Clean Runs: Reported Version\n(Node.js Test Runner)"]
        RUN_LAT["3x Clean Runs: Latest Version\n(Node.js Test Runner)"]
        CLEAN["Destroy or Restore Clean Checkpoint\n+ Confirm Cleanup"]

        PREP --> RUN_REP --> RUN_LAT --> CLEAN
    end

    COORD -->|"Connector Gateway\n(http://sprite.internal/v1/gateway/...)"| CONN_BOX
    COORD -->|"Approved Job Only\n(@fly/sprites exec)"| PREP
    CLEAN -->|"Bounded Plain-Text Evidence\n(stdout, stderr, exitCode, duration)"| VERDICT
```

---

## 3. Investigation Pipeline & State Machine

Every investigation is assigned a unique ID (e.g., `TOVU-001`), persisted in SQLite, and progresses through a deterministic state machine streamed over SSE.

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> ANALYSING: Fetch GitHub issue & check completeness
    ANALYSING --> INSUFFICIENT_INFORMATION: Missing repro steps / code / version
    ANALYSING --> UNSUPPORTED_PROJECT: Non-JS or out-of-scope project
    ANALYSING --> INSPECTING: Issue parsed

    INSPECTING --> NEEDS_REVIEW: Prompt injection / suspicious commands / unsafe attachment
    NEEDS_REVIEW --> PREPARING: Maintainer approves via POST /approve
    INSPECTING --> PREPARING: No security flags

    PREPARING --> EXECUTING: Clean runner ready & test validated
    PREPARING --> EXECUTION_FAILED: Runner provision / setup failed

    EXECUTING --> EVALUATING: 3x reported + 3x latest runs collected
    EXECUTING --> EXECUTION_FAILED: Timeout / OOM / fatal runner crash

    EVALUATING --> COMPLETED: Deterministic verdict computed & cleanup confirmed
    EVALUATING --> CLEANUP_FAILED: Verdict stored, runner cleanup unconfirmed
```

### Key Reliability Guarantees
- **Idempotency / Deduplication:** Active investigations for the same `(repository, issueNumber)` prevent accidental duplicate runner jobs.
- **SSE Reconnection:** Reconnecting clients to `GET /api/investigations/:id/events` replay stored historical events from SQLite before tailing live transitions.
- **Independent Cleanup Tracking:** `cleanupStatus` (`pending | confirmed | failed`) is tracked independently from `verdict` so infrastructure cleanup issues are never hidden or conflated with bug results.

---

## 4. Fly.io Sprites Isolation & Runtime Design

All Sprites infrastructure facts below are verified against Fly.io Sprites documentation and the official `@fly/sprites` SDK (`superfly/sprites-js`):

| Layer | Control Mechanism | Implementation Detail |
| :--- | :--- | :--- |
| **Compute Isolation** | Hardware-isolated Linux microVMs | Coordinator and Runner live in separate Fly.io Sprites inside the `jibril-raji-qasim` org. |
| **Credential Isolation** | Sprites Connector Gateway | Third-party secrets (AI, GitHub, Pinecone, Box) are stored at the Fly.io org level and injected by the gateway (`http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path>` on Sprites 2, or `https://api.sprites.dev/v1/gateway/...` on Sprites 1). **Runner Sprites have zero connector policies.** |
| **Network Isolation** | Host-Enforced Egress Network Policies | DNS allowlist enforced outside the VM; raw IPs and private ranges blocked by default. Forked runners inherit parent egress rules. Package installation is tightly scoped; test execution runs without unrestricted egress. |
| **State Hygiene** | Checkpoints & Restores (~300ms) | A verified clean baseline checkpoint is created on the Runner Sprite (`fly sprites checkpoint create`). Before/after each run batch, the runner is restored (`fly sprites restore --yes <version>`) or destroyed and recreated. |
| **Resource Limits** | Hard execution budgets | Per-run timeout (e.g., 30s), bounded memory cap, and strict stdout/stderr byte truncation (e.g., 32 KB per run) to prevent log flooding or DoS. |
| **SDK Requirement** | `@fly/sprites` + Node.js ≥ 24.0.0 | Zero-dependency official SDK. **Sprites 2 caveat:** use shell execution via `sprite.exec()` for file read/write operations rather than direct file-metadata endpoints that can return HTTP `409`. |

---

## 5. Deterministic Verdict Engine

The AI model **never** decides the final verdict. The AI is limited to extracting issue structure, generating minimal tests, explaining verified results, and drafting polite maintainer replies.

Verdicts are calculated **independently per package version** (`reportedVersion` and `latestVersion`) across **3 clean execution attempts**:

```js
export function getVerdict(runs) {
  if (!Array.isArray(runs) || runs.length !== 3 || runs.some((run) => !run.valid)) {
    return "UNCLEAR";
  }

  if (runs.every((run) => run.matchesReportedFailure)) {
    return "REPRODUCED";
  }

  if (runs.every((run) => run.completedSteps && !run.matchesReportedFailure)) {
    return "NOT_REPRODUCED";
  }

  return "UNCLEAR";
}
```

### Cross-Version Interpretation
| Reported Version Verdict | Latest Version Verdict | Maintainer Summary |
| :--- | :--- | :--- |
| `REPRODUCED` | `REPRODUCED` | Confirmed active bug on both reported and latest versions. |
| `REPRODUCED` | `NOT_REPRODUCED` | Reproduced on reported version, **not** on latest — issue may already be resolved in newer releases. |
| `NOT_REPRODUCED` | `NOT_REPRODUCED` | Steps completed cleanly across all 3 runs without triggering the reported failure. *(Does **not** imply the report is fake or invalid.)* |
| Any `UNCLEAR` | Any | Missing information, flaky behavior, setup error, or unrelated failure; human inspection recommended. |

---

## 6. Security Threat Model & Mitigations

| Threat | Mitigation in TOVU |
| :--- | :--- |
| **Prompt injection hidden in GitHub issue / comments** | All issue fields are treated strictly as untrusted data wrapped in delimited data blocks. Pre-execution rule + classifier inspector scans for instruction overrides, shell injection, credential harvesting, and obfuscated payloads; flagged issues transition to `NEEDS_REVIEW` and never auto-run. |
| **Malicious reproduction snippet exfiltrating secrets** | Runner Sprite holds zero API keys, zero env secrets, and zero Connector Access Policies. Egress policy blocks arbitrary outbound hosts and private IP ranges. |
| **Persistent backdoor / state poisoning across investigations** | Every Runner Sprite is restored to a verified clean checkpoint or destroyed after execution, with explicit cleanup verification logged in `cleanupStatus`. |
| **XSS / UI injection via malicious test stdout** | All execution output (`stdout`, `stderr`, stack traces) is strictly stored and rendered as escaped **plain text** in the Live Terminal and Evidence Viewer. |
| **Unauthorized GitHub mutations** | TOVU **never** automatically closes, labels, modifies, or posts replies to GitHub issues. Maintainers copy/review the drafted reply themselves. |
| **Out-of-scope exploit payloads** | Live security exploits, private vulnerability disclosures, and arbitrary malware analysis are explicitly out of MVP scope. If isolation cannot be verified on Day 1, execution is restricted to approved benign fixtures. |

---

## 7. SQLite Data Model (Coordinator)

```sql
CREATE TABLE IF NOT EXISTS investigations (
  id TEXT PRIMARY KEY,                 -- e.g. TOVU-001
  issue_url TEXT NOT NULL,
  repository TEXT NOT NULL,            -- owner/repo
  issue_number INTEGER NOT NULL,
  issue_title TEXT,
  package_name TEXT,
  reported_version TEXT,
  latest_version TEXT,
  status TEXT NOT NULL,                -- State machine enum
  verdict TEXT,                        -- REPRODUCED | NOT_REPRODUCED | UNCLEAR
  reported_verdict TEXT,
  latest_verdict TEXT,
  security_status TEXT NOT NULL,       -- no_flags | flagged | approved
  security_flags_json TEXT DEFAULT '[]',
  generated_test TEXT,
  potential_duplicates_json TEXT DEFAULT '[]',
  suggested_reply TEXT DEFAULT '',
  cleanup_status TEXT DEFAULT 'pending', -- pending | confirmed | failed
  box_export_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investigation_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  investigation_id TEXT NOT NULL REFERENCES investigations(id),
  target_version TEXT NOT NULL,        -- reportedVersion or latestVersion
  attempt_number INTEGER NOT NULL,     -- 1, 2, or 3
  valid INTEGER NOT NULL,              -- 0 or 1
  completed_steps INTEGER NOT NULL,    -- 0 or 1
  matches_reported_failure INTEGER NOT NULL, -- 0 or 1
  exit_code INTEGER,
  duration_ms INTEGER,
  stdout TEXT,                         -- Bounded plain text
  stderr TEXT,                         -- Bounded plain text
  env_info_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investigation_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  investigation_id TEXT NOT NULL REFERENCES investigations(id),
  event_type TEXT NOT NULL,            -- status | terminal | security | runner | verdict | cleanup | error
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

---

## 8. Connectors Integration Architecture

1. **AI Model Connector (Priority 1 — Pluggable):**
   - Routed through Sprites Connector Gateway (e.g., OpenRouter or custom provider connector) so the Coordinator never stores raw LLM API keys on disk.
   - Enforces strict JSON schema output for issue parsing and test generation.
2. **Pinecone Connector (Priority 2 — Investigation Memory):**
   - Embeds sanitized issue summaries and queries prior investigations to surface **potential duplicates** (presented strictly as suggestions, never auto-closed).
3. **Box Connector (Priority 2 — Evidence Vault):**
   - Exports completed investigation bundles (JSON + Markdown report) into a structured vault layout:
     ```text
     Tovu/
     ├── Inbox/
     ├── Investigations/
     ├── Evidence/
     ├── Quarantine/
     └── Verified/
     ```

---

## 9. Day 1 Technical Validation Checklist (Before External Submissions)

Per Section 19 of the TOVU proposal, `ajdev` and `bami` must verify and record:
- [ ] Fly.io organization `jibril-raji-qasim` billing/welcome credit & Sprite creation permissions.
- [ ] Coordinator Sprite + Runner Sprite provisioning, `sprite.exec()`, and checkpoint create/restore roundtrip.
- [ ] Runner egress network policy blocks unauthorized external domains and private IPs.
- [ ] Runner Sprite has zero access to Coordinator connectors (verified with negative test).
- [ ] Available Sprites Connectors (AI model, GitHub, Box, Pinecone) and exact gateway URLs.
- [ ] Cost/latency per 6-run investigation (3x reported + 3x latest).
