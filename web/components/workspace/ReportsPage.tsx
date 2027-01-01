import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Info,
  Search,
  UploadCloud,
} from 'lucide-react';
import type { Investigation } from '../../../shared/types.js';
import { readFetch } from '../../auth.js';
import { exportToBox } from '../../actions.js';
import { VerdictBadge } from '../VerdictBadge.js';
import { copyToClipboard, isSafeHttpUrl } from './helpers.js';

interface ReportsPageProps {
  investigations: Investigation[];
  setInvestigations: React.Dispatch<React.SetStateAction<Investigation[]>>;
  darkMode: boolean;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  investigations,
  setInvestigations,
  darkMode,
}) => {
  const [search, setSearch] = useState('');
  const [verdictFilter, setVerdictFilter] = useState<string>('ALL');
  const [securityFilter, setSecurityFilter] = useState<string>('ALL');
  const [cleanupFilter, setCleanupFilter] = useState<string>('ALL');
  const [boxFilter, setBoxFilter] = useState<string>('ALL');

  const [selectedId, setSelectedId] = useState<string>(investigations[0]?.id || '');
  const [markdownReport, setMarkdownReport] = useState<string>('');
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return investigations.filter((inv) => {
      if (verdictFilter !== 'ALL' && inv.verdict !== verdictFilter) return false;
      if (securityFilter !== 'ALL' && inv.securityStatus !== securityFilter) return false;
      if (cleanupFilter !== 'ALL' && inv.cleanupStatus !== cleanupFilter) return false;
      if (boxFilter === 'EXPORTED' && !inv.boxExport) return false;
      if (boxFilter === 'NOT_EXPORTED' && inv.boxExport) return false;
      if (
        q &&
        !inv.repository.toLowerCase().includes(q) &&
        !inv.issueTitle.toLowerCase().includes(q) &&
        !inv.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [investigations, search, verdictFilter, securityFilter, cleanupFilter, boxFilter]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId('');
      return;
    }
    if (!filtered.some((i) => i.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const active = useMemo(
    () => investigations.find((i) => i.id === selectedId) ?? null,
    [investigations, selectedId]
  );

  // The report changes as its investigation progresses.
  const revision = active?.updatedAt;

  useEffect(() => {
    if (!selectedId) {
      setMarkdownReport('');
      return;
    }
    const controller = new AbortController();
    setLoadingReport(true);
    setReportError(null);
    readFetch(`/api/investigations/${encodeURIComponent(selectedId)}/evidence`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { markdownReport?: string; error?: string }
          | null;
        if (!res.ok) {
          throw new Error(data?.error || `Could not load report (HTTP ${res.status})`);
        }
        setMarkdownReport(data?.markdownReport || '');
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setMarkdownReport('');
        setReportError(err instanceof Error ? err.message : 'Failed to load Markdown report');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingReport(false);
      });
    return () => {
      controller.abort();
    };
  }, [selectedId, revision]);

  const handleDownloadMarkdown = () => {
    if (!active || !markdownReport) return;
    const blob = new Blob([markdownReport], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.id}-evidence-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    if (!active) return;
    const blob = new Blob([JSON.stringify(active, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.id}-evidence.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBox = async () => {
    if (!active) return;
    setExporting(true);
    setExportError(null);
    try {
      const updated = await exportToBox(active.id);
      setInvestigations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Box export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyReply = async () => {
    if (!active?.suggestedReply) return;
    setCopyError(null);
    const ok = await copyToClipboard(active.suggestedReply);
    if (!ok) {
      setCopyError('Clipboard permission denied in this browser.');
      return;
    }
    setCopiedReply(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedReply(false), 1800);
  };

  const cardBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';
  const mutedText = darkMode ? 'text-[#98A39D]' : 'text-[#5C6661]';
  const inputBg = darkMode
    ? 'bg-[#0B0E0C] border-white/15 text-white placeholder:text-white/40'
    : 'bg-[#F6F7F8] border-black/10 text-[#0A0D0B] placeholder:text-black/40';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135] font-bold">
          Evidence Vault Archive
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight">
          Reports, Box Export &amp; Maintainer Reply Center
        </h1>
        <p className={`text-xs mt-1 ${mutedText}`}>
          Search past investigations, export Markdown/JSON bundles to Box, and copy maintainer
          replies safely.
        </p>
      </div>

      {/* Filter Bar */}
      <section className={`rounded-2xl border p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 ${cardBg}`}>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search repo, title, id..."
            aria-label="Search reports"
            className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs ${inputBg}`}
          />
        </div>

        <select
          value={verdictFilter}
          onChange={(e) => setVerdictFilter(e.target.value)}
          aria-label="Filter by verdict"
          className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
        >
          <option value="ALL">Verdict: All</option>
          <option value="REPRODUCED">REPRODUCED</option>
          <option value="NOT_REPRODUCED">NOT_REPRODUCED</option>
          <option value="UNCLEAR">UNCLEAR</option>
          <option value="PENDING">PENDING</option>
        </select>

        <select
          value={securityFilter}
          onChange={(e) => setSecurityFilter(e.target.value)}
          aria-label="Filter by security status"
          className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
        >
          <option value="ALL">Security: All</option>
          <option value="FLAGGED">FLAGGED</option>
          <option value="QUARANTINED">QUARANTINED</option>
          <option value="APPROVED_BY_HUMAN">APPROVED_BY_HUMAN</option>
          <option value="NO_FLAGS">NO_FLAGS</option>
        </select>

        <select
          value={cleanupFilter}
          onChange={(e) => setCleanupFilter(e.target.value)}
          aria-label="Filter by cleanup status"
          className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
        >
          <option value="ALL">Cleanup: All</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="PENDING">PENDING</option>
          <option value="FAILED">FAILED</option>
        </select>

        <select
          value={boxFilter}
          onChange={(e) => setBoxFilter(e.target.value)}
          aria-label="Filter by Box export"
          className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
        >
          <option value="ALL">Box Export: All</option>
          <option value="EXPORTED">Exported</option>
          <option value="NOT_EXPORTED">Not Exported</option>
        </select>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Archive List */}
        <aside className={`lg:col-span-4 rounded-2xl border p-3.5 space-y-2 max-h-[40vh] lg:max-h-[75vh] overflow-y-auto ${cardBg}`}>
          <div className="px-1 pb-2 border-b border-current/10 text-xs font-bold">
            Archived Reports ({filtered.length})
          </div>
          {filtered.length === 0 ? (
            <p className={`text-xs p-3 ${mutedText}`}>No reports match these filters.</p>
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
                  <p className="text-xs font-semibold mt-1 line-clamp-1">{inv.issueTitle}</p>
                  <div className={`flex flex-wrap items-center gap-2 mt-1.5 text-[10px] font-mono ${mutedText}`}>
                    <span>{inv.securityStatus}</span>
                    <span>· {inv.cleanupStatus}</span>
                    {inv.boxExport && <span className="text-[#65A30D] dark:text-[#C4F135]">· Box ✓</span>}
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Report Preview + Export + Reply Center */}
        <div className="lg:col-span-8 min-w-0 space-y-5">
          {!active ? (
            <div className={`rounded-2xl border p-8 text-center ${cardBg}`}>
              <p className={`text-sm ${mutedText}`}>Select an investigation to preview or export its report.</p>
            </div>
          ) : (
            <>
              {/* Actions & Box Export Status */}
              <section className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className={`text-xs font-mono ${mutedText}`}>
                      {active.id} · {active.repository}#{active.issueNumber}
                    </p>
                    <h2 className="text-lg font-extrabold mt-0.5 break-words">{active.issueTitle}</h2>
                  </div>
                  <VerdictBadge verdict={active.verdict} status={active.status} />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadMarkdown}
                    disabled={!markdownReport}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 ${cardBg}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Markdown (.md)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${cardBg}`}
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    Download JSON (.json)
                  </button>
                  <button
                    type="button"
                    onClick={handleExportBox}
                    disabled={exporting}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C4F135] text-[#0A0D0B] text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    {exporting ? 'Exporting to Box...' : 'Export to Box Evidence Vault'}
                  </button>
                </div>

                {exportError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                    {exportError}
                  </div>
                )}

                {active.boxExport && (
                  <div
                    className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                      darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        {active.boxExport.mode === 'box-api' ? 'Box folder: ' : 'Box is not connected. Saved on the server for '}
                        <code className="font-mono">{active.boxExport.folder}</code>
                      </span>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135] font-bold">
                        mode: {active.boxExport.mode}
                      </span>
                    </div>
                    <p className={`font-mono text-[11px] break-words ${mutedText}`}>
                      File: {active.boxExport.fileName} · Exported{' '}
                      {new Date(active.boxExport.exportedAt).toLocaleString()}
                    </p>
                    {isSafeHttpUrl(active.boxExport.webUrl) && (
                      <a
                        href={active.boxExport.webUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#65A30D] dark:text-[#C4F135] font-semibold hover:underline pt-1"
                      >
                        Open in Box Vault <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </section>

              {/* Suggested Maintainer Reply */}
              <section className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold">Suggested Maintainer Reply</h3>
                  <button
                    type="button"
                    onClick={handleCopyReply}
                    disabled={!active.suggestedReply}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${cardBg}`}
                  >
                    {copiedReply ? <Check className="w-3.5 h-3.5 text-[#65A30D]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedReply ? 'Copied' : 'Copy reply'}
                  </button>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                  <span>
                    TOVU never auto-posts comments or closes GitHub issues. Review this draft and
                    paste it manually if helpful.
                  </span>
                </div>

                <pre className="p-3.5 rounded-xl bg-[#090B0A] text-[#E8F5E9] text-xs font-mono whitespace-pre-wrap break-words max-h-52 overflow-y-auto">
                  {active.suggestedReply || 'No suggested reply generated yet.'}
                </pre>
                {copyError && <p className="text-xs text-rose-500">{copyError}</p>}
              </section>

              {/* Plain-Text Safe Markdown Report Preview (zero dangerouslySetInnerHTML) */}
              <section className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                    Evidence Report Preview (Escaped Plain Text)
                  </h3>
                </div>
                {reportError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                    {reportError}
                  </div>
                )}
                <pre className="p-4 rounded-xl bg-[#090B0A] text-white/90 text-xs font-mono whitespace-pre-wrap break-words max-h-[420px] overflow-y-auto">
                  {loadingReport
                    ? 'Loading evidence report...'
                    : markdownReport || 'No Markdown report available yet.'}
                </pre>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
