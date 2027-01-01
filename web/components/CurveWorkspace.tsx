import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Globe,
  Info,
  Menu,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import { EventStream } from '../event-stream.js';
import type {
  Investigation,
  InvestigationEvent,
  SandboxTelemetry,
  VersionRunSummary,
} from '../../shared/types.js';
import { TovuLogo } from './TovuLogo.js';
import { AccountButton, authedFetch } from '../auth.js';
import { downloadReport, exportToBox, reviewInvestigation } from '../actions.js';
import { VerdictBadge } from './VerdictBadge.js';
import { DesktopSidebar, MobileSidebar, type CurveSection, type SidebarProps } from './workspace/Sidebar.js';
import { copyToClipboard, scrollToEnd } from './workspace/helpers.js';
import { showVersion, sidesOf } from '../../shared/labels.js';
import { DEMO_PRESETS, type DemoPreset } from '../../shared/presets.js';

const TelemetryPage = lazy(() =>
  import('./workspace/TelemetryPage.js').then((m) => ({ default: m.TelemetryPage }))
);
const EvidenceRoomPage = lazy(() =>
  import('./workspace/EvidenceRoomPage.js').then((m) => ({ default: m.EvidenceRoomPage }))
);
const ConnectorsPage = lazy(() =>
  import('./workspace/ConnectorsPage.js').then((m) => ({ default: m.ConnectorsPage }))
);
const ReportsPage = lazy(() =>
  import('./workspace/ReportsPage.js').then((m) => ({ default: m.ReportsPage }))
);

interface CurveWorkspaceProps {
  /** The open page, which App.tsx keeps in the address bar. */
  section: CurveSection;
  onSection: (section: CurveSection) => void;
  onBackToLanding: () => void;
  telemetry: SandboxTelemetry | null;
  investigations: Investigation[];
  setInvestigations: React.Dispatch<React.SetStateAction<Investigation[]>>;
  onRefresh: () => Promise<void>;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  initialIssueUrl?: string;
  /** Mode switcher node owned by App.tsx (1998 Holiday / Modern Curve). */
  modeSwitcher?: React.ReactNode;
  /** The same switcher drawn for the sidebar, which is dark in both themes. */
  sidebarModeSwitcher: React.ReactNode;
  onHolidayMode: () => void;
}

type RunResult = 'bug' | 'pass' | 'error';
const RUN_RESULT: Record<RunResult, { label: string; color: string }> = {
  bug: { label: 'Bug reproduced', color: 'bg-emerald-600' },
  pass: { label: 'Clean pass', color: 'bg-blue-600/80' },
  error: { label: 'Blocked or failed', color: 'bg-amber-500' },
};

/** What a connector is really doing: using its Fly.io connection, a direct key, or a built-in fallback. */
function connectorRow(name: string, mode: string | undefined, fallback: string) {
  if (!mode) return { name, status: 'Unknown', ok: false, meta: 'offline' };
  const live = mode === 'connector' || mode === 'token' || mode === 'api-key';
  return { name, status: live ? 'Connected' : 'Built-in', ok: live, meta: live ? mode : fallback };
}

function VersionMatrixCard({
  label,
  summary,
  darkMode,
}: {
  label: string;
  summary: VersionRunSummary;
  darkMode: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-3.5 ${
        darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8'
      }`}
    >
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135]">
            {label}
          </span>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135]">
            {showVersion(summary.version)}
          </span>
        </div>
        <span className="text-[11px] font-mono opacity-65">
          {summary.bugReproducedCount}/{summary.totalRuns} repro · {summary.passedWithoutBugCount}/
          {summary.totalRuns} pass
        </span>
      </div>
      <div className="space-y-1.5">
        {summary.attempts.map((a) => (
          <div
            key={`${summary.version}-${a.attempt}`}
            className={`rounded-lg border p-2 text-xs ${
              darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold">Run #{a.attempt}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    a.networkBlockedAttempts > 0
                      ? 'bg-rose-500/15 text-rose-500'
                      : a.matchedBugSignature
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400'
                        : a.exitCode === 0
                          ? 'bg-[#C4F135]/25 text-[#365314] dark:text-[#C4F135]'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-400'
                  }`}
                >
                  {a.networkBlockedAttempts > 0
                    ? `Blocked (${a.networkBlockedAttempts})`
                    : a.matchedBugSignature
                      ? 'Reproduced'
                      : a.exitCode === 0
                        ? 'Clean Pass'
                        : a.errorType || `Exit ${a.exitCode}`}
                </span>
              </div>
              <span className="font-mono text-[11px] opacity-60">
                exit {a.exitCode ?? 'KILL'} · {a.durationMs}ms
              </span>
            </div>
            {(a.stdout || a.stderr) && (
              <pre className="mt-1.5 p-2 rounded bg-black/85 text-[#E8F5E9] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-words max-h-24">
                {[a.stdout, a.stderr].filter(Boolean).join('\n')}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export const CurveWorkspace: React.FC<CurveWorkspaceProps> = ({
  section,
  onSection: setSection,
  onBackToLanding,
  telemetry,
  investigations,
  setInvestigations,
  onRefresh,
  darkMode,
  onToggleDarkMode,
  initialIssueUrl,
  modeSwitcher,
  sidebarModeSwitcher,
  onHolidayMode,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(investigations[0]?.id ?? null);
  const [events, setEvents] = useState<InvestigationEvent[]>([]);

  // Investigation submission form
  const [issueUrl, setIssueUrl] = useState(initialIssueUrl || '');
  const [showOverrides, setShowOverrides] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [reportedVersion, setReportedVersion] = useState('');
  const [customTestCode, setCustomTestCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedReplyId, setCopiedReplyId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const terminalRef = useRef<HTMLDivElement | null>(null);

  // Open the newest investigation once the list first arrives; after that the visitor decides.
  const autoExpanded = useRef(expandedId !== null);
  useEffect(() => {
    if (autoExpanded.current || investigations.length === 0) return;
    autoExpanded.current = true;
    setExpandedId(investigations[0].id);
  }, [investigations]);

  // Live SSE for currently expanded investigation (only on Overview so TelemetryPage owns its own stream)
  useEffect(() => {
    if (section !== 'overview' || !expandedId) {
      setEvents([]);
      return;
    }
    setEvents([]);
    const es = new EventStream(`/api/investigations/${encodeURIComponent(expandedId)}/events`);
    es.addEventListener('log', (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as InvestigationEvent;
        setEvents((prev) => (prev.some((x) => x.id === evt.id) ? prev : [...prev, evt]));
      } catch {
        // Ignore malformed SSE frames
      }
    });
    es.addEventListener('state', (e) => {
      try {
        const updated = JSON.parse((e as MessageEvent).data) as Investigation;
        setInvestigations((prev) => {
          const exists = prev.some((i) => i.id === updated.id);
          return exists ? prev.map((i) => (i.id === updated.id ? updated : i)) : [updated, ...prev];
        });
      } catch {
        // Ignore malformed SSE frames
      }
    });
    return () => es.close();
  }, [section, expandedId, setInvestigations]);

  useEffect(() => {
    scrollToEnd(terminalRef.current);
  }, [events]);

  const stats = useMemo(() => {
    const total = investigations.length;
    const reproduced = investigations.filter((i) => i.verdict === 'REPRODUCED').length;
    const flagged = investigations.filter((i) => i.securityFlags.length > 0).length;
    const cleaned = investigations.filter((i) => i.cleanupStatus === 'CONFIRMED').length;
    const totalRuns = investigations.reduce(
      (sum, i) => sum + (i.reportedRuns?.totalRuns || 0) + (i.latestRuns?.totalRuns || 0),
      0
    );
    // Only reports whose code ran, or that a reviewer quarantined, have anything to clean up.
    const finished = investigations.filter((i) => i.reportedRuns || i.cleanupStatus !== 'PENDING').length;
    const cleanupRate = finished > 0 ? Math.round((cleaned / finished) * 100) : null;
    return { total, reproduced, flagged, totalRuns, cleanupRate };
  }, [investigations]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!issueUrl.trim()) {
      setFormError('Paste the link of a public GitHub issue or pull request to start.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authedFetch('/api/investigations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issueUrl: issueUrl.trim(),
          packageName: packageName.trim() || undefined,
          reportedVersion: reportedVersion.trim() || undefined,
          customTestCode: customTestCode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Failed to start investigation');
        return;
      }
      const created = data as Investigation;
      setInvestigations((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      setExpandedId(created.id);
      setSection('overview');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Network error contacting Coordinator');
    } finally {
      setSubmitting(false);
    }
  };

  /** Runs an action on one investigation and shows its error beside that investigation. */
  const act = async (inv: Investigation, action: () => Promise<Investigation | void>) => {
    setActionError(null);
    try {
      const updated = await action();
      if (updated) setInvestigations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch (err) {
      setActionError({ id: inv.id, message: err instanceof Error ? err.message : 'Something went wrong. Try again.' });
    }
  };

  const handleApproval = async (inv: Investigation, action: 'approve' | 'quarantine') => {
    setActionBusy(true);
    await act(inv, () => reviewInvestigation(inv.id, action));
    setActionBusy(false);
  };

  const handleBoxExport = async (inv: Investigation) => {
    setExportingId(inv.id);
    await act(inv, () => exportToBox(inv.id));
    setExportingId(null);
  };

  const handleDownloadMarkdown = (inv: Investigation) => act(inv, () => downloadReport(inv.id));

  const refresh = async () => {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  };

  const applyPreset = (preset: DemoPreset) => {
    setIssueUrl(preset.issueUrl);
    setPackageName(preset.packageName);
    setReportedVersion(preset.reportedVersion);
    setCustomTestCode(preset.customTestCode);
    setShowOverrides(true);
    setFormError(null);
  };

  const mainBg = darkMode ? 'bg-[#0B0E0C] text-[#F5F7F6]' : 'bg-[#F5F6F7] text-[#0A0D0B]';
  const cardBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';
  const mutedText = darkMode ? 'text-[#98A39D]' : 'text-[#5C6661]';

  const goToSection = useCallback((next: CurveSection) => {
    setSection(next);
    window.scrollTo({ top: 0 });
  }, []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  const sidebar: SidebarProps = {
    section,
    onSection: goToSection,
    awaitingReview: investigations.filter((i) => i.status === 'NEEDS_REVIEW').length,
    onBackToLanding,
    onHolidayMode,
    modeSwitcher: sidebarModeSwitcher,
    telemetry,
    darkMode,
    onToggleDarkMode,
  };

  const perDay = useMemo(() => {
    const days = Array.from({ length: 12 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (11 - i));
      return { key: date.toDateString(), day: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), count: 0 };
    });
    for (const inv of investigations) {
      const day = days.find((d) => d.key === new Date(inv.createdAt).toDateString());
      if (day) day.count += 1;
    }
    return days;
  }, [investigations]);
  const busiestDay = Math.max(1, ...perDay.map((d) => d.count));

  const recentRuns = useMemo(
    () =>
      investigations
        .flatMap((i) => [...(i.latestRuns?.attempts ?? []), ...(i.reportedRuns?.attempts ?? [])])
        .slice(0, 18)
        .map((a): RunResult => (a.matchedBugSignature ? 'bug' : a.exitCode === 0 && !a.timedOut && a.networkBlockedAttempts === 0 ? 'pass' : 'error')),
    [investigations]
  );

  // Activity pulse matrix derived from real investigations
  const pulseCells = useMemo(() => {
    const cells = new Array<number>(56).fill(0);
    investigations.slice(0, 56).forEach((inv, idx) => {
      cells[55 - idx] =
        inv.verdict === 'REPRODUCED'
          ? 3
          : inv.verdict === 'NOT_REPRODUCED'
            ? 2
            : inv.securityFlags.length > 0
              ? 4
              : 1;
    });
    return cells;
  }, [investigations]);

  return (
    <div className={`min-h-screen flex ${mainBg}`}>
      <DesktopSidebar {...sidebar} />
      <MobileSidebar {...sidebar} open={mobileMenuOpen} onClose={closeMobileMenu} />

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* MOBILE TOP BAR */}
        <header
          className={`lg:hidden sticky top-0 z-30 h-14 px-4 border-b flex items-center justify-between ${
            darkMode ? 'bg-[#090B0A] border-white/10 text-white' : 'bg-white border-black/8'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="-ml-2 flex h-10 w-10 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
              aria-controls="workspace-menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <TovuLogo size={30} onDark={darkMode} />
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">{modeSwitcher}</div>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Use the light theme' : 'Use the dark theme'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-current/15 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#C4F135]" /> : <Moon className="w-4 h-4" />}
            </button>
            <AccountButton className="min-h-10 rounded-lg bg-[#C4F135] px-3 text-xs font-bold text-[#0A0D0B] cursor-pointer whitespace-nowrap" />
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto space-y-6">
          <Suspense fallback={<div className={`text-xs font-mono p-4 ${mutedText}`}>Loading view…</div>}>
            {section === 'telemetry' && (
              <TelemetryPage
                telemetry={telemetry}
                investigations={investigations}
                setInvestigations={setInvestigations}
                onRefresh={onRefresh}
                darkMode={darkMode}
                initialInvestigationId={expandedId}
              />
            )}

            {section === 'evidence' && (
              <EvidenceRoomPage
                investigations={investigations}
                setInvestigations={setInvestigations}
                darkMode={darkMode}
                initialInvestigationId={expandedId}
              />
            )}

            {section === 'integrations' && (
              <ConnectorsPage
                telemetry={telemetry}
                onRefresh={onRefresh}
                darkMode={darkMode}
              />
            )}

            {section === 'reports' && (
              <ReportsPage
                investigations={investigations}
                setInvestigations={setInvestigations}
                darkMode={darkMode}
              />
            )}
          </Suspense>

          {section === 'overview' && (
          <>
          {/* TOP HERO BANNER CARD (Exact Curve "Your workspace, at a glance." style) */}
          <section className="curve-banner-glow rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden border border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs text-white/70">
                  <Globe className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Workspace overview</span>
                </div>
                <h1
                  className="text-2xl sm:text-4xl font-extrabold tracking-tight"
                  style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                >
                  Your workspace, at a glance.
                </h1>
                <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                  Investigate GitHub bug reports, enforce prompt-injection gates, and verify 3×
                  reported vs. latest runs inside an air-gapped Runner.
                </p>
              </div>

              {/* Right Radial Gauge + Lemon Green Notification Button (Exact Curve signature) */}
              <div className="flex items-center gap-5 self-start sm:self-center">
                <div className="text-center">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-white/60">
                    Cleanup Rate
                  </p>
                  <div className="mt-1 relative w-24 h-16 flex items-end justify-center">
                    <div className="absolute inset-x-1 top-1 h-20 rounded-t-full border-t-2 border-x-2 border-dashed border-white/25" />
                    <span className="font-mono text-3xl font-extrabold tracking-tight text-white">
                      {stats.cleanupRate ?? '—'}
                      {stats.cleanupRate === null ? null : <span className="text-sm text-[#C4F135]">%</span>}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void refresh()}
                  disabled={refreshing}
                  aria-label="Refresh the workspace"
                  title="Refresh the workspace"
                  className="w-11 h-11 rounded-xl bg-[#C4F135] hover:bg-[#d2f857] text-[#0A0D0B] flex items-center justify-center shadow-lg shadow-[#C4F135]/25 transition cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </section>

          {/* LIVE GITHUB ISSUE SUBMISSION BAR */}
          <form onSubmit={handleSubmit} className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div
                className={`relative flex-1 rounded-xl border ${
                  darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F5F6F7] border-black/10'
                }`}
              >
                <GitBranch className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={issueUrl}
                  onChange={(e) => setIssueUrl(e.target.value)}
                  placeholder="GitHub issue or pull request (https://github.com/ljharb/qs/issues/669)"
                  className="w-full bg-transparent pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-mono focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#C4F135] hover:bg-[#d2f857] disabled:opacity-50 text-[#0A0D0B] text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Running 3× Sandbox...
                  </>
                ) : (
                  <>
                    Run Reproduction
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] font-medium mr-1 ${mutedText}`}>Live presets:</span>
                {DEMO_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                      darkMode
                        ? 'border-white/10 bg-white/5 hover:border-[#C4F135]/50'
                        : 'border-black/10 bg-[#F5F6F7] hover:bg-[#F4FCE3]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowOverrides((s) => !s)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#65A30D] dark:text-[#C4F135] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {showOverrides ? 'Hide overrides' : 'Package / Test overrides'}
              </button>
            </div>

            {showOverrides && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-current/10">
                <input
                  type="text"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="npm package (e.g. semver)"
                  className={`px-3 py-2 rounded-lg border text-xs font-mono bg-transparent focus:outline-none ${
                    darkMode ? 'border-white/15' : 'border-black/15'
                  }`}
                />
                <input
                  type="text"
                  value={reportedVersion}
                  onChange={(e) => setReportedVersion(e.target.value)}
                  placeholder="Reported version (e.g. 7.5.1)"
                  className={`px-3 py-2 rounded-lg border text-xs font-mono bg-transparent focus:outline-none ${
                    darkMode ? 'border-white/15' : 'border-black/15'
                  }`}
                />
                <textarea
                  rows={3}
                  value={customTestCode}
                  onChange={(e) => setCustomTestCode(e.target.value)}
                  placeholder="Optional minimal JS reproduction test..."
                  className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-mono bg-transparent focus:outline-none ${
                    darkMode ? 'border-white/15' : 'border-black/15'
                  }`}
                />
              </div>
            )}

            {formError && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-500">
                {formError}
              </div>
            )}
          </form>

          {/* SECTION HEADER: Performance */}
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2">
              Performance
              <span className={`text-xs font-normal ${mutedText}`}>· Live SQLite & Runner</span>
            </h2>
            <span
              className={`text-xs font-mono px-2.5 py-1 rounded-lg border ${cardBg}`}
            >
              3× per version
            </span>
          </div>

          {/* 4-COLUMN CURVE CORNER-BRACKET KPI GRID */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: Investigations */}
            <div className={`curve-bracket-card rounded-xl border p-4 space-y-3 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
                    <Code2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-bold">Investigations</span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                  {perDay[perDay.length - 1].count} today
                </span>
              </div>
              <div>
                <p className="text-3xl font-extrabold font-display">{stats.total}</p>
                <p className={`text-[11px] ${mutedText}`}>GitHub issues checked · bars show the last 12 days</p>
              </div>
              <div className="flex items-end gap-1 h-8 pt-1">
                {perDay.map(({ day, count }, i) => (
                  <span
                    key={day}
                    title={`${day}: ${count}`}
                    style={{ height: `${Math.max(8, (count / busiestDay) * 100)}%` }}
                    className={`flex-1 rounded-xs ${
                      count === 0 ? 'bg-current/10' : i === perDay.length - 1 ? 'bg-[#84CC16]' : 'bg-emerald-500/60'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* KPI 2: Isolated Runs */}
            <div className={`curve-bracket-card rounded-xl border p-4 space-y-3 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Terminal className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-bold">Isolated runs</span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                  {stats.reproduced} repro
                </span>
              </div>
              <div>
                <p className="text-3xl font-extrabold font-display">{stats.totalRuns}</p>
                <p className={`text-[11px] ${mutedText}`}>Sandboxed test runs · bars show the latest 18</p>
              </div>
              <div className="flex items-end gap-1 h-8 pt-1">
                {Array.from({ length: 18 }, (_, i) => recentRuns[i]).map((run, i) => (
                  <span
                    key={i}
                    title={run ? RUN_RESULT[run].label : undefined}
                    className={`flex-1 h-5 rounded-xs ${run ? RUN_RESULT[run].color : 'bg-current/10'}`}
                  />
                ))}
              </div>
            </div>

            {/* KPI 3: Security Gate */}
            <div className={`curve-bracket-card rounded-xl border p-4 space-y-3 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-bold">Security gate</span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#0A0D0B] text-[#C4F135]">
                  {sidebar.awaitingReview} waiting
                </span>
              </div>
              <div>
                <p className="text-3xl font-extrabold font-display">{stats.flagged}</p>
                <p className={`text-[11px] ${mutedText}`}>Prompt-injection & exfil flags</p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-600 dark:text-[#C4F135] pt-2">
                <WifiOff className="w-3.5 h-3.5" />
                <span>{telemetry?.runnerNetworkBlocked ? 'Runner network blocked' : telemetry ? 'Runner network unverified' : 'Checking the Runner…'}</span>
              </div>
            </div>

            {/* KPI 4: Activity Pulse (Exact Curve dot-matrix grid!) */}
            <div className={`curve-bracket-card rounded-xl border p-4 space-y-2.5 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
                    <Activity className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-bold">Sandbox pulse</span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                  {stats.cleanupRate === null ? 'No runs yet' : `${stats.cleanupRate}% clean`}
                </span>
              </div>
              <div className="grid grid-cols-14 gap-1 pt-1">
                {pulseCells.map((lvl, idx) => (
                  <span
                    key={idx}
                    className={`aspect-square rounded-[2px] ${
                      lvl === 4
                        ? 'bg-rose-500'
                        : lvl === 3
                          ? 'bg-emerald-600'
                          : lvl === 2
                            ? 'bg-[#84CC16]'
                            : lvl === 1
                              ? 'bg-[#C4F135]/60'
                              : darkMode
                                ? 'bg-white/10'
                                : 'bg-black/8'
                    }`}
                  />
                ))}
              </div>
              <div className={`flex items-center justify-between text-[10px] ${mutedText}`}>
                <span>Oldest</span>
                <span>Newest</span>
              </div>
            </div>
          </section>

          {/* 2-COLUMN BOTTOM ACTIVITY SPLIT (Exact Curve "Website activity" + "Endpoint activity") */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Investigations Activity (Expandable rows!) */}
            <div className={`xl:col-span-7 rounded-2xl border overflow-hidden ${cardBg}`}>
              <div className="px-5 py-4 border-b border-current/8 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">Investigations activity</h3>
                  <p className={`text-xs ${mutedText}`}>
                    Click any row to inspect 3-run evidence, security flags, and maintainer reply.
                  </p>
                </div>
                <span className={`text-xs font-mono ${mutedText}`}>{investigations.length} rows</span>
              </div>

              {investigations.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <ShieldCheck className="w-7 h-7 text-[#84CC16] mx-auto" />
                  <p className="text-sm font-bold">No investigations yet</p>
                  <p className={`text-xs ${mutedText}`}>
                    Paste the link of a GitHub issue or pull request above or click a live preset to run your first sandbox
                    verification.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-current/8">
                  {investigations.map((inv) => {
                    const isOpen = expandedId === inv.id;
                    return (
                      <div key={inv.id}>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : inv.id)}
                          className={`w-full px-5 py-3.5 text-left flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition cursor-pointer ${
                            darkMode ? 'hover:bg-white/5' : 'hover:bg-[#F5F6F7]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <FileText className={`w-4 h-4 shrink-0 ${mutedText}`} />
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold truncate">
                                {inv.issueTitle}
                              </p>
                              <p className={`text-[11px] font-mono truncate ${mutedText}`}>
                                {inv.id} · {inv.repository}#{inv.issueNumber}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <VerdictBadge verdict={inv.verdict} status={inv.status} />
                            <span className={`hidden sm:inline font-mono text-xs ${mutedText}`}>
                              {inv.reportedVersion ? showVersion(inv.reportedVersion) : '—'}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 opacity-60" />
                            ) : (
                              <ChevronDown className="w-4 h-4 opacity-60" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div
                            className={`px-5 pb-5 pt-3 border-t border-current/8 space-y-4 ${
                              darkMode ? 'bg-[#0B0E0C]/60' : 'bg-[#FAFBFB]'
                            }`}
                          >
                            {/* Verdict Reason + Cleanup */}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <p className="min-w-0 break-words leading-relaxed font-medium">{inv.verdictReason}</p>
                              {inv.cleanupCheckpointId && (
                                <span className="font-mono text-[11px] text-emerald-600 dark:text-[#C4F135]">
                                  ✓ Wiped ({inv.cleanupCheckpointId})
                                </span>
                              )}
                            </div>

                            {actionError?.id === inv.id && (
                              <p role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-500">
                                {actionError.message}
                              </p>
                            )}

                            {/* Security Gate Approval */}
                            {inv.status === 'NEEDS_REVIEW' && (
                              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 space-y-2.5">
                                <p className="text-xs font-bold text-rose-500">
                                  Security Gate Triggered ({inv.securityFlags.length} flags)
                                </p>
                                {inv.securityFlags.map((f) => (
                                  <div
                                    key={`${f.id}-${f.pattern}`}
                                    className="text-[11px] font-mono break-words bg-black/80 text-rose-200 p-2 rounded-lg"
                                  >
                                    [{f.severity}] {f.category}: {f.snippet}
                                  </div>
                                ))}
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    disabled={actionBusy}
                                    onClick={() => void handleApproval(inv, 'approve')}
                                    className="px-3 py-1.5 rounded-lg bg-[#C4F135] text-[#0A0D0B] text-xs font-bold cursor-pointer"
                                  >
                                    Approve Air-Gapped Run
                                  </button>
                                  <button
                                    disabled={actionBusy}
                                    onClick={() => void handleApproval(inv, 'quarantine')}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                                  >
                                    Quarantine
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* 3-Run Reported vs Latest */}
                            {(inv.reportedRuns || inv.latestRuns) && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {inv.reportedRuns && (
                                  <VersionMatrixCard label={sidesOf(inv).before} summary={inv.reportedRuns} darkMode={darkMode} />
                                )}
                                {inv.latestRuns && (
                                  <VersionMatrixCard label={sidesOf(inv).after} summary={inv.latestRuns} darkMode={darkMode} />
                                )}
                              </div>
                            )}

                            {/* Generated Test + Reply + Export */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {inv.generatedTest && (
                                <div className="space-y-1.5">
                                  <p className="text-[11px] font-mono uppercase text-[#65A30D] dark:text-[#C4F135] flex items-center gap-1">
                                    <FileCode2 className="w-3.5 h-3.5" /> Minimal JS Test
                                  </p>
                                  <pre className="p-2.5 rounded-lg bg-[#0A0D0B] text-white/90 text-[11px] font-mono overflow-auto max-h-40 whitespace-pre-wrap break-words">
                                    {inv.generatedTest}
                                  </pre>
                                </div>
                              )}
                              <div className="space-y-2 flex flex-col justify-between">
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <p className="text-[11px] font-mono uppercase text-[#65A30D] dark:text-[#C4F135]">
                                      Maintainer Reply
                                    </p>
                                    {inv.suggestedReply && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void act(inv, async () => {
                                            if (!(await copyToClipboard(inv.suggestedReply))) {
                                              throw new Error('This browser did not allow copying. Select the text instead.');
                                            }
                                            setCopiedReplyId(inv.id);
                                            setTimeout(() => setCopiedReplyId(null), 1600);
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#65A30D] dark:text-[#C4F135] cursor-pointer"
                                      >
                                        {copiedReplyId === inv.id ? (
                                          <Check className="w-3 h-3" />
                                        ) : (
                                          <Copy className="w-3 h-3" />
                                        )}
                                        {copiedReplyId === inv.id ? 'Copied' : 'Copy'}
                                      </button>
                                    )}
                                  </div>
                                  <pre
                                    className={`p-2.5 rounded-lg text-xs font-sans whitespace-pre-wrap leading-relaxed ${
                                      darkMode ? 'bg-[#121614]' : 'bg-white border border-black/8'
                                    }`}
                                  >
                                    {inv.suggestedReply || (inv.status === 'NEEDS_REVIEW' ? 'Written after a reviewer decides.' : inv.durationMs === null ? 'Not ready yet.' : 'No reply was drafted.')}
                                  </pre>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    disabled={exportingId === inv.id}
                                    onClick={() => void handleBoxExport(inv)}
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0A0D0B] text-[#C4F135] text-xs font-bold cursor-pointer"
                                  >
                                    <UploadCloud className="w-3.5 h-3.5" />
                                    {inv.boxExport
                                      ? `Box: ${inv.boxExport.folder}`
                                      : exportingId === inv.id
                                        ? 'Exporting...'
                                        : 'Export to Box'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadMarkdown(inv)}
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-current/15 text-xs font-bold cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    .md
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT: Endpoint & Sandbox Activity (Exact Curve right-hand panel!) */}
            <div className="xl:col-span-5 space-y-5">
              <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
                <div className="px-5 py-4 border-b border-current/8 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold">Sandbox & connector activity</h3>
                    <p className={`text-xs ${mutedText}`}>
                      Split-trust boundary & active Sprites connector status.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    disabled={refreshing}
                    className="text-xs font-semibold text-[#65A30D] dark:text-[#C4F135] inline-flex items-center gap-1 cursor-pointer"
                  >
                    Refresh <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="divide-y divide-current/8 text-xs">
                  {[
                    {
                      name: 'Air-Gapped Runner',
                      status: telemetry?.runnerOnline ? 'Online' : 'Offline',
                      ok: Boolean(telemetry?.runnerOnline),
                      meta: telemetry ? `${telemetry.runnerEnvKeysCount} keys` : 'offline',
                    },
                    connectorRow('GitHub Connector', telemetry?.connectors.github, 'public API'),
                    connectorRow('AI Test Synthesizer', telemetry?.connectors.ai, 'code-block parser'),
                    connectorRow('Box Evidence Vault', telemetry?.connectors.box, 'saved on server'),
                    connectorRow('Pinecone Memory', telemetry?.connectors.pinecone, 'local matching'),
                  ].map((row) => (
                    <div
                      key={row.name}
                      className="px-5 py-3.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono font-semibold flex items-center gap-2">
                        <span className="opacity-45">{'</>'}</span>
                        {row.name}
                      </span>
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.ok
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400'
                              : 'bg-amber-500/15 text-amber-800 dark:text-amber-400'
                          }`}
                        >
                          {row.ok ? <CheckCircle2 className="w-3 h-3" /> : <Info className="w-3 h-3" />}
                          {row.status}
                        </span>
                        <span className={`hidden sm:inline font-mono text-[11px] ${mutedText}`}>
                          {row.meta}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live SSE Telemetry Card */}
              <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
                <div className="px-5 py-3.5 border-b border-current/8 flex items-center justify-between">
                  <span className="text-xs font-bold flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                    Live SSE Telemetry
                  </span>
                  <span className={`text-[11px] font-mono ${mutedText}`}>{events.length} events</span>
                </div>
                <div ref={terminalRef} className="p-4 bg-[#090B0A] text-white/90 font-mono text-[11px] space-y-1.5 max-h-56 overflow-y-auto">
                  {events.length === 0 ? (
                    <p className="text-white/45">
                      Expand or launch an investigation to stream live sandbox events...
                    </p>
                  ) : (
                    events.map((ev) => (
                      <div key={ev.id} className="flex items-start gap-2">
                        <span className="text-white/40 shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                        <span className="text-[#C4F135] shrink-0">[{ev.phase}]</span>
                        <span className="min-w-0 break-words whitespace-pre-wrap">{ev.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
          </>
          )}
        </main>
      </div>
    </div>
  );
};
