# TOVU — System Architecture

> **Tagline:** *Reproduce the bug. Not the risk.*  
> **Event:** Fly.io Hack-mas 2026 (December 26, 2026 – January 1, 2027)  
> **Fly.io Organization:** `jibril-raji-qasim` (`personal`)  
> **Stack:** TypeScript • Vite + React 19 + Tailwind v4 • Node.js ≥ 24 + Express 5 + `node:sqlite` • Fly.io Sprites

---

## 1. Architectural Philosophy: Split-Trust Execution

Most AI developer tools read an issue and *guess* whether a bug exists. TOVU instead **investigates, executes inside an air-gapped sandbox, evaluates deterministically, and cleans up**, without ever exposing the maintainer's laptop or cloud credentials to untrusted code.

TOVU enforces a strict **Control Plane vs. Execution Plane** boundary across two distinct Fly.io Sprites:

1. **Persistent Coordinator Sprite (`tovu-coordinator` — Control Plane):**
   - Runs the Express 5 Coordinator API (`coordinator/server.ts`), built-in `node:sqlite` store (`coordinator/db.ts`), SSE event bus (`coordinator/orchestrator.ts`), pre-execution Security Inspector (`coordinator/security.ts`), AI Issue Analyzer & Test Generator (`coordinator/analyzer.ts`), and Deterministic Verdict Engine (`coordinator/verdict.ts`).
   - Downloads real npm tarballs (`connectors/npm.ts`) on the Coordinator and sends them base64-encoded to the Runner so the Runner stays **100% air-gapped**.
   - Calls external services (GitHub, AI model, Box, Pinecone) exclusively via **Fly.io Sprites Connectors** (org-level credentials — zero raw secrets on disk).
   - **Never executes untrusted repository code or generated tests locally.**

2. **Isolated Runner Sprite (`tovu-runner-base` — Execution Plane):**
   - Runs `runner/server.ts` + `runner/sandbox.ts` + `runner/net-guard.cjs` inside a hardware-isolated Linux Fly.io Sprite (verified Node `v26.10.0`), deployed by `infra/deploy-runner.sh`.
   - Unpacks npm tarballs with a pure-Node USTAR `.tar.gz` extractor (zero external `tar` dependency), executes tests in a stripped-env child process with `net-guard.cjs` blocking outbound network & privileged APIs, and enforces strict timeout and output byte caps.
   - Holds **zero third-party API keys** and **zero Fly.io Sprites Connector Access Policies**, locked behind host-enforced egress network policies.
   - On the Sprite, each run also gets its own network, PID and mount namespaces as `nobody` with no capabilities (`RUNNER_ISOLATION=namespace`). `net-guard.cjs` is in-process and is not a security boundary by itself.
   - Restores its own clean checkpoint after every job (typically 3–8s), with `cleanupStatus` (`CONFIRMED` | `FAILED`) tracked independently from the bug verdict.

---

## 2. High-Level Topology

```mermaid
flowchart TD
    UI["TOVU Dual-Mode Frontend (web/)\n1998 Holiday Desktop OS  ↔  Modern Curve Workspace\n(Vite + React 19 + Tailwind v4 + SSE)"]

    UI -->|"HTTPS REST API\n(/api/investigations/*)"| COORD
    COORD -->|"Server-Sent Events (SSE)\n(/api/investigations/:id/events)"| UI

    subgraph COORD_BOX["Persistent Coordinator Sprite (tovu-coordinator)"]
        COORD["coordinator/server.ts (Express 5 + Zod)"]
        GH["connectors/github.ts + connectors/npm.ts"]
        SEC["coordinator/security.ts (PI/SH/NET/OBF/FS rules)"]
        AI["coordinator/analyzer.ts (Test Gen & Reply Draft)"]
        VERDICT["coordinator/verdict.ts (Deterministic 3x Rule)"]
        DB[("coordinator/db.ts\n(Native node:sqlite WAL)")]

        COORD --> GH
        COORD --> SEC
        COORD --> AI
        COORD --> VERDICT
        COORD <--> DB
    end

    subgraph CONN_BOX["Fly.io Sprites Connector Gateway (Org-Level Secrets)"]
        GW_AI["AI Model Connector"]
        GW_GH["GitHub Connector"]
        GW_PC["Pinecone Connector (connectors/pinecone.ts)"]
        GW_BOX["Box Connector (connectors/box.ts)"]
    end

    subgraph RUNNER_BOX["Isolated Runner Sprite (tovu-runner-base • Zero Keys • Egress Locked)"]
        PREP["Pure-Node Tarball Extract + Clean Checkpoint v1"]
        RUN_REP["3x Clean Runs: Reported Version (net-guard.cjs)"]
        RUN_LAT["3x Clean Runs: Latest Version (net-guard.cjs)"]
        CLEAN["Workspace Wipe + Checkpoint v1 Restore\n+ Confirm Cleanup"]

        PREP --> RUN_REP --> RUN_LAT --> CLEAN
    end

    COORD -->|"Sprites Connector Gateway\n(http://sprite.internal/v1/gateway/...)"| CONN_BOX
    COORD -->|"Approved Job + Base64 Tarballs\n(RUNNER_URL/run)"| PREP
    CLEAN -->|"Bounded Plain-Text Evidence\n(stdout, stderr, exitCode, netBlocked)"| VERDICT
```

---

## 3. Investigation Pipeline & State Machine

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> ANALYSING: Fetch GitHub issue & check completeness
    ANALYSING --> INSUFFICIENT_INFORMATION: Missing repro steps / code / package
    ANALYSING --> UNSUPPORTED_PROJECT: Non-JS or out-of-scope project
    ANALYSING --> INSPECTING: Issue parsed & minimal test generated

    INSPECTING --> NEEDS_REVIEW: Security rule triggered (PI/SH/NET/OBF/FS)
    NEEDS_REVIEW --> PREPARING: Human clicks Approve (POST /approve)
    NEEDS_REVIEW --> COMPLETED: Human clicks Quarantine (Runner never invoked)
    INSPECTING --> PREPARING: NO_FLAGS

    PREPARING --> EXECUTING: Tarballs prepared & dispatched to Runner Sprite
    PREPARING --> EXECUTION_FAILED: Package fetch or Runner setup failed

    EXECUTING --> EVALUATING: 3x reported + 3x latest runs returned
    EXECUTING --> EXECUTION_FAILED: Timeout / OOM / fatal runner failure

    EVALUATING --> COMPLETED: Deterministic verdict stored & cleanup CONFIRMED
    EVALUATING --> CLEANUP_FAILED: Verdict stored, cleanup unconfirmed
```

---

## 4. Fly.io Sprites Isolation & Runtime Controls

| Layer | Control Mechanism | Implementation Detail |
| :--- | :--- | :--- |
| **Compute Isolation** | Hardware-isolated Linux microVMs | `tovu-coordinator` and `tovu-runner-base` live as separate Sprites in `jibril-raji-qasim`. |
| **Credential Isolation** | Sprites Connector Gateway | Org-level credentials injected by the Fly.io gateway (`GITHUB_CONNECTOR_URL`, `AI_CONNECTOR_URL`, `BOX_CONNECTOR_URL`, `PINECONE_CONNECTOR_URL`). **`tovu-runner-base` has zero connectors**; `infra/deploy-coordinator.sh` refuses to deploy if it can use one. The GitHub credential can read its owner's private repositories, so `connectors/github.ts` only loads issues from public ones. |
| **Network Isolation** | Dual Air-Gap (Host Egress Policy + `runner/net-guard.cjs`) | Because the Coordinator fetches npm tarballs ahead of time, `tovu-runner-base` can block all outbound internet domains & private IPs at the host level while `net-guard.cjs` also records blocked socket/fetch attempts in-process. |
| **Runner Access** | Service grant `coordinator-to-runner` | Only `tovu-coordinator` may call the Runner's `http` service, and it must also send `RUNNER_SHARED_SECRET`. |
| **State Hygiene** | Checkpoint restore after every job (typically 3–8s) | The Runner restores `RUNNER_CHECKPOINT_ID` through its Sprite control socket, so no Fly token is stored anywhere. The Coordinator reports `CONFIRMED` only when a new Runner process answers from that checkpoint with the job's on-disk marker gone. Jobs run one at a time, because a restore restarts the Sprite. A checkpoint includes the service definition, so the Runner is registered before it is snapshotted. |
| **Resource Limits** | Hard execution budgets | Per-run timeout (`RUNNER_TIMEOUT_MS`), stripped env (`envKeysCount = 0`), and bounded `stdout`/`stderr` byte cap (`RUNNER_MAX_OUTPUT_BYTES`). |
| **Surviving Restarts** | systemd unit on each Sprite's disk (`infra/boot-service.sh`) | A Sprite that goes cold keeps only its files, so the server starts from disk on every boot. |
| **Web Hosting** | Coordinator Sprite; Fly Machine (`tovu-coordinator-api`) for the interface preview | Built Vite SPA (`dist/web`) served directly alongside `/api/*` by Express 5 on port `8080`, auto-deployed via `.github/workflows/fly-deploy.yml`. |

---

## 5. Dual-Mode Frontend Architecture (Theme A)

TOVU ships a unified React 19 + Tailwind v4 frontend (`web/`) supporting two seamlessly switchable experiences powered by the exact same Coordinator API & SSE streams:

1. **1998 Holiday Desktop OS *(Primary Hack-mas Showcase — targeting the Ugliest Sweater Award)*:**
   - Retro 1998 beveled desktop shell, holiday wallpaper, desktop icons, draggable windows, classic taskbar with live clock, and an animated **ugly-sweater mascot** reacting to live investigation states.
   - Modular window apps under `web/components/holiday/`: `InvestigationWindow`, `LiveTerminalWindow`, `EvidenceWindow`, `SecurityWindow`, and `VaultWindow`.
2. **Modern Curve Workspace *(Included & Live)*:**
   - High-contrast dark/light SaaS dashboard (`LandingPage.tsx` + `CurveWorkspace.tsx`) with instant toggle to the 1998 Holiday Desktop OS.

---

## 6. Security Threat Model & Honest Limitations

- **Prompt Injection & Malicious Snippets:** `coordinator/security.ts` scans issue bodies, comments, and generated tests across 6 rule categories (`PI-001`, `PI-002`, `SH-001`, `NET-001`, `OBF-001`, `FS-001`). Any hit halts execution in `NEEDS_REVIEW` until a human explicitly approves or quarantines.
- **No Raw HTML Rendering:** All untrusted `stdout`, `stderr`, issue excerpts, and stack traces render strictly as escaped plain text.
- **No Autonomous GitHub Writes:** TOVU drafts polite replies for maintainers to review and copy — it never closes, edits, or comments on GitHub issues automatically.
- **Scope Boundary:** Live security exploits, private vulnerability disclosures, and arbitrary malware execution are explicitly out of MVP scope.
