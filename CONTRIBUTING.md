# Contributing to TOVU

Welcome to the **TOVU** engineering team for **Fly.io Hack-mas 2026** (December 26, 2026 – January 1, 2027).  
This guide defines our **Git branching workflow**, **code & security standards**, **explicit 4-person role split**, and **exact task dependencies** so every builder knows what they own, what they can ship immediately in parallel, and when they need to wait on a teammate.

---

## 1. Team Roster & Branch Ownership

Each team member works on a dedicated branch off `main` and opens focused Pull Requests into `main`.

| Member | GitHub | Branch | Role & Ownership |
| :--- | :--- | :--- | :--- |
| **AbuJulaybeeb (`ajdev`)** | [@AbuJulaybeeb](https://github.com/AbuJulaybeeb) | `ajdev` | **Project Lead, Fly.io Sprites Infrastructure & Backend Lead** — Fly.io org (`jibril-raji-qasim`), Coordinator & Runner Sprites, Checkpoints/Restores, Egress Policies, Connector Gateway, Backend Architecture, API Server & Job Orchestrator |
| **Ibrahim Bamidele S. (`bami`)** | [@bamiebot-maker](https://github.com/bamiebot-maker) | `bami` | **Backend, AI Intelligence & Connectors Engineer** — GitHub Issue Reader, Prompt-Injection / Suspicious-Content Inspector, AI Test Generator, Deterministic Verdict Engine, SQLite Store, SSE Event Bus, Box & Pinecone Connectors |
| **Jemimah Ekong (`jem`)** | [@JemimahEkong](https://github.com/JemimahEkong) | `jem` | **Frontend Engineer (Desktop OS Shell, Core Investigation Flow & Demo Video)** — Next.js App Setup, 1998 Holiday Desktop OS (Window Manager, Taskbar, Clock, Icons, Wallpaper, Animated Ugly-Sweater Mascot), Investigation Centre, Live SSE Terminal, 90-Second Demo Video & Social Cut |
| **Abdulkabir Yahaya (`kb`)** | [@AIRA-STACK](https://github.com/AIRA-STACK) | `kb` | **Frontend Engineer (Evidence, Security, Vault & QA Validation)** — Evidence Viewer, Version Comparison UI, Security Centre & Human Approval Flow, Evidence Vault (History, Export, Box Trigger, Copyable Reply), E2E QA Fixtures & Real-World Issue Validation |

> **Golden Rule:** Read [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) and [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) before writing code. All frontend and backend integrations must strictly follow the locked contract.

---

## 2. Dependency Legend (Read Before Starting Any Task!)

Every task below is explicitly tagged with one of three dependency states so nobody gets silently blocked or merges broken code:

- `🟢 INDEPENDENT` — **Zero blockers.** Start immediately; nothing in this task depends on another teammate's code.
- `🟡 MOCK-UNBLOCKED` — **Soft dependency.** Build and verify 100% of your feature right now against the locked interfaces in [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) (using mock JSON/SSE fixtures or stub interfaces). Only wire up to live endpoints/modules at the scheduled integration gate.
- `🔴 BLOCKED BY <OWNER>` — **Hard dependency.** Do **not** merge or execute this task until the named teammate merges or provisions the exact listed prerequisite.

---

## 3. Detailed Task Breakdown & Dependency Matrix

### Track A — `ajdev` (`@AbuJulaybeeb`) · Branch: `ajdev`
**Scope:** System Architecture, Fly.io Sprites Infrastructure (`jibril-raji-qasim`), Runner Isolation & Backend Leadership

| ID | Task | Target | Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AJ-1** | **Fly.io Org & Sprites Provisioning:** Authenticate `flyctl`, verify `jibril-raji-qasim` org limits/billing, create Coordinator Sprite (`tovu-coordinator`) and clean Runner Sprite (`tovu-runner-base`) with verified baseline checkpoint. | Day 1 | `🟢 INDEPENDENT` | **Blocks:** `AJ-2`, `AJ-4`, `BA-6`, `AJ-6` | `fly sprites list -o jibril-raji-qasim` shows both Sprites; checkpoint create & restore roundtrip succeeds and is documented. |
| **AJ-2** | **Runner Isolation & Egress Verification:** Configure Runner Sprite host-enforced egress network policy and verify **zero** Connector Access Policies on the Runner (run negative credential & outbound IP tests). | Day 1–2 | `🔴 BLOCKED BY AJ-1` | **Waits for:** `AJ-1` (Sprites created)<br>**Blocks:** `AJ-4` (real untrusted execution) | Verified proof that Runner cannot reach arbitrary external domains, private IPs, or any org Connector. |
| **AJ-3** | **Backend Foundation & API Server Skeleton:** Initialize `backend/` (Node.js ≥ 24), HTTP/REST router for all 7 routes in `docs/API_CONTRACT.md`, CORS, error middleware, request validation, and health endpoint (`GET /health`). | Day 1 | `🟢 INDEPENDENT` | **Unblocks:** `BA-1`..`BA-5` (shared module mounts), `JE-5` & `KB-5` (Day 4 live API hookup) | Server boots cleanly on `0.0.0.0:4000`, responds to all 7 contracted routes with structured responses, passes lint/unit smoke test. |
| **AJ-4** | **Fly.io Runner Orchestrator (`@fly/sprites`):** Build Runner Lifecycle Manager using `@fly/sprites` (`sprite.exec()`, NOT Sprites 2 `409`-prone file endpoints) to restore clean checkpoint, inject approved JS test, run **3x reportedVersion + 3x latestVersion** with timeout/memory/output caps, capture structured run evidence, and verify cleanup (`cleanupStatus`). | Day 2–3 | `🔴 BLOCKED BY AJ-1, AJ-2` | **Waits for:** `AJ-1`, `AJ-2`<br>**Integrates with:** `BA-3` (generated test), `BA-4` (verdict engine) | Executes a known JS bug fixture inside an isolated Runner Sprite, returns 6 bounded run objects, confirms clean checkpoint restore. |
| **AJ-5** | **Job Queue, State Machine Coordinator & Deduplication:** Wire the full state pipeline (`QUEUED → ANALYSING → INSPECTING → PREPARING → EXECUTING → EVALUATING → COMPLETED` + `NEEDS_REVIEW` pause/resume via `POST /approve`), preventing duplicate active jobs per `(repo, issueNumber)`. | Day 3 | `🔴 BLOCKED BY AJ-3, BA-1, BA-2, BA-3, BA-4` | **Waits for:** `BA-1..BA-4` modules merged into `main`<br>**Blocks:** `JE-5`, `KB-5` (full live E2E) | Full backend pipeline runs end-to-end from `POST /api/investigations` through verified cleanup and persisted verdict. |
| **AJ-6** | **Coordinator Deployment & Connector Gateway Config:** Configure Fly.io Sprites Connectors (AI model, GitHub, Box/Pinecone) in `jibril-raji-qasim` dashboard, deploy Coordinator service (`sprite-env services create` or `fly deploy`), expose HTTPS URL for frontend & demo. | Day 4 | `🔴 BLOCKED BY AJ-5, BA-6` | **Waits for:** `AJ-5` & `BA-6`<br>**Blocks:** `KB-6` (live production E2E demo run) | Live HTTPS backend URL reachable from frontend with SSE streaming and working Connectors. |

---

### Track B — `bami` (`@bamiebot-maker`) · Branch: `bami`
**Scope:** Backend Core Modules, SQLite Persistence, SSE Broker, AI Intelligence, Verdict Engine & Connectors

| ID | Task | Target | Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BA-1** | **SQLite Persistence & SSE Event Broker:** Implement SQLite schema (`investigations`, `investigation_runs`, `investigation_events` from `docs/ARCHITECTURE.md`), repository helper methods (`create`, `getById`, `list`, `appendRun`, `appendEvent`, `updateStatus`), and SSE broadcaster supporting client reconnection replay. | Day 1–2 | `🟢 INDEPENDENT` | **Does NOT wait for `ajdev`!** Build cleanly as standalone module in `backend/src/db/` & `backend/src/events/`.<br>**Blocks:** `AJ-5` (full state wiring) | Unit tests pass with Node.js Test Runner (`node --test`) verifying persistence, ordered event replay, and state updates. |
| **BA-2** | **GitHub Issue Reader & Suspicious-Content Inspector:** Fetch GitHub issue metadata, body, comments, package version hints, and code snippets via GitHub API/Connector. Build pre-execution **Security Inspector** that treats all issue content as untrusted data and flags prompt-injection patterns, shell exfiltration attempts, `process.env` reads, and unsafe attachments (`no_flags` vs `flagged → NEEDS_REVIEW`). | Day 2 | `🟢 INDEPENDENT` | **Does NOT wait for `ajdev`!** Standalone module in `backend/src/github/` & `backend/src/security/`.<br>**Blocks:** `AJ-5` | Unit tests pass on both benign JS bug issues and malicious prompt-injection fixtures (returns structured `SecurityFlag[]`). |
| **BA-3** | **AI Orchestration — Structured Issue Parser, JS Test Generator & Reply Drafter:** Build pluggable AI client (targeting Fly.io Connector Gateway or configurable provider endpoint) with strict JSON extraction for reproduction steps, minimal `node:assert/strict` test generation, test-vs-issue self-check, and polite maintainer response drafting. | Day 2–3 | `🟡 MOCK-UNBLOCKED` | **Soft dependency:** Can develop & test immediately with local API key/mock; switches to Sprites Connector Gateway URL once `AJ-6` provisions the connector.<br>**Blocks:** `AJ-5` | Generates valid, runnable ES module JS reproduction tests from 3 sample issues and flags incomplete issues (`INSUFFICIENT_INFORMATION`). |
| **BA-4** | **Deterministic Verdict Engine & Report Formatter:** Implement pure rule-based `getVerdict(runs)` for `reportedVersion` and `latestVersion` (strictly 3 valid clean runs per version → `REPRODUCED` / `NOT_REPRODUCED` / `UNCLEAR`), cross-version comparison summary, and Markdown/JSON report generator for `POST /export`. | Day 2–3 | `🟢 INDEPENDENT` | **Zero blockers!** Pure logic module in `backend/src/verdict/` & `backend/src/export/`.<br>**Blocks:** `AJ-5` | 100% unit test coverage (`node --test`) across all edge cases: 3/3 reproduced, 3/3 not reproduced, 2/3 flaky (`UNCLEAR`), invalid setup (`UNCLEAR`), fixed-in-latest comparison. |
| **BA-5** | **Curated JS Bug Test Fixtures (10 Controlled + Real Cases):** Create deterministic benign fixtures (`REPRODUCED`, `NOT_REPRODUCED`, `UNCLEAR`, `NEEDS_REVIEW` prompt-injection fixture) plus shortlist of approved previously-resolved public JS GitHub issues for Day 5 validation. | Day 3 | `🟢 INDEPENDENT` | **Unblocks:** `AJ-4` (runner verification), `KB-6` (Day 5 E2E validation) | Fixtures committed under `fixtures/` with expected outcomes documented. |
| **BA-6** | **Sprites Connectors Integration (Box Evidence Vault & Pinecone Duplicate Memory):** Implement Box export client (`Tovu/Investigations/<id>-report.md`) and Pinecone semantic similarity search (returning `potentialDuplicates[]` suggestions only) via Sprites Connector Gateway. Prioritize getting **at least one** connector 100% rock-solid first (Hack-mas requirement). | Day 4 | `🔴 BLOCKED BY AJ-1` (for live gateway testing; `🟡 MOCK-UNBLOCKED` for client code) | **Waits for:** `ajdev` org connector setup in Fly.io dashboard for live test.<br>**Blocks:** `AJ-6` (production connector demo) | At least one connector (Box or Pinecone — ideally both) executes cleanly through the Sprites Connector Gateway with zero secrets in the Sprite. |

---

### Track C — `jem` (`@JemimahEkong`) · Branch: `jem`
**Scope:** Frontend Engineer — 1998 Holiday Desktop OS Shell, Investigation Centre, Live SSE Terminal & Demo Video

| ID | Task | Target | Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **JE-1** | **Frontend App Scaffold & Shared Design System (`frontend/`):** Initialize Next.js + React + JavaScript + Tailwind CSS project, retro 1998 Windows beveled CSS tokens (evergreen `#14532D`, holiday crimson `#B91C1C`, warm gold `#EAB308`, classic silver `#C0C0C0`, crisp pixel borders), shared `lib/api.js` client, and `lib/mocks.js` implementing `docs/API_CONTRACT.md` (`NEXT_PUBLIC_USE_MOCKS=true`). | Day 1 | `🟢 INDEPENDENT` | **Zero blockers!**<br>**Blocks:** `KB-1`, `KB-2`, `KB-3` (shared window container & API client — land `JE-1` on **Day 1** so `kb` merges cleanly into the same `frontend/` app!) | `npm run dev` boots cleanly; `kb` can import `<RetroWindow>` shell and mock API hooks without conflicts. |
| **JE-2** | **1998 Holiday Desktop OS Shell & Ugliest Sweater Mascot:** Build the iconic retro desktop environment: nostalgic Christmas wallpaper, draggable/focusable window frame system, desktop icons (Investigation Centre, Live Terminal, Evidence Viewer, Security Centre, Evidence Vault), classic Start taskbar + live system clock, and **animated ugly-sweater mascot** that reacts to states (idle, scanning, alert, reproduced, clean!). | Day 1–2 | `🟢 INDEPENDENT` | **Nothing blocks this!** Direct contender for the **\$1,000 Ugliest Sweater Award**. | All 5 app icons open/focus/minimize cleanly; mascot animates per investigation state; desktop remains genuinely usable & legible. |
| **JE-3** | **Investigation Centre Window:** Build GitHub issue URL submission form with client-side URL validation, repository & issue metadata banner, live 7-step pipeline progress stepper (`QUEUED → COMPLETED` + warning badges for `NEEDS_REVIEW` / `INSUFFICIENT_INFORMATION`), and security status indicator. | Day 2–3 | `🟡 MOCK-UNBLOCKED` | **Soft dependency:** Uses `lib/mocks.js` matching `POST /api/investigations` & `GET /api/investigations/:id`. Does **not** wait for `ajdev`/`bami`! | Maintainer can submit a GitHub issue URL, see live state progression, and handle validation/duplicate errors gracefully. |
| **JE-4** | **Live Terminal Window (SSE Client):** Build real-time retro monospace terminal connected to `GET /api/investigations/:id/events` via `EventSource` with automatic reconnection, stream badges (`status`, `runner`, `stdout`, `stderr`, `cleanup`), package version tags, and **strict plain-text escaping** (zero `dangerouslySetInnerHTML`). | Day 3 | `🟡 MOCK-UNBLOCKED` | **Soft dependency:** Uses mock SSE stream generator first, flips to live backend on Day 4. | Streams real-time Sprite lifecycle events, test runs (`1/3..3/3`), and cleanup confirmation cleanly without UI jank or XSS risks. |
| **JE-5** | **Live Backend & SSE Cutover + Mascot Polish:** Flip `NEXT_PUBLIC_USE_MOCKS=false`, connect Investigation Centre & Live Terminal to `ajdev`/`bami`'s live Coordinator Sprite URL, test reconnect behavior, and refine animations/responsiveness. | Day 4–5 | `🔴 BLOCKED BY AJ-5, AJ-6` | **Waits for:** Live Coordinator API & SSE endpoint from `ajdev` + `bami`.<br>**Blocks:** `JE-6` (final live recording) | Full live submission → SSE terminal telemetry → completed investigation runs cleanly from the browser. |
| **JE-6** | **90-Second Demo Video Production & Hack-mas Social Cut:** Script, record, edit, and export the final 90-second demonstration video covering all 6 scenes (Problem → 1998 Holiday Desktop reveal → Real Bug Reproduction → Prompt-Injection Flag & Isolation/Cleanup → Verdict/Evidence/Box/Draft Reply → Closing Mascot) and prepare social launch clip for submission. | Day 5–6 | `🟡 MOCK-UNBLOCKED` (script/storyboard); `🔴 BLOCKED BY JE-5, KB-5, KB-6` (final live capture) | **Waits for:** `KB-6` verified real-issue runs & live UI cutover (`JE-5`, `KB-5`).<br>**Blocks:** Official Hack-mas submission (midnight PST Jan 1, 2027). | Crisp, audio-clear 90-second demo video showing real Sprite execution, security flagging, deterministic verdict, and ugly-sweater desktop ready for submission. |

---

### Track D — `kb` (`@AIRA-STACK`) · Branch: `kb`
**Scope:** Frontend Engineer — Evidence Viewer, Security Centre, Evidence Vault & Real-World E2E Validation

| ID | Task | Target | Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **KB-1** | **Evidence Viewer Window:** Build structured verdict banner (`REPRODUCED` / `NOT_REPRODUCED` / `UNCLEAR` with clear caveat that `NOT_REPRODUCED` ≠ fake), side-by-side **Version Comparison** (`reportedVersion` vs `latestVersion`, 3/3 run cards with exit code & duration), syntax-highlighted generated test viewer, plain-text execution logs, and **Potential Duplicates** suggestion panel (from Pinecone). | Day 2 | `🔴 BLOCKED BY JE-1` (only needs Day 1 `frontend/` scaffold & `<RetroWindow>` wrapper; `🟡 MOCK-UNBLOCKED` vs backend!) | **Waits for:** `JE-1` merged on Day 1.<br>**Does NOT wait for `ajdev`/`bami`** (uses `docs/API_CONTRACT.md` mocks). | Renders all 3 verdict types cleanly using mock fixtures; never injects raw HTML from logs. |
| **KB-2** | **Security Centre Window & Human Approval Flow:** Build suspicious-content alert feed displaying `securityFlags[]` (severity, location, excerpt, reason), **Approve / Reject** action controls wired to `POST /api/investigations/:id/approve` for `NEEDS_REVIEW` jobs, Runner Isolation status indicator (zero keys / egress locked), and Cleanup verification history (`confirmed` vs `failed`). | Day 2–3 | `🔴 BLOCKED BY JE-1` (`🟡 MOCK-UNBLOCKED` vs backend) | **Waits for:** `JE-1` merged on Day 1.<br>**Independent of `JE-2..JE-4`** (separate window component in `frontend/components/security/`). | Maintainer can inspect flagged prompt-injection fixtures, click Approve/Reject, and verify cleanup audit trail. |
| **KB-3** | **Evidence Vault Window & Suggested Maintainer Response:** Build investigation history table (`GET /api/investigations`), filter/search by status or verdict, **Suggested Maintainer Reply** editor with one-click Copy button (never auto-posted to GitHub), downloadable Markdown/JSON report export (`POST /export`), and **Export to Box** button + confirmation badge. | Day 3 | `🔴 BLOCKED BY JE-1` (`🟡 MOCK-UNBLOCKED` vs backend) | **Waits for:** `JE-1` merged on Day 1.<br>**Independent of `JE-2..JE-4`** (separate window component in `frontend/components/vault/`). | History list loads, clicking any past investigation opens its Evidence Viewer, download & Box export actions work cleanly. |
| **KB-4** | **Frontend Component & Contract Tests:** Add automated checks verifying mock/live contract compliance, plain-text XSS safety on adversarial log payloads, and mobile/desktop viewport responsiveness across all 5 retro windows. | Day 4 | `🔴 BLOCKED BY KB-1, KB-2, KB-3` | **Waits for:** Own UI windows complete. | All 5 windows render cleanly without overlap breakage or console errors. |
| **KB-5** | **Live Cutover for Evidence, Security & Vault Windows:** Wire Evidence Viewer, Security Centre (`POST /approve`), and Evidence Vault (`GET /investigations`, `POST /export` + Box) to live Coordinator API alongside `jem`. | Day 4 | `🔴 BLOCKED BY AJ-5, AJ-6, BA-6` | **Waits for:** Live Coordinator API & Box/Pinecone endpoints from `ajdev` + `bami`. | Real end-to-end approval, verdict display, duplicate display, and Box export work against live Coordinator Sprite. |
| **KB-6** | **Day 5 Real-World Validation & QA Metrics:** Run the 10-issue validation suite (`BA-5` fixtures + approved resolved GitHub issues), log honest metrics (agreement rate, duration, cleanup rate, failures/limitations), verify all 6 demo scenes end-to-end, and hand off clean test cases & metrics to `jem` for `JE-6` video capture. | Day 5–6 | `🔴 BLOCKED BY AJ-6, JE-5, KB-5, BA-5` | **Waits for:** Full live stack integrated.<br>**Blocks:** `JE-6` (verified live capture for final demo video) & Hack-mas submission. | Documented validation table with honest results + verified live bug/security test cases handed to `jem` for video recording. |

---

## 4. Parallel Execution & Handoff Timeline (Who Waits for Whom?)

```mermaid
flowchart LR
    subgraph D1["Day 1 (Dec 26) — ALL 4 START IN PARALLEL"]
        AJ1["ajdev: Fly Sprites & API Skeleton\n(AJ-1, AJ-3) 🟢"]
        BA1["bami: SQLite + SSE + GH Reader\n(BA-1, BA-2) 🟢"]
        JE1["jem: Next.js Scaffold & Window Shell\n(JE-1, JE-2) 🟢"]
        KB0["kb: Review API Contract & Mock Fixtures\n(Prep for KB-1) 🟢"]
    end

    subgraph D2["Day 2–3 (Dec 27–28) — PARALLEL TRACKS"]
        AJ4["ajdev: Runner Isolation & Exec\n(AJ-2, AJ-4) 🔴 AJ-1"]
        BA3["bami: AI Gen + Verdict + Fixtures\n(BA-3, BA-4, BA-5) 🟢/🟡"]
        JE3["jem: Investigation Centre + Terminal\n(JE-3, JE-4) 🟡 Mock"]
        KB1["kb: Evidence + Security + Vault\n(KB-1, KB-2, KB-3) 🔴 JE-1 / 🟡 Mock"]
    end

    subgraph D4["Day 4 (Dec 29) — INTEGRATION GATE"]
        AJ5["ajdev + bami: Full Pipeline + Connectors + Deploy\n(AJ-5, BA-6, AJ-6)"]
        FE_LIVE["jem + kb: Flip Mocks -> Live Coordinator API\n(JE-5, KB-5)"]
    end

    subgraph D5["Day 5–6 (Dec 30 – Jan 1) — VALIDATION, VIDEO & SHIP"]
        QA["kb + All: 10-Issue E2E Validation & Bug Freeze\n(KB-6)"]
        VID["jem: 90s Demo Video & Hack-mas Submit\n(JE-6)"]
        QA --> VID
    end

    AJ1 --> AJ4
    JE1 --> KB1
    AJ4 --> AJ5
    BA1 --> AJ5
    BA3 --> AJ5
    AJ5 --> FE_LIVE
    JE3 --> FE_LIVE
    KB1 --> FE_LIVE
    FE_LIVE --> QA
```

### Critical Sync Points (Do Not Miss!)
1. **Sync Gate 1 (End of Day 1 — `jem` → `kb`):** `jem` merges `JE-1` (`frontend/` Next.js scaffold + `<RetroWindow>` + `lib/mocks.js`) into `main`. **`kb` pulls `main` into `kb`** and builds Evidence Viewer, Security Centre, and Evidence Vault in separate folders (`components/evidence/`, `components/security/`, `components/vault/`) with zero merge conflicts!
2. **Sync Gate 2 (Mid Day 3 — `bami` → `ajdev`):** `bami` merges `BA-1..BA-4` (SQLite, Security Inspector, AI Test Generator, Verdict Engine) into `main`. **`ajdev` pulls `main`** to wire the end-to-end Orchestrator (`AJ-5`).
3. **Sync Gate 3 (Mid Day 4 — `ajdev`/`bami` → `jem`/`kb`):** `ajdev` publishes the live Coordinator Sprite HTTPS URL (`AJ-6`). **`jem` and `kb` flip `NEXT_PUBLIC_USE_MOCKS=false`** to cut over to live Sprites execution and SSE streams.
4. **Sync Gate 4 (End of Day 5 — Feature Freeze):** All 4 members freeze new features, resolve critical bugs only, and finalize the 90-second demo & Hack-mas submission before **midnight PST, January 1, 2027**.

---

## 5. Git Workflow & Branch Discipline

1. **Always pull the latest `main` before starting new work:**
   ```bash
   git checkout main
   git pull origin main
   git checkout <your-branch>   # ajdev | bami | jem | kb
   git merge main
   ```
2. **Never push directly to `main`** (except initial repo setup/docs by project lead). Always open a Pull Request from your branch (`ajdev`, `bami`, `jem`, or `kb`) into `main`.
3. **Keep PRs small, focused, and verified:**
   - One logical feature or fix per PR.
   - Use Conventional Commits:
     - `feat(runner): add clean checkpoint restore after execution`
     - `feat(verdict): implement deterministic 3-run version evaluator`
     - `feat(ui): build 1998 holiday desktop taskbar and mascot`
     - `fix(sse): replay missed events on client reconnect`
     - `docs(api): document Box export error codes`
4. **Review rules:**
   - Backend PRs (`ajdev` ↔ `bami`) cross-review each other before merging to `main`.
   - Frontend PRs (`jem` ↔ `kb`) cross-review each other before merging to `main`.
   - Any PR touching `docs/API_CONTRACT.md` requires a quick thumbs-up from both Backend and Frontend leads.

---

## 6. Non-Negotiable Security & Quality Rules

- **NEVER commit secrets:** No `.env`, `FLY_API_TOKEN`, `SPRITES_TOKEN`, GitHub tokens, OpenRouter/LLM keys, Box tokens, or Pinecone keys in Git. Use Fly.io Sprites Connectors for runtime credentials.
- **NEVER execute untrusted code on the Coordinator Sprite** or on your local machine outside approved benign fixtures.
- **NEVER render execution output as HTML:** Always render `stdout`, `stderr`, issue bodies, and stack traces as plain text.
- **NEVER allow the AI to override deterministic verdicts** or automatically comment on / close GitHub issues.
- **Never fake test results:** Every PR must state the exact commands executed and honest outcomes.

