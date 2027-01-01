<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/tovu-wordmark-on-dark.png" />
    <img src="./assets/tovu-wordmark.png" alt="TOVU: a green beetle crest shaped like a T, followed by the letters ovu" width="300" />
  </picture>

  <p><strong>AI-Powered Secure Bug Reproduction Agent</strong></p>
  <p><em>Reproduce the bug. Not the risk.</em></p>

  <p>
    <a href="https://fly.io"><img src="https://img.shields.io/badge/Fly.io-Hack--mas%202026-14532D?style=for-the-badge" alt="Fly.io Hack-mas 2026" /></a>
    <a href="https://tovu-coordinator-caix7.sprites.app/"><img src="https://img.shields.io/badge/Live%20Demo-Fly.io%20Sprites-1B5E20?style=for-the-badge" alt="Live demo on Fly.io Sprites" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-EAB308?style=for-the-badge" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/TypeScript-React%2019%20%2B%20Node%2024-B91C1C?style=for-the-badge" alt="TypeScript React 19 + Node 24" />
    <img src="https://img.shields.io/badge/Runtime-Fly.io%20Sprites-0F172A?style=for-the-badge" alt="Fly.io Sprites" />
  </p>

  <p>
    <a href="#try-it">Try It</a> •
    <a href="#the-problem">The Problem</a> •
    <a href="#how-tovu-works">How It Works</a> •
    <a href="#pull-requests">Pull Requests</a> •
    <a href="#does-it-work">Results</a> •
    <a href="#system-architecture">Architecture</a> •
    <a href="#repository-layout">Repository Layout</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#team">Team</a>
  </p>
</div>

---

## Overview

**TOVU** is a security-first AI bug investigation agent built for open-source maintainers during **Fly.io Hack-mas 2026** (December 26, 2026 – January 1, 2027).

Maintainers paste the link of a GitHub issue or pull request. TOVU parses the report, screens it for prompt injection and unsafe instructions, downloads the target npm tarballs on the Coordinator, generates a minimal JavaScript reproduction test, and executes it inside an **air-gapped, credential-free Fly.io Runner Sprite**, 3 clean runs on each side. For an issue, the two sides are the reported and latest package versions. For a pull request, they are the code before the change and the code with it. TOVU then delivers a **deterministic verdict backed by real execution evidence** — accessible through both a **Modern Workspace** and a nostalgic **1998 Holiday Desktop OS** mode.

> **TOVU is not another AI code reviewer.** It investigates, executes in isolation, verifies deterministically, cleans up its sandbox, and hands the maintainer actionable evidence.

---

## Try It

1. Open the **[live demo](https://tovu-coordinator-caix7.sprites.app/)**, click **Launch App**, and sign in with GitHub or Google.
2. Paste the link of a public GitHub issue or pull request about an npm package, for example `https://github.com/ljharb/qs/pull/690`.
3. Watch the live log, then open the evidence, the verdict and the draft reply.

Each person sees only their own investigations and can start 10 every 24 hours.

---

## The Problem

Open-source maintainers face a growing triage crisis:

- Floods of incomplete, duplicate, and AI-generated bug reports that drain hours of volunteer time.
- Real security hazards from running unfamiliar reproduction scripts locally on machines holding SSH keys, npm tokens, and cloud credentials.
- Prompt-injection attacks and malicious commands hidden inside GitHub issue descriptions or attachments.
- Conventional AI tools that *speculate* about bugs without ever proving whether the failure actually reproduces.

---

## How TOVU Works

TOVU combines two tightly integrated engines into one controlled split-trust investigation pipeline:

| Stage | What Happens | Security Guarantee |
| :--- | :--- | :--- |
| **1. Submit a Link** | Maintainer pastes the link of a GitHub issue or pull request, open or closed (`POST /api/investigations`). | Read-only GitHub ingestion; TOVU **never** auto-comments or closes issues. |
| **2. Security Inspection** | `coordinator/security.ts` scans issue text, comments, and generated scripts with 6 threat rules (prompt injection, credential probes, shell, network, obfuscation, file system). | All issue content is treated as untrusted data; suspicious reports halt in `NEEDS_REVIEW` for explicit human `approve` or `quarantine`. |
| **3. Tarball Prep & Test Gen** | `coordinator/analyzer.ts` generates a minimal JS test and `connectors/npm.ts` downloads npm tarballs on the Coordinator. | AI has zero direct execution authority; downloading packages on the Coordinator lets the Runner stay **100% offline**. |
| **4. Isolated Execution** | Approved test runs inside `tovu-runner-base` (3 clean runs on `reportedVersion` + 3 on `latestVersion`, or 3 before a pull request + 3 with it). | Runner has **zero third-party credentials**, **zero Sprites Connectors**, host-enforced egress lockdown + `net-guard.cjs`, and strict timeout/output caps. |
| **5. Deterministic Verdict** | `coordinator/verdict.ts` evaluates all runs strictly via deterministic rules (`REPRODUCED`, `NOT_REPRODUCED`, `UNCLEAR`). | AI explains evidence and drafts replies, but **never invents the verdict**. |
| **6. Evidence & Cleanup** | Plain-text logs, version comparison, Pinecone duplicate hints, Box export, and draft reply are delivered; Runner restores its clean Sprite checkpoint (typically 3–8s). | Independent `cleanupStatus` (`CONFIRMED` | `FAILED`) is confirmed only after the Coordinator sees a restored Runner. |

---

## System Architecture

TOVU strictly separates its **Persistent Coordinator Sprite (`tovu-coordinator`)** from its **Isolated Runner Sprite (`tovu-runner-base`)**, using **Fly.io Sprites Connectors** so raw third-party credentials never touch any microVM disk.

```mermaid
flowchart LR
    UI["TOVU Dual-Mode Frontend (web/)\n1998 Holiday Desktop OS ↔ Modern Workspace\n(Vite + React 19 + Tailwind v4 + SSE)"] <-->|"HTTPS / SSE"| COORD

    subgraph COORD["Persistent Coordinator Sprite (tovu-coordinator)"]
        API["Express 5 + node:sqlite (WAL)"]
        SEC["Security Inspector (6 Rule Groups)"]
        VER["Deterministic Verdict Engine"]
    end

    COORD -->|"Sprites Connector Gateway\n(Org-Level Secrets Only)"| CONN["Connectors\nGemini | GitHub | Pinecone | Box"]
    COORD -->|"Approved Job + Base64 Tarballs\n(RUNNER_URL/run)"| RUN["Isolated Runner Sprite (tovu-runner-base)\n(Zero Keys • Air-Gapped • Clean checkpoint)"]
    RUN -->|"Bounded Plain-Text Evidence\n+ Cleanup Confirmation"| COORD
```

For full architecture details, state machine diagrams, and the canonical v2 REST/SSE contract, see:

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md)
- [`shared/types.ts`](./shared/types.ts)

---

## Deterministic Verdict Engine

Verdicts are computed independently for both the **reported version** and the **latest supported version** across **3 clean runs**:

| Verdict | Strict Rule |
| :--- | :--- |
| **`REPRODUCED`** | All 3 runs are valid **and** trigger the reported failure signature. |
| **`NOT_REPRODUCED`** | All 3 runs are valid, complete the reported steps, **and** do not trigger the reported failure. *(Note: `NOT_REPRODUCED` never implies the report is fake or invalid.)* |
| **`UNCLEAR`** | Missing info, a test that checks no result, setup error, flaky/disagreeing runs, or an unrelated error. |

If a bug reproduces on the reported version (`REPRODUCED`) but **not** on the latest version (`NOT_REPRODUCED`), TOVU highlights that the issue may already be resolved in a newer release.

---

## Pull Requests

Paste the link of a pull request, whether open, closed or merged. TOVU runs the same test on the code before the change and on the code with it, and the same fixed rules decide the result:

| Before the change | With the change | What TOVU reports |
| :--- | :--- | :--- |
| Problem shows | Problem gone | The pull request **fixes** the problem. |
| Problem shows | Problem shows | The pull request **does not fix** the problem. |
| No problem | Problem shows | The pull request **introduces** the problem. |
| No problem | No problem | The test does not show what the change does. |

The code comes straight from GitHub, and TOVU never runs a project's build or install scripts. If a package cannot run without a build step, TOVU tests its published release only and says so. It declines changes it has nothing to run for, such as documentation-only ones.

---

## Does It Work?

### Issues

We gave TOVU only the URLs of 10 closed public GitHub issues, and **9 of 10 verdicts agreed** with what the maintainers or reporters had concluded. It reproduced 6 of 7 real bugs and declined all 3 reports it should not test. A run takes about 13 seconds.

We chose the issues and improved TOVU after an earlier run, so this is not a blind test. The [validation report](docs/VALIDATION.md) has every result, including the one it got wrong.

### Pull requests

On January 1, 2027, we gave the live demo only the links of these pull requests:

| Pull request | State that day | Before | With it | Result |
| :--- | :--- | :---: | :---: | :--- |
| [qs #690](https://github.com/ljharb/qs/pull/690) | Open | 3 of 3 | 0 of 3 | Fixes the problem |
| [gray-matter #201](https://github.com/jonschlinkert/gray-matter/pull/201) | Open | 3 of 3 | 0 of 3 | Fixes the problem |
| [semver #992](https://github.com/npm/node-semver/pull/992) | Open | 3 of 3 | 0 of 3 | Fixes the problem |
| [qs #670](https://github.com/ljharb/qs/pull/670) | Merged | 3 of 3 | 0 of 3 | Fixes the problem |
| [yaml #761](https://github.com/eemeli/yaml/pull/761) | Open | 3 of 3 | Not run | Needs a build, so only the published release was tested |
| [ms #311](https://github.com/vercel/ms/pull/311) | Open | Not run | Not run | Declined: documentation only |

"3 of 3" means the problem showed in all three runs. These are checks we ran ourselves, not a scored test. TOVU can also miss a bug: it did not reproduce the open issue [gray-matter #200](https://github.com/jonschlinkert/gray-matter/issues/200), because the test it wrote was too weak.

---

## Dual-Mode Product Experience

TOVU delivers practical maintainer ergonomics alongside a memorable hackathon identity:

- **1998 Holiday Desktop OS *(Theme A — Targeting the Ugliest Sweater Award)*:** Toggleable retro desktop shell featuring Christmas wallpaper, draggable beveled windows, desktop app icons (Investigation Centre, Live Terminal, Evidence Viewer, Security Centre, Evidence Vault), classic taskbar with system clock, and an animated **ugly-sweater mascot** that reacts to live investigation states.
- **Modern Curve Workspace *(Live Now)*:** Sleek dark/light triage interface with live SSE telemetry, split-trust isolation gauges, 3×/3× version comparison, human `approve`/`quarantine` review gates, Box export, and copyable maintainer replies.

Every page has its own address, so reload, Back and bookmarks work: `/app`, `/app/telemetry`, `/app/evidence`, `/app/connectors`, `/app/reports` and `/holiday`.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Vite 6, React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Coordinator Backend** | Node.js (≥ 24.0.0), Express 5, Built-in `node:sqlite` (WAL), Zod, Server-Sent Events (SSE) |
| **Sandbox Infrastructure** | Fly.io Sprites (`tovu-coordinator` & `tovu-runner-base`, checkpoint restore per job), pure-Node USTAR extractor, `runner/net-guard.cjs`, a Fly Machine for the interface preview (`tovu-coordinator-api`) |
| **Secure Integrations** | Fly.io Sprites Connectors — **Google Gemini** (reads the issue and writes the test), GitHub API, **Pinecone** (duplicate memory), **Box** (evidence vault) |
| **Sign-in & Privacy** | Clerk (GitHub and Google), sessions verified on the Coordinator with `jose`, investigations visible only to the person who started them |
| **Testing & Quality** | Vitest (`npm test`), TypeScript strict check (`npm run lint`) |

---

## Getting Started

### Prerequisites

- **Node.js ≥ 24.0.0** (provides native `node:sqlite` and satisfies `@fly/sprites`)
- **Fly.io CLI (`flyctl`)** with `fly sprites` support
- A Fly.io account & organization (team org: `jibril-raji-qasim`)

### 1. Local Development

```bash
git clone https://github.com/AbuJulaybeeb/tovu.git
cd tovu
npm install
cp .env.example .env    # local dev only; on Sprites, Connectors hold credentials
npm run dev             # runs Runner (:4200), Coordinator (:4100), and Vite Web (:5173)
```

To use sign-in locally, put `CLERK_PUBLISHABLE_KEY=pk_test_...` in `.env.local` and restart `npm run dev`. Without it, **Launch App** opens the dashboard with no account.

### 2. Verify Quality & Build

```bash
npm run lint            # TypeScript type-check (tsc --noEmit)
npm test                # Vitest unit & sandbox isolation suite
npm run build           # Production Vite bundle (dist/web)
```

### 3. Live Infrastructure & Fly.io Sprites (`jibril-raji-qasim`)

- **Live demo (Coordinator Sprite):** https://tovu-coordinator-caix7.sprites.app/ runs the full system, with the four connectors and the isolated Runner Sprite. Sign in with GitHub or Google to start an investigation. You see only your own investigations.
- **Preview copy (Fly Machine):** https://tovu-coordinator-api.fly.dev/ is built from `main` for looking at the interface. It is not a Sprite: it has no Sprites Connectors, runs tests in a child process on the same machine, and forgets its history when it sleeps. Everything described above happens on the two Sprites below.
- **Coordinator Sprite:** `tovu-coordinator` (`jibril-raji-qasim`)
- **Isolated Runner Sprite:** `tovu-runner-base` (Node `v26.10.0`; `v1` is the empty baseline, `infra/deploy-runner.sh` snapshots the current one)

```bash
fly auth login
fly sprites list -o jibril-raji-qasim
fly sprites checkpoint list -o jibril-raji-qasim -s tovu-runner-base
```

---

## Repository Layout

```text
tovu/
├── assets/
│   ├── tovu-wordmark.png             TOVU logo for light pages (tovu-wordmark-on-dark.png for dark)
│   ├── tovu-logo.svg, .png           Previous knitted-beetle logo
│   └── tovu-crest.png                Previous crest logo
├── coordinator/                      Persistent Coordinator Control Plane    (ajdev & bami)
│   ├── server.ts                     Express 5 REST, SSE & static web server
│   ├── orchestrator.ts               Job state machine, SSE bus & runner dispatch
│   ├── db.ts                         Native node:sqlite (WAL) persistence
│   ├── security.ts                   Pre-execution prompt-injection & threat scanner
│   ├── analyzer.ts                   AI issue parser & minimal JS test generator
│   ├── verdict.ts                    Deterministic 3-run verdict & reply builder
│   ├── runner-client.ts              Sends jobs to the Runner & confirms cleanup
│   ├── auth.ts                       Session checks for every private request
│   └── usage.ts                      Who owns each investigation & daily limits
├── runner/                           Isolated Air-Gapped Execution Plane     (ajdev & bami)
│   ├── server.ts                     Isolated Runner HTTP worker
│   ├── sandbox.ts                    Pure-Node USTAR unpack + stripped-env runner
│   └── net-guard.cjs                 In-process outbound network & exfil blocker
├── connectors/                       Fly.io Sprites Connector Clients        (bami)
│   ├── gateway.ts                    Checks and builds Sprites Connector addresses
│   ├── github.ts                     Read-only GitHub issue & pull request reader
│   ├── pull-request.ts               Packs the code before & with a pull request
│   ├── npm.ts, npm-bundle.ts         Coordinator-side npm tarball fetcher & packer
│   ├── box.ts                        Box Evidence Vault exporter
│   └── pinecone.ts                   Pinecone semantic duplicate memory
├── web/                              Dual-Mode React 19 + Tailwind v4 UI     (jem & kb)
│   ├── App.tsx                       Mode switcher (1998 Holiday OS ↔ Modern)
│   ├── routes.ts                     Page addresses (/app, /app/reports, /holiday…)
│   ├── auth.tsx, event-stream.ts     Sign-in & private live log
│   └── components/
│       ├── LandingPage.tsx           Product landing & live telemetry hero
│       ├── CurveWorkspace.tsx        Modern Curve workspace (live now)
│       └── holiday/                  1998 Holiday Desktop OS windows         (jem & kb)
│           ├── HolidayDesktop.tsx    Desktop shell, taskbar, clock & mascot  (jem)
│           ├── InvestigationWindow.tsx Issue submission & progress stepper   (jem)
│           ├── LiveTerminalWindow.tsx  Real-time plain-text SSE terminal     (jem)
│           ├── EvidenceWindow.tsx    Verdict banner, 3x matrix & duplicates  (kb)
│           ├── SecurityWindow.tsx    Threat flags, Approve/Quarantine, audit (kb)
│           └── VaultWindow.tsx       History, Markdown, Box export & reply   (kb)
├── infra/                            Sprite deploy scripts, egress policy & live checks (ajdev)
├── shared/types.ts                   Canonical TypeScript API & SSE types
├── tests/                            Vitest suites: security, verdict, sandbox, privacy, routes & pull requests
├── fixtures/                         10 curated JS bug & security test cases (bami & kb)
├── docs/
│   ├── ARCHITECTURE.md               Two-Sprite isolation & threat model
│   ├── API_CONTRACT.md               Locked REST/SSE schemas (v2)
│   └── VALIDATION.md                 Results on 10 real GitHub issues
├── .github/workflows/fly-deploy.yml  Auto-deploy to Fly.io on push to main
├── Dockerfile & fly.toml             Production build & Fly Machines config  (ajdev)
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
      <a href="https://github.com/Dev-Dayo20">
        <img src="https://avatars.githubusercontent.com/u/172109384?v=4&s=100" width="84" height="84" alt="Abdulkabir Yahaya" /><br />
        <sub><b>Abdulkabir Yahaya</b></sub>
      </a><br />
      <sub><code>kb</code></sub><br />
      <sub>Frontend · Evidence, Security &amp; Vault</sub>
    </td>
  </tr>
</table>

Who owns which folder, which branch each person starts on, and who is waiting on whom: [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## How We Work

- `main` is what we submit and auto-deploy to Fly.io. Every change reaches it through a Pull Request.
- `ajdev`, `bami`, `jem`, and `kb` are each builder's dedicated working branch — pushing to feature branches never breaks the live deployment.
- All backend and frontend changes stay aligned to [`shared/types.ts`](./shared/types.ts), [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md), and the dependency gates in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

---

## Security Scope & Honest Limitations

TOVU significantly reduces local execution and credential-exposure risk through Fly.io Sprite hardware isolation, host-enforced egress policies, zero-credential runners, `net-guard.cjs`, and clean checkpoint restoration. It does **not** claim guaranteed malware detection or absolute security. Live security exploits, private vulnerability disclosures, and arbitrary malware execution are explicitly out of scope for the hackathon MVP.

What TOVU can test today:

- **npm packages only**, with a JavaScript test. Whole apps and other languages are not supported.
- **No network during a test.** A bug that needs a real server or website cannot be reproduced.
- **The AI writes the test, so it can miss a bug.** `NOT_REPRODUCED` means this test did not show the problem, not that the report is wrong.

---

## License

Licensed under the [MIT License](./LICENSE).
