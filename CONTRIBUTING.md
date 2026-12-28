# Contributing to TOVU

Welcome to the **TOVU** engineering team for **Fly.io Hack-mas 2026** (December 26, 2026 – January 1, 2027).  
This guide defines our **unified TypeScript codebase**, **Git branching workflow**, **4-person role split (Option A + Theme A)**, and **exact task dependencies** so every builder knows what is already merged, what they can ship immediately in parallel, and when they need to wait on a teammate.

---

## 1. Team Roster & Branch Ownership

Each team member works on a dedicated branch off `main` and opens focused Pull Requests into `main`.

| Member | GitHub | Branch | Role & Ownership |
| :--- | :--- | :--- | :--- |
| **Jibril Raji Qasim (`ajdev`)** | [@AbuJulaybeeb](https://github.com/AbuJulaybeeb) | `ajdev` | **Project Lead, Fly.io Sprites Infrastructure & Backend Lead** — Fly.io org (`jibril-raji-qasim`), `tovu-coordinator` & `tovu-runner-base` Sprites, Egress Lockdown, Checkpoint Restores (`v1`), Live Runner Sprite Wiring, Connector Gateway Dashboard & Fly Deployment |
| **Ibrahim Bamidele. S (`bami`)** | [@bamiebot-maker](https://github.com/bamiebot-maker) | `bami` | **Backend, AI Intelligence & Connectors Engineer** — Core Coordinator (`coordinator/`), `node:sqlite` DB, Security Inspector, AI Analyzer, Deterministic Verdict Engine, Air-Gapped Runner (`runner/`), Curated Fixtures & Live Fly.io Sprites Connectors (Box, Pinecone, AI, GitHub) |
| **Jemimah Ekong (`jem`)** | [@JemimahEkong](https://github.com/JemimahEkong) | `jem` | **Frontend Engineer (1998 Holiday Desktop OS, Core Windows & Demo Video)** — Dual-Mode Switcher (`Modern ↔ 1998 Holiday OS`), Retro Window Shell, Holiday Wallpaper, Taskbar/Clock, Animated Ugly-Sweater Mascot, Modular `InvestigationWindow` & `LiveTerminalWindow`, 90-Second Demo Video |
| **Abdulkabir Yahaya (`kb`)** | [@Dev-Dayo20](https://github.com/Dev-Dayo20) | `kb` | **Frontend Engineer (Evidence, Security, Vault Windows & E2E Validation)** — Modular `EvidenceWindow`, `SecurityWindow` (`approve`/`quarantine`), `VaultWindow` (History, Box Export, Copyable Reply), Frontend XSS/Contract Tests & Day 5 Real-World 10-Issue Validation |

> **Golden Rule:** Read [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) and [`shared/types.ts`](./shared/types.ts) before changing API payloads. Run `npm run lint && npm test && npm run build` before opening any PR.

---

## 2. Dependency Legend (Read Before Starting Any Task!)

- `✅ DONE` — Already built, merged into `main`, and verified.
- `🟢 INDEPENDENT` — **Zero blockers.** Start immediately; nothing in this task waits on another teammate.
- `🟡 LIVE-API READY` — **Soft dependency.** The Coordinator API, SSE stream, and React data bindings already work locally (`npm run dev`) — build and test immediately without waiting for Fly.io Sprites cutover.
- `🔴 BLOCKED BY #<N>` — **Hard dependency.** Wait for the listed prerequisite issue/PR to land before running final verification or merging.

---

## 3. Detailed Task Breakdown & Dependency Matrix (Synced with GitHub Issues `#1`–`#24`)

### Track A — `ajdev` (`@AbuJulaybeeb`) · Branch: `ajdev`
**Scope:** Fly.io Sprites Infrastructure (`jibril-raji-qasim`), Runner Isolation, Live Sprite Wiring & Backend Leadership

| Issue | Task | Target | Status / Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **#1 (`AJ-1`)** | **Fly.io Org & Sprites Provisioning:** `tovu-coordinator` & `tovu-runner-base` created with Node `v26.10.0` & checkpoint `v1`. Complete final `fly sprites restore --yes v1` roundtrip verification. | Day 1 | `🟢 INDEPENDENT` *(4/5 done)* | **Blocks:** #2, #4, #6, #12 | `fly sprites restore --yes v1` roundtrip verified & logged. |
| **#2 (`AJ-2`)** | **Runner Sprite Egress Lockdown & Zero-Connector Proof:** Configure host-enforced egress deny policy on `tovu-runner-base`, confirm zero Connector Access Policies, run negative exfiltration tests, snapshot clean checkpoint. | Day 1–2 | `🔴 BLOCKED BY #1` | **Waits for:** #1<br>**Blocks:** #4 | Verified proof that `tovu-runner-base` blocks external domains, private IPs, and all org connectors. |
| **#3 (`AJ-3`)** | **Coordinator Foundation & Live Fly Machines Deploy:** Unified Express 5 + `node:sqlite` + Vite production server deployed live at `https://tovu-coordinator-api.fly.dev/`. | Day 1 | `✅ DONE` | **Unblocked:** #4, #5, #13–#24 | Live HTTP 200 on `/`, `/health`, `/api/health`; `tsc` + `vitest` + `vite build` green. |
| **#4 (`AJ-4`)** | **Deploy `runner/server.ts` on `tovu-runner-base` + Real Checkpoint Restore:** Deploy isolated Runner service inside `tovu-runner-base` (`RUNNER_HOST=0.0.0.0`), wire `@fly/sprites` / `fly sprites restore` clean checkpoint rollback after every job, verify `cleanupStatus === 'CONFIRMED'`. | Day 2–3 | `🔴 BLOCKED BY #1, #2` | **Waits for:** #1, #2<br>**Integrates with:** #11 | Coordinator dispatches a real JS bug fixture to `tovu-runner-base`, gets 6 isolated runs back, and confirms real Sprite checkpoint restore. |
| **#5 (`AJ-5`)** | **Wire Live Coordinator → Runner Sprite Pipeline (`RUNNER_URL`):** Connect `coordinator/orchestrator.ts` to the live isolated `tovu-runner-base` endpoint (replacing embedded fallback), verify SSE streaming, `NEEDS_REVIEW` pause/resume, and duplicate prevention end-to-end. | Day 3 | `🔴 BLOCKED BY #4` | **Waits for:** #4<br>**Blocks:** #6, #17, #23 | Full end-to-end investigation runs across real Coordinator → isolated Runner Sprite with live SSE telemetry. |
| **#6 (`AJ-6`)** | **Org Sprites Connectors Setup & Production Cutover:** Configure real Fly.io Sprites Connectors (AI Model, GitHub, Box and/or Pinecone) in `jibril-raji-qasim` dashboard granted **exclusively** to `tovu-coordinator`, deploy live Coordinator Sprite service, share live URL & Connector gateway URLs with team. | Day 4 | `🔴 BLOCKED BY #5, #12` | **Waits for:** #5, #12<br>**Blocks:** #17, #23, #24 | Live Coordinator running on Fly.io Sprites with real org Connectors and zero secrets inside any Sprite. |

---

### Track B — `bami` (`@bamiebot-maker`) · Branch: `bami`
**Scope:** Core Coordinator Engine, Security Inspector, AI Analyzer, Verdict Engine, Curated Fixtures & Live Connectors

| Issue | Task | Target | Status / Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **#7 (`BA-1`)** | **SQLite Persistence & Reconnectable SSE Broker (`coordinator/db.ts`, `orchestrator.ts`):** Merged from `bamiebot-maker/tovu` using native `node:sqlite` WAL mode + SSE history replay. | Day 1 | `✅ DONE` | Merged & verified | Persists investigations & ordered events; replays on SSE reconnect. |
| **#8 (`BA-2`)** | **GitHub Reader & Pre-Execution Security Inspector (`connectors/github.ts`, `coordinator/security.ts`):** Merged with 6 security rule families (`PI-001`, `PI-002`, `SH-001`, `NET-001`, `OBF-001`, `FS-001`) + Vitest coverage. | Day 1 | `✅ DONE` | Merged & verified | Flags prompt injection / exfil payloads into `NEEDS_REVIEW`; passes clean issues. |
| **#9 (`BA-3`)** | **Pluggable AI Analyzer & JS Test Generator (`coordinator/analyzer.ts`):** Merged with Connector URL / OpenAI-compatible support + deterministic fallback. | Day 1 | `✅ DONE` | Merged & verified | Extracts version/steps, generates minimal JS reproduction tests & polite replies. |
| **#10 (`BA-4`)** | **Deterministic Verdict Engine & Markdown Exporter (`coordinator/verdict.ts`, `connectors/box.ts`):** Merged with 3-run strict evaluator + Vitest tests. | Day 1 | `✅ DONE` | Merged & verified | Evaluates `REPRODUCED`, `NOT_REPRODUCED`, `UNCLEAR`, and fixed-in-latest comparisons. |
| **#11 (`BA-5`)** | **Curated JS Bug & Security Test Fixtures (10 Controlled + Real Cases):** Create `fixtures/` with controlled benign cases (`REPRODUCED`, fixed-in-latest, `NOT_REPRODUCED`, `UNCLEAR`, harmless `NEEDS_REVIEW` prompt-injection demo case) + shortlist of 10 approved previously-resolved public JS GitHub issues. | Day 2–3 | `🟢 INDEPENDENT` | **Zero blockers!**<br>**Unblocks:** #4, #24 | `fixtures/` committed with expected verdicts & reproducible commands verified via `vitest`. |
| **#12 (`BA-6`)** | **Wire & Verify Real Fly.io Sprites Connectors (Box, Pinecone, AI, GitHub):** Test and harden `connectors/box.ts`, `connectors/pinecone.ts`, `connectors/github.ts`, and `coordinator/analyzer.ts` against real Fly.io Sprites Connector Gateway endpoints (`http://sprite.internal/v1/gateway/...` / `https://api.sprites.dev/v1/gateway/...`), confirming live `mode === 'connector'` (no local fallback) for at least one Hack-mas connector (ideally Box + Pinecone + AI). | Day 3–4 | `🟡 LIVE-API READY` (unit/mock); `🔴 BLOCKED BY #1` for org gateway test | **Waits for:** `ajdev` dashboard connector provisioning<br>**Blocks:** #6, #23 | At least one real Fly.io Sprites Connector (`Box` or `Pinecone` + `AI`) succeeds live with zero raw API keys in the Sprite. |

---

### Track C — `jem` (`@JemimahEkong`) · Branch: `jem`
**Scope:** Frontend Engineer — 1998 Holiday Desktop OS Shell, Core Holiday Windows & 90-Second Demo Video (Theme A)

| Issue | Task | Target | Status / Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **#13 (`JE-1`)** | **1998 Holiday Desktop OS Theme Foundation, `<RetroWindow>` Shell & Mode Switcher:** Inside existing `web/` (Vite + React 19 + Tailwind v4), add the classic 1998 beveled CSS theme, reusable `<RetroWindow>` & `<RetroButton>` primitives in `web/components/holiday/`, and a clean `Modern Curve ↔ 1998 Holiday OS` switcher in `web/App.tsx` (using TOVU's crest logo). | Day 1–2 | `🟢 INDEPENDENT` | **Zero blockers!**<br>**CRITICAL SYNC GATE 1 — Blocks:** #19 (`KB-1`), #20 (`KB-2`), #21 (`KB-3`) | `npm run build` succeeds; `kb` can import `<RetroWindow>` and mount Evidence/Security/Vault windows with zero merge conflicts. |
| **#14 (`JE-2`)** | **1998 Holiday Desktop OS Shell, Draggable Windows, Taskbar & Ugly-Sweater Mascot:** Build `web/components/holiday/HolidayDesktop.tsx` — nostalgic Christmas wallpaper, 5 clickable desktop icons, draggable/focusable window stack, classic Start taskbar + live system clock, and an **animated ugly-sweater mascot** reacting to live `Investigation` states! | Day 2 | `🟢 INDEPENDENT` | **Nothing blocks this!** Primary contender for the **\$1,000 Ugliest Sweater Award**. | All 5 retro windows open/minimize/focus smoothly; mascot reacts live to scanning, security alerts, and verdicts. |
| **#15 (`JE-3`)** | **Modular `InvestigationWindow.tsx`:** Extract and adapt the issue submission form, repository metadata banner, 7-step live pipeline stepper, and security badge from `CurveWorkspace.tsx` into `web/components/holiday/InvestigationWindow.tsx` wired to real `/api/investigations`. | Day 2–3 | `🟡 LIVE-API READY` | **Uses live local Coordinator (`npm run dev`)!** Does **not** wait for `ajdev`'s Fly Sprites cutover. | Maintainer submits any GitHub issue URL from the retro desktop and watches live phase progression. |
| **#16 (`JE-4`)** | **Modular `LiveTerminalWindow.tsx` (SSE Stream):** Extract and adapt the real-time monospace terminal into `web/components/holiday/LiveTerminalWindow.tsx` connected to `/api/investigations/:id/events` (`EventSource`), displaying live Sprite runs (`1/3..3/3`), blocked-network counters, and cleanup confirmation in strictly escaped plain text. | Day 3 | `🟡 LIVE-API READY` | **Uses live local Coordinator (`npm run dev`)!** Zero `dangerouslySetInnerHTML`. | Live SSE logs stream cleanly with auto-reconnect and zero raw HTML injection. |
| **#17 (`JE-5`)** | **Live Fly.io Sprites Cutover, Crest Branding & UX Polish:** Verify both 1998 Holiday OS and Modern Curve modes against the live Fly.io Sprites Coordinator (`#6`), integrate `assets/tovu-crest.png` cleanly in header/landing/desktop, and polish animations & responsiveness. | Day 4–5 | `🔴 BLOCKED BY #5, #6` | **Waits for:** Live Sprites Coordinator (`#5`, `#6`)<br>**Blocks:** #24, #18 | Full live submission → isolated Fly.io Sprite execution → SSE terminal → verdict works seamlessly in browser. |
| **#18 (`JE-6`)** | **90-Second Hack-mas Demo Video Production & Social Launch Cut:** Script, record, edit, and export the crisp 90-second video covering all 6 scenes (Problem → 1998 Holiday Desktop OS reveal → Real JS Bug Reproduction on Sprites → Prompt-Injection Flag & Cleanup → Verdict/Evidence/Box/Reply → Closing Mascot). | Day 5–6 | `🟡 Script ready anytime`; `🔴 Final capture BLOCKED BY #17, #23, #24` | **Waits for:** `KB-6` verified live test runs & live UI cutover (`#17`, `#23`) | Crisp 90-second demo video + social clip ready before **midnight PST Jan 1, 2027**. |

---

### Track D — `kb` (`@Dev-Dayo20`) · Branch: `kb`
**Scope:** Frontend Engineer — Modular Evidence, Security & Vault Windows + XSS/Contract Tests + Day 5 Validation (Theme A)

| Issue | Task | Target | Status / Dependency | Depends On / Blocks Whom | Definition of Done |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **#19 (`KB-1`)** | **Modular `EvidenceWindow.tsx`:** Extract and build `web/components/holiday/EvidenceWindow.tsx` inside `<RetroWindow>` — deterministic verdict banner (explicitly noting `NOT_REPRODUCED` ≠ fake), side-by-side 3× Reported vs 3× Latest version matrix, generated test viewer, bounded plain-text logs, and Pinecone duplicate suggestions. | Day 2 | `🔴 BLOCKED BY #13` (`JE-1` `<RetroWindow>` shell); `🟡 LIVE-API READY` vs backend | **Waits ONLY for:** #13 merged into `main`.<br>**Does NOT wait for `ajdev`/`bami`** (live local API works now!). | Renders all verdict types & 3×/3× run evidence cleanly without raw HTML injection. |
| **#20 (`KB-2`)** | **Modular `SecurityWindow.tsx` (Human Approval & Isolation Audit):** Build `web/components/holiday/SecurityWindow.tsx` displaying `securityFlags[]` (`PI-001`..`FS-001`), **Approve / Quarantine** controls wired to `POST /api/investigations/:id/approve`, Runner isolation telemetry (`envKeysCount: 0`, `networkBlocked: true`), and checkpoint cleanup history. | Day 2–3 | `🔴 BLOCKED BY #13`; `🟡 LIVE-API READY` vs backend | **Waits ONLY for:** #13.<br>**Independent of `JE-2..JE-4`** (separate file). | Reviewer can inspect flagged prompt-injection fixtures, click Approve or Quarantine, and verify cleanup status. |
| **#21 (`KB-3`)** | **Modular `VaultWindow.tsx` (History, Box Export & Reply Copy):** Build `web/components/holiday/VaultWindow.tsx` listing past investigations with filters, **Suggested Maintainer Reply** with one-click Copy (never auto-posted), downloadable Markdown report, and **Export to Box** button + confirmation link. | Day 3 | `🔴 BLOCKED BY #13`; `🟡 LIVE-API READY` vs backend | **Waits ONLY for:** #13.<br>**Independent of `JE-2..JE-4`** (separate file). | History list, Markdown download, Box export trigger, and copyable reply all work smoothly. |
| **#22 (`KB-4`)** | **Frontend Contract Tests, Plain-Text XSS Safety & Responsive Window Checks:** Add automated tests verifying adversarial `<script>`/`<img onerror>` payloads in logs/issue titles render strictly as escaped plain text, and verify clean responsiveness across desktop & smaller viewports in both UI modes. | Day 4 | `🔴 BLOCKED BY #19, #20, #21` | **Waits for:** Own windows complete. | `npm run lint && npm test && npm run build` passes with new safety checks green. |
| **#23 (`KB-5`)** | **Live Fly.io Sprites Cutover for Evidence, Security Approval & Box/Pinecone:** Verify Evidence Viewer, Security `approve`/`quarantine`, Pinecone duplicates, and Box Vault export against the live Coordinator Sprite & real org Connectors (`#6`, `#12`). | Day 4 | `🔴 BLOCKED BY #5, #6, #12` | **Waits for:** Live Coordinator Sprite + Connectors.<br>**Blocks:** #24, #18 | Real end-to-end Evidence, Security Approval, and Box/Pinecone Connector flows verified live. |
| **#24 (`KB-6`)** | **Day 5 Real-World 10-Issue Validation, Honest Metrics & Demo Handoff to `jem`:** Execute the 10-issue validation suite (`#11` fixtures + approved resolved JS GitHub issues), log honest metrics (agreement rate, duration, cleanup rate, failures/limitations), verify all 6 demo scenes end-to-end, and hand off clean issue URLs & metrics to `@JemimahEkong` for `#18` video capture. | Day 5–6 | `🔴 BLOCKED BY #6, #11, #17, #23` | **Waits for:** Full live stack integrated.<br>**Blocks:** #18 (`JE-6` demo video) & final Hack-mas submission. | Honest validation results documented + verified live demo scenarios handed off to `jem`. |

---

## 4. Parallel Execution & Sync Gates

```mermaid
flowchart LR
    subgraph D1["Day 1–2 — PARALLEL EXECUTION (Core Already Merged ✅)"]
        AJ["ajdev: Runner Egress Lockdown & Sprite Deploy\n(#1, #2, #4) 🟢/🔴"]
        BA["bami: 10 Curated Fixtures & Real Sprites Connectors\n(#11, #12) 🟢/🟡"]
        JE["jem: 1998 Holiday OS Shell + Mascot + Terminal\n(#13, #14, #15, #16) 🟢/🟡"]
        KB["kb: Modular Evidence, Security & Vault Windows\n(#19, #20, #21 — starts right after #13) 🔴#13/🟡"]
    end

    subgraph D4["Day 4 — LIVE SPRITES INTEGRATION GATE"]
        LIVE_BE["ajdev + bami: Live Runner Sprite + Org Connectors\n(#5, #6, #12)"]
        LIVE_FE["jem + kb: Live Sprites Cutover & XSS Tests\n(#17, #22, #23)"]
    end

    subgraph D5["Day 5–6 — VALIDATION, VIDEO & SHIP"]
        QA["kb + All: 10-Issue Real Validation & Bug Freeze\n(#24)"]
        VID["jem: 90s Demo Video & Hack-mas Submit\n(#18)"]
        QA --> VID
    end

    AJ --> LIVE_BE
    BA --> LIVE_BE
    JE --> KB
    JE --> LIVE_FE
    KB --> LIVE_FE
    LIVE_BE --> LIVE_FE
    LIVE_FE --> QA
```

### Critical Sync Points
1. **Sync Gate 1 (`jem` → `kb`):** `jem` merges `#13` (`JE-1` — `<RetroWindow>` + `Modern ↔ 1998 Holiday OS` switcher) into `main`. **`kb` pulls `main` into `kb`** and builds `EvidenceWindow.tsx`, `SecurityWindow.tsx`, and `VaultWindow.tsx` in parallel with zero conflicts.
2. **Sync Gate 2 (`ajdev` ↔ `bami`):** `ajdev` completes `#2` (Runner egress lockdown) and `#4` (Runner Sprite deployment) while `bami` delivers `#11` (fixtures) and `#12` (live Fly.io Connector clients). Together they cut over `#5` & `#6`.
3. **Sync Gate 3 (Day 4 — Backend → Frontend):** `ajdev` publishes the live Fly.io Coordinator Sprite URL & active Connectors; `jem` and `kb` complete live verification (`#17`, `#23`).
4. **Sync Gate 4 (Day 5–6 — Freeze, Validate & Film):** `kb` finishes `#24` (10-issue validation & metrics) and hands off verified live runs to `jem` for `#18` (90-second demo video) ahead of **midnight PST, January 1, 2027**.

---

## 5. Git Workflow & Quality Gates

1. Always pull latest `main` into your branch before starting new work:
   ```bash
   git checkout main && git pull origin main
   git checkout <your-branch> && git merge main
   ```
2. Open small, focused Pull Requests into `main`. Merging to `main` automatically runs `.github/workflows/fly-deploy.yml` and deploys `https://tovu-coordinator-api.fly.dev/`.
3. **Mandatory Pre-PR Checks:**
   ```bash
   npm run lint   # TypeScript type-check (tsc --noEmit)
   npm test       # Vitest suite
   npm run build  # Production Vite bundle (dist/web)
   ```
4. **Non-Negotiable Security Rules:**
   - Never commit `.env` files, API tokens, or Fly tokens.
   - Never grant Sprites Connectors to `tovu-runner-base`.
   - Never render untrusted output with `dangerouslySetInnerHTML`.
   - Never allow AI to override deterministic verdicts or mutate GitHub issues.
