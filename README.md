<div align="center">
  <img src="./assets/tovu-crest.png" alt="TOVU Crest Logo" width="240" />

  <h1>TOVU</h1>
  <p><strong>AI-Powered Secure Bug Reproduction Agent</strong></p>
  <p><em>Reproduce the bug. Not the risk.</em></p>

  <p>
    <a href="https://fly.io"><img src="https://img.shields.io/badge/Fly.io-Hack--mas%202026-14532D?style=for-the-badge" alt="Fly.io Hack-mas 2026" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-EAB308?style=for-the-badge" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2024.0.0-1B5E20?style=for-the-badge" alt="Node.js 24+" />
    <img src="https://img.shields.io/badge/Runtime-Fly.io%20Sprites-B91C1C?style=for-the-badge" alt="Fly.io Sprites" />
    <img src="https://img.shields.io/badge/UI-1998%20Holiday%20Desktop%20OS-0F172A?style=for-the-badge" alt="1998 Holiday Desktop OS" />
  </p>

  <p>
    <a href="#the-problem">The Problem</a> •
    <a href="#how-tovu-works">How It Works</a> •
    <a href="#system-architecture">Architecture</a> •
    <a href="#repository-layout">Repository Layout</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#team">Team</a>
  </p>
</div>

---

## Overview

**TOVU** is a security-first AI bug investigation agent built for open-source maintainers during **Fly.io Hack-mas 2026** (December 26, 2026 – January 1, 2027).

Maintainers paste a GitHub issue URL. TOVU parses the report, screens it for prompt injection and unsafe instructions, generates a minimal JavaScript reproduction test, executes it inside a **hardware-isolated, credential-free Fly.io Runner Sprite** across both the reported and latest package versions, and delivers a **deterministic verdict backed by real execution evidence** — wrapped inside an unforgettable **1998 Holiday Desktop OS**.

> **TOVU is not another AI code reviewer.** It investigates, executes in isolation, verifies deterministically, cleans up its sandbox, and hands the maintainer actionable evidence.

---

## The Problem

Open-source maintainers face a growing triage crisis:

- Floods of incomplete, duplicate, and AI-generated bug reports that drain hours of volunteer time.
- Real security hazards from running unfamiliar reproduction scripts locally on machines holding SSH keys, npm tokens, and cloud credentials.
- Prompt-injection attacks and malicious commands hidden inside GitHub issue descriptions or attachments.
- Conventional AI tools that *speculate* about bugs without ever proving whether the failure actually reproduces.

---

## How TOVU Works

TOVU combines two tightly integrated engines into one controlled investigation pipeline:

| Stage | What Happens | Security Guarantee |
| :--- | :--- | :--- |
| **1. Submit Issue** | Maintainer pastes a GitHub issue URL into the Investigation Centre. | Read-only GitHub ingestion; TOVU **never** auto-comments or closes issues. |
| **2. Security Inspection** | Pre-execution scanner inspects issue text, snippets, and supported attachments. | All issue content is treated as untrusted data; suspicious reports halt in `NEEDS_REVIEW` for human approval. |
| **3. Test Generation** | Pluggable AI model converts reported steps into a minimal `node:assert/strict` test. | AI has zero direct execution or privileged external authority. |
| **4. Isolated Execution** | Approved test runs inside a clean **Fly.io Runner Sprite** (3 clean runs on `reportedVersion` + 3 clean runs on `latestVersion`). | Runner has **zero third-party credentials**, **zero Sprites Connectors**, host-enforced egress rules, and hard timeout/memory/log caps. |
| **5. Deterministic Verdict** | Application logic evaluates all runs strictly via deterministic rules (`REPRODUCED`, `NOT_REPRODUCED`, `UNCLEAR`). | AI explains evidence and drafts replies, but **never invents the verdict**. |
| **6. Evidence & Cleanup** | Plain-text logs, version comparison, duplicate hints, and draft reply are delivered; Runner Sprite is destroyed or restored to a clean checkpoint (~300ms). | Independent `cleanupStatus` confirmation guarantees zero residual state between investigations. |

---

## System Architecture

TOVU strictly separates its **Persistent Coordinator Sprite** (intelligence & orchestration) from its **Isolated Runner Sprite** (untrusted code execution), using **Fly.io Sprites Connectors** so raw third-party credentials never touch any microVM disk.

```mermaid
flowchart LR
    UI["1998 Holiday Desktop OS\n(Next.js + Tailwind + SSE)"] <-->|"HTTPS / SSE"| COORD

    subgraph COORD["Persistent Coordinator Sprite"]
        API["Node.js Orchestrator + SQLite"]
        SEC["Security Inspector"]
        VER["Deterministic Verdict Engine"]
    end

    COORD -->|"Sprites Connector Gateway\n(Org-Level Secrets Only)"| CONN["Connectors\nAI Model | GitHub | Pinecone | Box"]
    COORD -->|"Approved Test Job\n(@fly/sprites)"| RUN["Isolated Runner Sprite\n(Zero Keys • Egress Locked • Clean Checkpoints)"]
    RUN -->|"Bounded Plain-Text Evidence\n+ Cleanup Confirmation"| COORD
```

For full details on the state machine, Fly.io Sprites isolation primitives, SQLite schema, and threat model, see:

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md)

---

## Deterministic Verdict Engine

Verdicts are computed independently for both the **reported version** and the **latest supported version** across **3 clean runs**:

| Verdict | Strict Rule |
| :--- | :--- |
| **`REPRODUCED`** | All 3 runs are valid **and** trigger the reported failure. |
| **`NOT_REPRODUCED`** | All 3 runs are valid, complete the reported steps, **and** do not trigger the reported failure. *(Note: `NOT_REPRODUCED` never implies the report is fake or invalid.)* |
| **`UNCLEAR`** | Missing info, setup error, flaky/disagreeing runs, or an unrelated error. |

If a bug reproduces on the reported version (`REPRODUCED`) but **not** on the latest version (`NOT_REPRODUCED`), TOVU highlights that the issue may already be resolved in a newer release.

---

## 1998 Holiday Desktop OS

Designed for real maintainer utility *and* the **Hack-mas Ugliest Sweater Award**, TOVU's browser interface brings classic 1998 desktop nostalgia without sacrificing developer ergonomics:

- **Tovu Desktop:** Holiday wallpaper, draggable retro windows, desktop app icons, classic taskbar + live system clock, and an animated **ugly-sweater mascot** that reacts to investigation states.
- **Investigation Centre:** GitHub issue URL input, repository card, live pipeline stepper, and security inspection badge.
- **Live Terminal:** Real-time Server-Sent Events (SSE) stream of Sprite provisioning, test runs (`1/3..3/3`), and cleanup confirmation (strictly escaped plain text).
- **Evidence Viewer:** Deterministic verdict banner, side-by-side version comparison, generated test inspector, bounded logs, and Pinecone duplicate suggestions.
- **Security Centre:** Prompt-injection alerts, human-in-the-loop Approve/Reject controls (`NEEDS_REVIEW`), runner isolation status, and cleanup history.
- **Evidence Vault:** Past investigations, downloadable Markdown/JSON reports, one-click **Box Connector** export, and copyable maintainer reply drafts.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js, React, JavaScript, Tailwind CSS + custom retro 1998 UI |
| **Backend & Orchestration** | Node.js (≥ 24.0.0), SQLite, Server-Sent Events (SSE) |
| **Sandbox Infrastructure** | Fly.io Sprites (`@fly/sprites` SDK, Checkpoints/Restores, Host-Enforced Egress Policies) |
| **Secure Integrations** | Fly.io Sprites Connectors — Pluggable AI Model Connector, GitHub API, **Pinecone** (duplicate memory), **Box** (evidence vault) |
| **Test Execution** | Node.js Built-in Test Runner (`node --test`) |

---

## Getting Started

### Prerequisites

- **Node.js ≥ 24.0.0** (required by the official `@fly/sprites` SDK)
- **Fly.io CLI (`flyctl`)** with `fly sprites` support
- A Fly.io account & organization (team org: `jibril-raji-qasim`)
- Configured **Sprites Connectors** in your Fly.io dashboard (no raw API keys stored in the repo or Runner Sprite)

### 1. Clone the Repository

```bash
git clone https://github.com/AbuJulaybeeb/tovu.git
cd tovu
```

### 2. Live Infrastructure & Fly.io Sprites (`jibril-raji-qasim`)

- **Live Coordinator API (Fly Machines):** https://tovu-coordinator-api.fly.dev/ (`GET /health`)
- **Coordinator Sprite:** `tovu-coordinator` (`jibril-raji-qasim`)
- **Isolated Runner Sprite:** `tovu-runner-base` (Node `v26.10.0`, clean baseline checkpoint `v1`)

```bash
# Authenticate Fly CLI
fly auth login

# Inspect provisioned Sprites & Runner clean checkpoint
fly sprites list -o jibril-raji-qasim
fly sprites checkpoint list -o jibril-raji-qasim -s tovu-runner-base

# Run Coordinator API tests locally (requires Node.js >= 24)
cd backend && npm test
```

### 3. Branch Setup for Contributors

```bash
git checkout <your-branch>   # ajdev | bami | jem | kb
```

---

## Repository Layout

Planned and active folder ownership across the repository so all four builders can ship in parallel without merge conflicts:

```text
tovu/
├── assets/
│   └── tovu-crest.png                TOVU heraldic crest logo
├── backend/                          Coordinator API & Intelligence Engine   (ajdev & bami)
│   ├── src/
│   │   ├── server.js                 REST & SSE Coordinator server           (ajdev)
│   │   ├── verdict.js                Deterministic 3-run verdict engine      (ajdev & bami)
│   │   ├── runner/                   @fly/sprites lifecycle & isolation      (ajdev)
│   │   ├── db/                       SQLite store & SSE event broker         (bami)
│   │   ├── github/                   GitHub issue reader                     (bami)
│   │   ├── security/                 Prompt-injection & content inspector    (bami)
│   │   ├── ai/                       JS test generator & reply drafter       (bami)
│   │   └── connectors/               Box Vault & Pinecone duplicate memory   (bami)
│   └── test/                         Node.js Test Runner unit & API tests    (ajdev & bami)
├── frontend/                         1998 Holiday Desktop OS (Next.js)       (jem & kb)
│   ├── components/
│   │   ├── desktop/                  Window shell, taskbar, clock & mascot   (jem)
│   │   ├── investigation/            Issue URL input & progress stepper      (jem)
│   │   ├── terminal/                 Live SSE terminal (plain-text safe)     (jem)
│   │   ├── evidence/                 Verdict cards & version comparison      (kb)
│   │   ├── security/                 Security Centre & human approval UI     (kb)
│   │   └── vault/                    History, Box export & reply copy        (kb)
│   └── lib/                          Locked API client & Day-1 mock data     (jem & kb)
├── fixtures/                         Controlled JS bug & security fixtures   (bami & kb)
├── docs/
│   ├── ARCHITECTURE.md               Two-Sprite isolation & threat model
│   └── API_CONTRACT.md               Locked REST/SSE schemas & mock spec
├── .github/workflows/fly-deploy.yml  Auto-deploy to Fly.io on push to main
├── Dockerfile & fly.toml             Coordinator Fly Machines config         (ajdev)
└── CONTRIBUTING.md                   Role split, branches & dependencies
```

---

## Team

Built for **Fly.io Hack-mas 2026** by four engineers shipping together.

<table>
  <tr>
    <td align="center" width="180">
      <a href="https://github.com/AbuJulaybeeb">
        <img src="https://avatars.githubusercontent.com/u/178188157?v=4&s=100" width="84" height="84" alt="Jibril Raji Qasim" /><br />
        <sub><b>Jibril Raji Qasim</b></sub>
      </a><br />
      <sub><code>ajdev</code></sub><br />
      <sub>Lead · Fly.io Sprites &amp; Backend</sub>
    </td>
    <td align="center" width="180">
      <a href="https://github.com/bamiebot-maker">
        <img src="https://avatars.githubusercontent.com/u/238790935?v=4&s=100" width="84" height="84" alt="Ibrahim Bamidele. S" /><br />
        <sub><b>Ibrahim Bamidele. S</b></sub>
      </a><br />
      <sub><code>bami</code></sub><br />
      <sub>Backend, AI Engine &amp; Connectors</sub>
    </td>
    <td align="center" width="180">
      <a href="https://github.com/JemimahEkong">
        <img src="https://avatars.githubusercontent.com/u/183076478?v=4&s=100" width="84" height="84" alt="Jemimah Ekong" /><br />
        <sub><b>Jemimah Ekong</b></sub>
      </a><br />
      <sub><code>jem</code></sub><br />
      <sub>Frontend · 1998 OS, Terminal &amp; Demo Video</sub>
    </td>
    <td align="center" width="180">
      <a href="https://github.com/AIRA-STACK">
        <img src="https://avatars.githubusercontent.com/u/184530510?v=4&s=100" width="84" height="84" alt="Abdulkabir Yahaya" /><br />
        <sub><b>Abdulkabir Yahaya</b></sub>
      </a><br />
      <sub><code>kb</code></sub><br />
      <sub>Frontend · Evidence, Security &amp; Vault</sub>
    </td>
  </tr>
</table>

Who owns which folder, which branch each person starts on, and who is waiting on whom: [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## How We Work

- `main` is what we submit and auto-deploy to Fly.io. Every change reaches it through a reviewed Pull Request.
- `ajdev`, `bami`, `jem`, and `kb` are each builder's dedicated working branch — pushing to feature branches never breaks the live deployment.
- Backend and frontend build in parallel against the locked [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) and explicit dependency gates in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

---

## Hack-mas 2026 Roadmap & Prize Targets

- **Day 1 (Dec 26):** Repo & contracts locked, Fly.io Sprites provisioned, backend skeleton & 1998 desktop shell scaffolded.
- **Day 2 (Dec 27):** GitHub issue reader, AI test generator, isolated runner execution on first known JS bug fixture, Investigation Centre UI.
- **Day 3 (Dec 28):** Suspicious-content inspection, runner egress/isolation proof, version comparison, deterministic verdict rules, Evidence & Security UIs.
- **Day 4 (Dec 29):** Live Frontend ↔ Coordinator SSE integration, Box & Pinecone Sprites Connectors, Evidence Vault export.
- **Day 5 (Dec 30):** Validation against 10 curated/resolved JS GitHub issues, failure-mode testing, honest metrics documentation.
- **Day 6 (Dec 31 – Jan 1):** Feature freeze, bug fixes, 90-second demo video, and official Hack-mas submission before **midnight PST Jan 1, 2027**.

**Target Categories:** Grand Prize • Ugliest Sweater Award • Box Partner Prize • Pinecone Partner Prize

---

## Security Scope & Honest Limitations

TOVU significantly reduces local execution and credential-exposure risk through Fly.io Sprite hardware isolation, host-enforced egress policies, zero-credential runners, and clean checkpoint restoration. It does **not** claim guaranteed malware detection or absolute security. Live security exploits, private vulnerability disclosures, and arbitrary malware execution are explicitly out of scope for the hackathon MVP.

---

## License

Licensed under the [MIT License](./LICENSE).
