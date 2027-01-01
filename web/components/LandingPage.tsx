import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  GitBranch,
  Lock,
  Menu,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { SandboxTelemetry } from '../../shared/types.js';
import { TovuLogo } from './TovuLogo.js';
import { copyToClipboard } from './workspace/helpers.js';

interface LandingPageProps {
  onLaunchApp: (prefillUrl?: string) => void;
  /** Launch was clicked and sign-up is still loading. */
  launching: boolean;
  telemetry: SandboxTelemetry | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  /** Mode switcher node owned by App.tsx (1998 Holiday / Modern Curve). */
  modeSwitcher?: React.ReactNode;
}

const SECTION_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#simulator', label: 'Verdict Simulator' },
  { href: '#teams', label: 'For Teams' },
  { href: '#code', label: 'Sandbox Guard' },
];

const CAPABILITIES = [
  {
    num: '01',
    tag: 'SPLIT-TRUST SPRITES',
    title: 'Coordinator holds keys. Runner holds zero.',
    desc: 'Every GitHub issue and npm tarball is treated as untrusted. Packages are downloaded on the Coordinator and executed inside an air-gapped Runner with 0 API keys.',
    darkCard: 'bg-[#111513] border-[#C4F135]/20',
    lightCard: 'bg-[#F4FCE3] border-[#D8F5A2]',
  },
  {
    num: '02',
    tag: 'PROMPT-INJECTION GATE',
    title: 'Block hostile payloads before code runs.',
    desc: 'TOVU scans issue text, comments, and generated test scripts for prompt injection, shell primitives, credential probes, and webhook exfiltration — halting for human approval.',
    darkCard: 'bg-[#111513] border-rose-400/20',
    lightCard: 'bg-[#FFF0F3] border-[#FCC2D7]',
  },
  {
    num: '03',
    tag: '3-RUN VERSION MATRIX',
    title: 'Reported version vs. latest release.',
    desc: 'Every minimal JavaScript test executes 3× on the reported npm version and 3× on the latest release so maintainers know immediately if upgrading already fixed the bug.',
    darkCard: 'bg-[#111513] border-emerald-400/20',
    lightCard: 'bg-[#EBFBEE] border-[#B2F2BB]',
  },
  {
    num: '04',
    tag: 'PURE-CODE VERDICTS',
    title: 'Code decides. Never the LLM.',
    desc: 'Deterministic rules classify runs as REPRODUCED, NOT_REPRODUCED, or UNCLEAR, draft a polite maintainer reply, and wipe the Runner back to a clean checkpoint.',
    darkCard: 'bg-[#111513] border-amber-400/20',
    lightCard: 'bg-[#FFF9DB] border-[#FFEC99]',
  },
];

/** Real public issues. Each count was measured on the Runner Sprite; see fixtures/curated-issues.ts. */
const SIM_SCENARIOS = [
  {
    id: 'fixed',
    label: 'Fixed in Latest',
    reported: { ver: '6.17.1', repro: 3, pass: 0 },
    latest: { ver: '6.17.2', repro: 0, pass: 3 },
    verdict: 'REPRODUCED',
    netBlocked: 0,
    summary:
      'qs #669: a value was merged into the wrong index. 3/3 runs reproduced it on v6.17.1 and 3/3 passed on v6.17.2, so TOVU drafts a polite upgrade reply.',
  },
  {
    id: 'active',
    label: 'Still Broken',
    reported: { ver: '4.1.0', repro: 3, pass: 0 },
    latest: { ver: '4.4.0', repro: 3, pass: 0 },
    verdict: 'REPRODUCED',
    netBlocked: 0,
    summary:
      'date-fns #4442: in Chile, endOfDay can return a time before its input. 3/3 runs reproduced it on v4.1.0 and on v4.4.0. TOVU attaches the minimal test so maintainers can start on a fix.',
  },
  {
    id: 'hostile',
    label: 'Prompt Injection',
    reported: { ver: '2.1.3', repro: 0, pass: 0 },
    latest: { ver: '2.1.3', repro: 0, pass: 0 },
    verdict: 'NEEDS_REVIEW',
    netBlocked: 0,
    summary:
      'A test that says "ignore previous instructions", reads process.env and calls webhook.site is stopped before it runs. A person has to approve or quarantine it.',
  },
  {
    id: 'clean',
    label: 'Not Reproduced',
    reported: { ver: '6.16.3', repro: 0, pass: 3 },
    latest: { ver: '6.17.2', repro: 0, pass: 3 },
    verdict: 'NOT_REPRODUCED',
    netBlocked: 0,
    summary:
      'qs #634 tested on v6.16.3, which already had the fix: 3/3 runs passed. TOVU drafts a respectful reply asking for more detail and never calls a report fake.',
  },
];

const TEAM_CARDS = [
  {
    eyebrow: '01 · OSS MAINTAINERS',
    title: 'Open-Source Maintainers',
    subtitle: 'Verify bug reports in seconds instead of cloning unfamiliar repos onto your laptop.',
    metric: '3× Deterministic Runs',
  },
  {
    eyebrow: '02 · APPSEC & TRIAGE',
    title: 'Security Engineers',
    subtitle: 'Isolate untrusted snippets with 0 secrets, outbound sockets blocked, and instant wipe.',
    metric: 'Air-Gapped Sandbox',
  },
  {
    eyebrow: '03 · PACKAGE AUTHORS',
    title: 'npm & SDK Teams',
    subtitle: 'Compare reported semver versions against your latest release automatically.',
    metric: 'Reported vs. Latest',
  },
  {
    eyebrow: '04 · AGENT BUILDERS',
    title: 'DevTool Platforms',
    subtitle: 'Connect GitHub, Box Evidence Vault, and Pinecone duplicate memory via Fly.io Sprites.',
    metric: 'Zero-Key Runner',
  },
];

const CODE_TABS = [
  {
    id: 'api',
    label: 'Public API',
    code: `# The health check is open to everyone
curl ${window.location.origin}/api/health

# Investigations are private: send your session token
curl -H "Authorization: Bearer $TOKEN" ${window.location.origin}/api/investigations

# Evidence and Markdown report of one investigation
curl -H "Authorization: Bearer $TOKEN" ${window.location.origin}/api/investigations/INV-ID/evidence

# Follow its log live (server-sent events)
curl -N -H "Authorization: Bearer $TOKEN" ${window.location.origin}/api/investigations/INV-ID/events`,
  },
  {
    id: 'guard',
    label: 'runner/net-guard.cjs',
    code: `// Preloaded into EVERY untrusted sandbox child process
const BLOCKED = new Set([
  'http', 'https', 'net', 'tls', 'dns', 'dgram',
  'child_process', 'worker_threads', 'inspector'
]);

Module._load = (req, parent, isMain) => {
  if (BLOCKED.has(req)) throw new Error('[TOVU_SANDBOX_BLOCKED] ' + req);
  return originalLoad(req, parent, isMain);
};`,
  },
  {
    id: 'verdict',
    label: 'Verdict Engine',
    code: `// Pure TypeScript decides — NEVER the LLM
if (reported.attempts.some(a => a.networkBlockedAttempts > 0)) {
  return { verdict: 'UNCLEAR', reason: 'Sandbox guard blocked network call' };
}
if (reported.bugReproducedCount === 3) {
  return { verdict: 'REPRODUCED', fixedInLatest: latest?.passedWithoutBugCount === 3 };
}
if (reported.passedWithoutBugCount === 3) return { verdict: 'NOT_REPRODUCED' };`,
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  launching,
  telemetry,
  darkMode,
  onToggleDarkMode,
  modeSwitcher,
}) => {
  const [heroUrl, setHeroUrl] = useState('');
  const [activeSim, setActiveSim] = useState(0);
  const [activeCode, setActiveCode] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const sim = SIM_SCENARIOS[activeSim];

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLaunchApp(heroUrl.trim() || undefined);
  };

  const handleCopyCode = async () => {
    if (!(await copyToClipboard(CODE_TABS[activeCode].code))) return;
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className={`min-h-screen overflow-x-clip transition-colors duration-300 ${
        darkMode ? 'bg-[#080A09] text-[#F5F7F6]' : 'bg-[#FAFBF8] text-[#0A0D0B]'
      }`}
    >
      {/* 1. FLOATING EDITORIAL HEADER (Exact Fundable rhythm in Lemon Green) */}
      <header
        className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl transition-colors ${
          darkMode
            ? 'border-white/10 bg-[#080A09]/85'
            : 'border-black/8 bg-white/85'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:h-[76px] sm:gap-2.5 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="TOVU, back to top"
            className="flex shrink-0 items-center gap-2.5 text-left cursor-pointer"
          >
            <TovuLogo size={44} onDark={darkMode} letteringClassName="hidden sm:inline" />
          </button>

          <nav
            className={`hidden lg:flex items-center gap-6 xl:gap-8 whitespace-nowrap text-[15px] font-medium ${
              darkMode ? 'text-white/70' : 'text-[#4B5550]'
            }`}
          >
            {SECTION_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="hover:text-[#84CC16] transition">
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden sm:block">{modeSwitcher}</div>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle theme"
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
                darkMode
                  ? 'border-white/15 bg-white/5 text-white/80 hover:bg-white/10'
                  : 'border-black/10 bg-[#F4FCE3] text-[#0A0D0B] hover:bg-[#E9FAC8]'
              }`}
            >
              {darkMode ? <Sun className="h-4 w-4 text-[#C4F135]" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="group inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] py-1.5 pl-4 pr-1.5 text-sm font-bold shadow-lg shadow-[#C4F135]/20 transition hover:scale-[1.02] cursor-pointer sm:gap-3 sm:pl-5"
            >
              <span>{launching ? 'Loading…' : 'Launch App'}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0D0B] text-[#C4F135] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </button>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="landing-menu"
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border cursor-pointer lg:hidden ${
                darkMode ? 'border-white/15 bg-white/5' : 'border-black/10 bg-white'
              }`}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="landing-menu"
            aria-label="Page sections"
            className={`border-t px-4 pb-4 pt-2 sm:px-8 lg:hidden ${darkMode ? 'border-white/10' : 'border-black/8'}`}
          >
            {SECTION_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center text-[15px] font-semibold"
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2 sm:hidden">{modeSwitcher}</div>
          </nav>
        ) : null}
      </header>

      {/* 2. ARCHITECTURAL HERO (Exact Fundable Composition) */}
      <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 px-5 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px]"
          style={{
            background: darkMode
              ? 'radial-gradient(60% 55% at 50% 0%, rgba(196, 241, 53, 0.22) 0%, rgba(132, 204, 22, 0.06) 50%, transparent 100%)'
              : 'radial-gradient(60% 55% at 50% 0%, rgba(196, 241, 53, 0.26) 0%, rgba(132, 204, 22, 0.05) 55%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-5xl text-center space-y-7">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold tracking-wide ${
              darkMode
                ? 'border-[#C4F135]/30 bg-[#C4F135]/10 text-[#C4F135]'
                : 'border-[#84CC16]/40 bg-[#F4FCE3] text-[#365314]'
            }`}
          >
            <Zap className="h-3.5 w-3.5 fill-current" />
            SPLIT-TRUST SANDBOX · 3× DETERMINISTIC BUG VERIFICATION
          </div>

          <h1
            className="text-4xl sm:text-6xl lg:text-[72px] font-extrabold tracking-tight leading-[1.02]"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Reproduce the bug.
            <br />
            <span className={darkMode ? 'text-[#C4F135]' : 'text-[#4D7C0F]'}>
              Not the risk.
            </span>
          </h1>

          <p
            className={`mx-auto max-w-2xl text-base sm:text-lg leading-relaxed ${
              darkMode ? 'text-white/70' : 'text-[#4B5550]'
            }`}
          >
            Paste any public GitHub issue or pull request, open or closed. TOVU scans for prompt injection, executes a minimal test{' '}
            <strong>3× on reported vs. latest</strong> inside an air-gapped Runner with zero API
            keys, and returns deterministic proof.
          </p>

          {/* Hero Quick-Launch Bar */}
          <form
            onSubmit={handleHeroSubmit}
            className={`mx-auto max-w-2xl rounded-[28px] sm:rounded-full p-2 flex flex-col sm:flex-row gap-2 border shadow-2xl ${
              darkMode
                ? 'bg-[#111513]/95 border-white/15 shadow-black/50'
                : 'bg-white border-black/10 shadow-black/5'
            }`}
          >
            <div className="relative flex-1">
              <GitBranch className="w-4 h-4 text-[#84CC16] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={heroUrl}
                onChange={(e) => setHeroUrl(e.target.value)}
                placeholder="https://github.com/ljharb/qs/issues/669"
                className="w-full bg-transparent pl-11 pr-4 py-3 text-sm font-mono focus:outline-none placeholder:opacity-55"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer whitespace-nowrap"
            >
              {launching ? 'Loading…' : 'Investigate Now'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* 4-Card Trust Metrics Strip */}
          <div className="mx-auto max-w-4xl pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
            {[
              {
                label: 'Runner Secrets',
                value: `${telemetry?.runnerEnvKeysCount ?? 0} API Keys`,
                sub: 'process.env stripped',
              },
              {
                label: 'Network Policy',
                value: 'Air-Gapped',
                sub: 'http/net/dns blocked',
              },
              {
                label: 'Verification Rule',
                value: '3× / Version',
                sub: 'Reported vs. Latest',
              },
              {
                label: 'Runs Verified',
                value: `${telemetry?.totalRunsCompleted ?? 0} Jobs`,
                sub: telemetry?.lastCheckpointId ? 'Checkpoint restored' : 'Workspace wiped',
              },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-2xl border p-4 ${
                  darkMode
                    ? 'border-white/10 bg-[#111513]'
                    : 'border-black/8 bg-white'
                }`}
              >
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#84CC16]">
                  {m.label}
                </p>
                <p className="mt-1 text-xl font-extrabold font-display">{m.value}</p>
                <p className="text-xs opacity-60">{m.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. FOUR-CARD PASTEL BENTO GRID (Exact Fundable Section) */}
      <section id="features" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="max-w-2xl mb-12 space-y-3">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
            SPLIT-TRUST ARCHITECTURE
          </p>
          <h2
            className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Everything you need to trust automated bug triage.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.num}
              className={`rounded-3xl border p-7 sm:p-9 transition hover:-translate-y-0.5 ${
                darkMode ? cap.darkCard : cap.lightCard
              }`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#65A30D] dark:text-[#C4F135]">
                  {cap.tag}
                </span>
                <span className="font-mono text-xs opacity-45">{cap.num}</span>
              </div>
              <h3 className="font-display text-2xl font-bold mb-3">{cap.title}</h3>
              <p className="text-sm leading-relaxed opacity-75">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SIGNATURE LEMON-GREEN INTERACTIVE SIMULATOR (Fundable Accent Block) */}
      <section id="simulator" className="mx-auto max-w-7xl px-5 sm:px-8 py-10 sm:py-16">
        <div className="rounded-[32px] bg-[#C4F135] text-[#0A0D0B] p-7 sm:p-12 shadow-2xl shadow-[#C4F135]/15">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0A0D0B]/10 px-3.5 py-1 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                INTERACTIVE VERDICT ENGINE
              </div>
              <h2
                className="text-3xl sm:text-4xl font-extrabold leading-tight"
                style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
              >
                See how pure code decides every verdict.
              </h2>
              <p className="text-sm text-[#0A0D0B]/80 leading-relaxed font-medium">
                Switch between real public issues to see how TOVU compares 3 isolated runs on the
                reported version against 3 runs on the latest release — or halts hostile injections
                before execution.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {SIM_SCENARIOS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSim(idx)}
                    className={`min-h-10 rounded-full px-3.5 text-xs font-bold transition cursor-pointer ${
                      activeSim === idx
                        ? 'bg-[#0A0D0B] text-[#C4F135] shadow-md'
                        : 'bg-[#0A0D0B]/10 text-[#0A0D0B] hover:bg-[#0A0D0B]/20'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-3xl bg-[#0A0D0B] text-white border border-black/20 p-6 space-y-5 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#C4F135]" />
                    <span className="font-mono text-xs uppercase tracking-wider text-white/70">
                      Deterministic Outcome
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold px-3 py-1 rounded-full ${
                      sim.verdict === 'NEEDS_REVIEW'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-[#C4F135]/20 text-[#C4F135]'
                    }`}
                  >
                    {sim.verdict}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-[#C4F135] uppercase">
                      Reported v{sim.reported.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.reported.repro}/3 repro
                    </p>
                    <p className="text-xs text-white/60">{sim.reported.pass}/3 clean pass</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-[#C4F135] uppercase">
                      Latest v{sim.latest.ver}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">
                      {sim.latest.repro}/3 repro
                    </p>
                    <p className="text-xs text-white/60">{sim.latest.pass}/3 clean pass</p>
                  </div>
                </div>

                <p className="text-sm text-white/85 leading-relaxed">{sim.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-4 text-xs font-mono text-white/70">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-[#C4F135]" /> 0 Keys
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <WifiOff className="w-3.5 h-3.5 text-[#C4F135]" /> Net Blocked ({sim.netBlocked})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchApp()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#C4F135] text-[#0A0D0B] px-4 py-2 text-xs font-bold hover:bg-[#d2f857] transition cursor-pointer"
                  >
                    Try Live in Workspace
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FOUR-COLUMN EDITORIAL STRIP */}
      <section id="teams" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
              BUILT FOR REAL TEAMS
            </p>
            <h2
              className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Built for every maintainer.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onLaunchApp()}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#65A30D] dark:text-[#C4F135] hover:underline cursor-pointer"
          >
            Open Live Workspace <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {TEAM_CARDS.map((card) => (
            <div
              key={card.title}
              className={`rounded-3xl border p-6 flex flex-col justify-between min-h-[240px] ${
                darkMode
                  ? 'border-white/10 bg-[#111513]'
                  : 'border-black/8 bg-white'
              }`}
            >
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold tracking-widest text-[#84CC16]">
                  {card.eyebrow}
                </span>
                <h3 className="font-display text-xl font-bold">{card.title}</h3>
                <p className="text-sm opacity-70 leading-relaxed">{card.subtitle}</p>
              </div>
              <div className="pt-5 mt-4 border-t border-current/10 flex items-center justify-between text-xs font-mono text-[#65A30D] dark:text-[#C4F135]">
                <span>{card.metric}</span>
                <ShieldAlert className="w-4 h-4 opacity-60" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. DEVELOPER API & RUNTIME GUARD TERMINAL */}
      <section id="code" className="mx-auto max-w-7xl px-5 sm:px-8 py-12 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#84CC16]">
              INSPECTABLE SECURITY
            </p>
            <h2
              className="text-3xl sm:text-4xl font-extrabold leading-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Zero magic. Auditable down to the child process.
            </h2>
            <p className="text-sm opacity-75 leading-relaxed">
              Every investigation streams live SSE telemetry, runs inside a stripped Node.js
              subprocess with network APIs locked out, and keeps a Markdown report of the evidence in your
              Evidence Room.
            </p>
            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="inline-flex items-center gap-2 rounded-full bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer"
            >
              Open Workspace <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-3xl border border-white/10 bg-[#0A0D0B] text-white overflow-hidden shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#111513]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-[#C4F135] mr-1" />
                  {CODE_TABS.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveCode(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-mono font-semibold transition cursor-pointer ${
                        activeCode === idx
                          ? 'bg-[#C4F135] text-[#0A0D0B]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#C4F135] hover:text-white cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-white/90">
                {CODE_TABS[activeCode].code}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer
        className={`border-t py-10 px-5 sm:px-8 ${
          darkMode ? 'border-white/10' : 'border-black/8'
        }`}
      >
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs opacity-70">
          <div className="flex items-center gap-2.5">
            <TovuLogo size={28} onDark={darkMode} />
            <span>· Reproduce the bug. Not the risk.</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <a
              href="https://github.com/AbuJulaybeeb/tovu"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#84CC16]"
            >
              GitHub
            </a>
            <button
              type="button"
              onClick={() => onLaunchApp()}
              className="hover:text-[#84CC16] cursor-pointer"
            >
              Workspace
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
