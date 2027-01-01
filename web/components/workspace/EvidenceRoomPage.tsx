import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  GitBranch,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Investigation, VersionRunSummary } from '../../../shared/types.js';
import { readFetch } from '../../auth.js';
import { isPullRequest, showVersion, sidesOf } from '../../../shared/labels.js';
import { reviewInvestigation } from '../../actions.js';
import { VerdictBadge } from '../VerdictBadge.js';
import { copyToClipboard, mergeEvidencePayload, type EvidencePayload } from './helpers.js';

type EvidenceFilter = 'ALL' | 'REPRODUCED' | 'NOT_REPRODUCED' | 'UNCLEAR' | 'NEEDS_REVIEW';

const FILTERS: EvidenceFilter[] = [
  'ALL',
  'REPRODUCED',
  'NOT_REPRODUCED',
  'UNCLEAR',
  'NEEDS_REVIEW',
];

interface EvidenceRoomPageProps {
  investigations: Investigation[];
  setInvestigations: React.Dispatch<React.SetStateAction<Investigation[]>>;
  darkMode: boolean;
  initialInvestigationId?: string | null;
}

function RunMatrixColumn({
  summary,
  title,
  darkMode,
}: {
  summary: VersionRunSummary | null;
  title: string;
  darkMode: boolean;
}) {
  const boxBg = darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8';
  const rowBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';

  if (!summary) {
    return (
      <div className={`rounded-xl border p-4 ${boxBg}`}>
        <h3 className="text-xs font-bold uppercase tracking-wider opacity-70">{title}</h3>
        <p className="text-xs opacity-60 mt-2">No execution runs recorded for this version.</p>
      </div>
    );
  }

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${boxBg}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135]">
            {title}
          </span>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135]">
            {showVersion(summary.version)}
          </span>
        </div>
        <span className="font-mono text-[11px] opacity-70">
          {summary.bugReproducedCount}/{summary.totalRuns} repro · {summary.passedWithoutBugCount}/
          {summary.totalRuns} pass
        </span>
      </div>

      <div className="space-y-2">
        {summary.attempts.map((a) => (
          <div key={`${summary.version}-${a.attempt}`} className={`rounded-lg border p-3 ${rowBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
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
                  {a.matchedBugSignature
                    ? 'Bug Signature Matched'
                    : a.exitCode === 0
                      ? 'Clean Pass'
                      : a.errorType || `Exit ${a.exitCode}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] opacity-75">
                <span>exit: {a.exitCode ?? 'KILL'}</span>
                <span>· {a.durationMs}ms</span>
                <span>· blocked calls: {a.networkBlockedAttempts}</span>
              </div>
            </div>

            {(a.stdout || a.stderr) && (
              <details className="mt-2">
                <summary className="text-[11px] font-mono cursor-pointer opacity-75 hover:opacity-100">
                  View stdout / stderr
                </summary>
                <pre className="mt-2 p-2.5 rounded bg-black/90 text-[#E8F5E9] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-words max-h-44">
                  {[
                    a.stdout ? `--- stdout ---\n${a.stdout}` : '',
                    a.stderr ? `--- stderr ---\n${a.stderr}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n\n')}
                </pre>
              </details>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export const EvidenceRoomPage: React.FC<EvidenceRoomPageProps> = ({
  investigations,
  setInvestigations,
  darkMode,
  initialInvestigationId,
}) => {
  const [filter, setFilter] = useState<EvidenceFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string>(
    initialInvestigationId || investigations[0]?.id || ''
  );
  const [liveEvidence, setLiveEvidence] = useState<Partial<EvidencePayload> | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedTest, setCopiedTest] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const filtered = useMemo(() => {
    return investigations.filter((inv) => {
      if (filter === 'ALL') return true;
      if (filter === 'NEEDS_REVIEW') {
        return inv.status === 'NEEDS_REVIEW';
      }
      return inv.verdict === filter;
    });
  }, [investigations, filter]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId('');
      return;
    }
    if (!filtered.some((i) => i.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  // Evidence loaded while a job was running is out of date once that job moves on.
  const revision = investigations.find((i) => i.id === selectedId)?.updatedAt;

  useEffect(() => {
    if (!selectedId) {
      setLiveEvidence(null);
      return;
    }
    const controller = new AbortController();
    setEvidenceError(null);
    setLiveEvidence(null);
    readFetch(`/api/investigations/${encodeURIComponent(selectedId)}/evidence`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | (Partial<EvidencePayload> & { error?: string })
          | null;
        if (!res.ok) {
          throw new Error(data?.error || `Failed to load evidence (HTTP ${res.status})`);
        }
        if (data && data.id === selectedId) {
          setLiveEvidence(data);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setEvidenceError(err instanceof Error ? err.message : 'Could not fetch evidence');
      });
    return () => {
      controller.abort();
    };
  }, [selectedId, revision]);

  const active = useMemo(() => {
    const fromList = investigations.find((i) => i.id === selectedId) ?? null;
    if (!fromList) return null;
    if (liveEvidence && liveEvidence.id === selectedId) {
      return mergeEvidencePayload(fromList, liveEvidence);
    }
    return fromList;
  }, [investigations, liveEvidence, selectedId]);

  const fixedInLatest = Boolean(
    active?.reportedRuns &&
      active?.latestRuns &&
      active.reportedRuns.bugReproducedCount > 0 &&
      active.latestRuns.passedWithoutBugCount === active.latestRuns.totalRuns
  );

  const handleReviewAction = async (action: 'approve' | 'quarantine') => {
    if (!active) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await reviewInvestigation(active.id, action);
      setLiveEvidence(null);
      setInvestigations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Could not ${action} investigation`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyTest = async () => {
    if (!active?.generatedTest) return;
    setCopyError(null);
    const ok = await copyToClipboard(active.generatedTest);
    if (!ok) {
      setCopyError('Clipboard permission denied in this browser.');
      return;
    }
    setCopiedTest(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedTest(false), 1800);
  };

  const cardBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';
  const mutedText = darkMode ? 'text-[#98A39D]' : 'text-[#5C6661]';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135] font-bold">
          Deterministic Evidence Room
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight">
          3×/3× Version Matrix, Security Gate &amp; Duplicate Inspector
        </h1>
        <p className={`text-xs mt-1 ${mutedText}`}>
          Inspect reproducible execution evidence across reported vs. latest package versions and
          review flagged reports.
        </p>
      </div>

      {/* Quick Filter Pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Evidence filters">
        {FILTERS.map((f) => {
          const isSelected = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer ${
                isSelected
                  ? 'bg-[#C4F135] text-[#0A0D0B]'
                  : darkMode
                    ? 'bg-white/5 text-white/75 hover:bg-white/10'
                    : 'bg-black/5 text-black/75 hover:bg-black/10'
              }`}
            >
              {f.replace(/_/g, ' ')}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Selector List */}
        <aside className={`lg:col-span-4 rounded-2xl border p-3.5 space-y-2 max-h-[40vh] lg:max-h-[75vh] overflow-y-auto ${cardBg}`}>
          <div className="flex items-center justify-between px-1 pb-2 border-b border-current/10">
            <span className="text-xs font-bold">Investigations ({filtered.length})</span>
          </div>
          {filtered.length === 0 ? (
            <p className={`text-xs p-3 ${mutedText}`}>No investigations match this filter.</p>
          ) : (
            filtered.map((inv) => {
              const isCurrent = inv.id === selectedId;
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedId(inv.id)}
                  className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                    isCurrent
                      ? 'border-[#84CC16] bg-[#C4F135]/12'
                      : darkMode
                        ? 'border-white/10 hover:bg-white/5'
                        : 'border-black/8 hover:bg-black/3'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold truncate">
                      {inv.repository}#{inv.issueNumber}
                    </span>
                    <VerdictBadge verdict={inv.verdict} status={inv.status} />
                  </div>
                  <p className="text-xs font-semibold mt-1 line-clamp-2">{inv.issueTitle}</p>
                  <div className={`flex items-center gap-2 mt-1.5 text-[10px] font-mono ${mutedText}`}>
                    <span>{inv.status}</span>
                    {inv.securityFlags.length > 0 && (
                      <span className="text-rose-500 font-bold">
                        · {inv.securityFlags.length} flag(s)
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Right Deep-Dive Evidence Panel */}
        <div className="lg:col-span-8 min-w-0 space-y-5">
          {evidenceError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500 font-medium">
              {evidenceError}
            </div>
          )}

          {!active ? (
            <div className={`rounded-2xl border p-8 text-center ${cardBg}`}>
              <p className={`text-sm ${mutedText}`}>
                Select an investigation to inspect its deterministic 3×/3× execution evidence.
              </p>
            </div>
          ) : (
            <>
              {/* Verdict Banner & Reasoning */}
              <section className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className={`text-xs font-mono ${mutedText}`}>
                      {active.repository}#{active.issueNumber} · {active.packageName || 'unknown package'}
                    </p>
                    <h2 className="text-lg font-extrabold mt-0.5 break-words">{active.issueTitle}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {fixedInLatest && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#C4F135]/25 text-[#365314] dark:text-[#C4F135]">
                        <Sparkles className="w-3.5 h-3.5" />
                        {isPullRequest(active) ? 'Fixed by this PR' : `Fixed in Latest (v${active.latestVersion})`}
                      </span>
                    )}
                    <VerdictBadge verdict={active.verdict} status={active.status} />
                  </div>
                </div>

                <p className="text-xs leading-relaxed break-words">
                  {active.verdictReason || 'Awaiting execution verdict.'}
                </p>

                {active.verdict === 'NOT_REPRODUCED' && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <strong>Note on NOT_REPRODUCED:</strong> A non-reproduced result never implies a
                    bug report is fake or invalid — it only means the minimal sandbox test did not
                    trigger the reported signature under isolated conditions.
                  </div>
                )}
              </section>

              {/* Side-by-Side 3x Reported vs 3x Latest Matrix */}
              <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <RunMatrixColumn
                  summary={active.reportedRuns}
                  title={`${sidesOf(active).before} (3 runs)`}
                  darkMode={darkMode}
                />
                <RunMatrixColumn
                  summary={active.latestRuns}
                  title={`${sidesOf(active).after} (3 runs)`}
                  darkMode={darkMode}
                />
              </section>

              {/* Generated Minimal JS Reproduction Test */}
              <section className={`rounded-2xl border p-4 space-y-2.5 ${cardBg}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                    Generated Minimal JS Reproduction Test
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyTest}
                    disabled={!active.generatedTest}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${cardBg}`}
                  >
                    {copiedTest ? <Check className="w-3.5 h-3.5 text-[#65A30D]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTest ? 'Copied' : 'Copy test'}
                  </button>
                </div>
                <pre className="p-3.5 rounded-xl bg-[#090B0A] text-[#E8F5E9] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-words max-h-64">
                  {active.generatedTest || '// No test generated yet.'}
                </pre>
                {copyError && <p className="text-xs text-rose-500">{copyError}</p>}
              </section>

              {/* Security Gate Findings + Approve / Quarantine Controls */}
              <section className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold flex items-center gap-2">
                    {active.securityFlags.length > 0 ? (
                      <ShieldAlert className="w-4 h-4 text-rose-500" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                    )}
                    Security Gate Inspection ({active.securityStatus})
                  </h3>

                  {active.status === 'NEEDS_REVIEW' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleReviewAction('approve')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C4F135] text-[#0A0D0B] text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Run
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleReviewAction('quarantine')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 border border-rose-500/30 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Quarantine
                      </button>
                    </div>
                  )}
                </div>

                {actionError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
                    {actionError}
                  </div>
                )}

                {active.securityFlags.length === 0 ? (
                  <p className={`text-xs ${mutedText}`}>
                    No prompt-injection, shell, exfiltration, or credential-probe flags detected.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {active.securityFlags.map((flag) => (
                      <div
                        key={flag.id}
                        className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3 space-y-1 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-rose-500">
                            {flag.id} · {flag.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500">
                            {flag.severity}
                          </span>
                        </div>
                        <p>{flag.reason}</p>
                        {flag.snippet && (
                          <pre className="p-2 rounded bg-black/85 text-rose-200 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-words">
                            {flag.snippet}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Pinecone / Semantic Potential Duplicates */}
              <section className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
                <h3 className="text-xs font-bold flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                  Potential Duplicates ({active.potentialDuplicates.length})
                </h3>
                {active.potentialDuplicates.length === 0 ? (
                  <p className={`text-xs ${mutedText}`}>
                    No semantic duplicate investigations found in Pinecone / local memory.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {active.potentialDuplicates.map((dup) => (
                      <div
                        key={dup.investigationId}
                        className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                          darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold flex items-center gap-1">
                            <GitBranch className="w-3.5 h-3.5" />
                            {dup.repository}#{dup.issueNumber}
                          </span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135] font-bold">
                            {Math.round(dup.similarity * 100)}% match
                          </span>
                        </div>
                        <p className="font-semibold line-clamp-2">{dup.title}</p>
                        <div className="flex items-center justify-between pt-1">
                          <VerdictBadge verdict={dup.verdict} status="COMPLETED" />
                          <span className={`font-mono text-[10px] ${mutedText}`}>{dup.source}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
