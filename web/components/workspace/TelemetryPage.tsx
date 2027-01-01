import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { EventStream } from '../../event-stream.js';
import type {
  Investigation,
  InvestigationEvent,
  SandboxTelemetry,
} from '../../../shared/types.js';
import { VerdictBadge } from '../VerdictBadge.js';
import { copyToClipboard, scrollToEnd } from './helpers.js';

type PhaseFilter = 'ALL' | 'ANALYSING' | 'SECURITY' | 'RUNNER' | 'CLEANUP' | 'CONNECTOR';

const PHASE_FILTERS: PhaseFilter[] = [
  'ALL',
  'ANALYSING',
  'SECURITY',
  'RUNNER',
  'CLEANUP',
  'CONNECTOR',
];

interface TelemetryPageProps {
  telemetry: SandboxTelemetry | null;
  investigations: Investigation[];
  setInvestigations: React.Dispatch<React.SetStateAction<Investigation[]>>;
  onRefresh: () => Promise<void>;
  darkMode: boolean;
  initialInvestigationId?: string | null;
}

export const TelemetryPage: React.FC<TelemetryPageProps> = ({
  telemetry,
  investigations,
  setInvestigations,
  onRefresh,
  darkMode,
  initialInvestigationId,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    initialInvestigationId || investigations[0]?.id || ''
  );
  const [events, setEvents] = useState<InvestigationEvent[]>([]);
  const [streamStatus, setStreamStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [paused, setPaused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const logRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!selectedId && investigations.length > 0) {
      setSelectedId(investigations[0].id);
    }
  }, [investigations, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setEvents([]);
      setStreamStatus('idle');
      return;
    }

    setEvents([]);
    setStreamStatus('connecting');
    const es = new EventStream(`/api/investigations/${encodeURIComponent(selectedId)}/events`);

    es.onopen = () => setStreamStatus('live');
    es.onerror = () => setStreamStatus('error');

    es.addEventListener('log', (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as InvestigationEvent;
        setEvents((prev) => (prev.some((x) => x.id === evt.id) ? prev : [...prev, evt]));
      } catch {
        setStreamStatus('error');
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
        setStreamStatus('error');
      }
    });

    return () => {
      es.close();
    };
  }, [selectedId, setInvestigations]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return events.filter((ev) => {
      if (phaseFilter !== 'ALL' && ev.phase !== phaseFilter) return false;
      if (q && !ev.message.toLowerCase().includes(q) && !ev.phase.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [events, phaseFilter, searchText]);

  useEffect(() => {
    if (!paused) {
      scrollToEnd(logRef.current);
    }
  }, [filteredEvents, paused]);

  const selectedInvestigation = useMemo(
    () => investigations.find((i) => i.id === selectedId) ?? null,
    [investigations, selectedId]
  );

  const plainLogText = useMemo(
    () =>
      filteredEvents
        .map((ev) => `${ev.timestamp} [${ev.level.toUpperCase()}] [${ev.phase}] ${ev.message}`)
        .join('\n'),
    [filteredEvents]
  );

  const handleCopyLogs = async () => {
    if (!plainLogText) return;
    setCopyError(null);
    const ok = await copyToClipboard(plainLogText);
    if (!ok) {
      setCopyError('Clipboard permission denied. Use Export .log instead.');
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleExportLogs = () => {
    if (!plainLogText) return;
    const blob = new Blob([plainLogText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedId || 'tovu'}-telemetry.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefreshTelemetry = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const cardBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';
  const mutedText = darkMode ? 'text-[#98A39D]' : 'text-[#5C6661]';
  const inputBg = darkMode
    ? 'bg-[#0B0E0C] border-white/15 text-white placeholder:text-white/40'
    : 'bg-[#F6F7F8] border-black/10 text-[#0A0D0B] placeholder:text-black/40';

  const levelColor = (level: InvestigationEvent['level']) => {
    if (level === 'error') return 'text-rose-400';
    if (level === 'warn') return 'text-amber-300';
    if (level === 'success') return 'text-[#C4F135]';
    return 'text-white/85';
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135] font-bold">
            Live Telemetry & Isolation
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight">
            SSE Sandbox Stream &amp; Runner Gauges
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Attach to any investigation stream in real time and verify air-gapped Fly.io Runner
            Sprite health.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefreshTelemetry}
          disabled={refreshing}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${cardBg}`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh telemetry
        </button>
      </div>

      {/* Fly.io Runner Sprite Health & Air-Gap Boundary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className={mutedText}>Coordinator Sprite</span>
            <Activity
              className={`w-4 h-4 ${
                telemetry?.coordinatorOnline ? 'text-[#65A30D] dark:text-[#C4F135]' : 'text-rose-500'
              }`}
            />
          </div>
          <p className="text-lg font-extrabold">
            {telemetry ? (telemetry.coordinatorOnline ? 'Online' : 'Offline') : 'Unavailable'}
          </p>
          <p className={`text-[11px] font-mono mt-1 ${mutedText}`}>
            Your completed jobs: {investigations.filter((i) => i.reportedRuns).length}
          </p>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className={mutedText}>Runner Sprite</span>
            <ShieldCheck
              className={`w-4 h-4 ${
                telemetry?.runnerOnline ? 'text-[#65A30D] dark:text-[#C4F135]' : 'text-amber-500'
              }`}
            />
          </div>
          <p className="text-lg font-extrabold">
            {telemetry ? (telemetry.runnerOnline ? 'Online' : 'Offline') : 'Unavailable'}
          </p>
          <p className={`text-[11px] font-mono mt-1 ${mutedText}`}>
            Env keys inside Runner: {telemetry?.runnerEnvKeysCount ?? 'unknown'}
          </p>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className={mutedText}>Outbound Network</span>
            <WifiOff
              className={`w-4 h-4 ${
                telemetry?.runnerNetworkBlocked ? 'text-[#65A30D] dark:text-[#C4F135]' : 'text-rose-500'
              }`}
            />
          </div>
          <p className="text-lg font-extrabold">
            {telemetry
              ? telemetry.runnerNetworkBlocked
                ? 'Blocked (Air-Gapped)'
                : 'Unverified'
              : 'Unavailable'}
          </p>
          <p className={`text-[11px] font-mono mt-1 ${mutedText}`}>
            Egress policy enforced per run
          </p>
        </div>

        <div className={`rounded-2xl border p-4 ${cardBg}`}>
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className={mutedText}>Checkpoint Restore</span>
            <Terminal className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
          </div>
          <p className="text-lg font-extrabold font-mono truncate">
            {telemetry ? telemetry.lastCheckpointId || 'None yet' : 'Unavailable'}
          </p>
          <p className={`text-[11px] font-mono mt-1 truncate ${mutedText}`}>
            Last cleanup:{' '}
            {telemetry
              ? telemetry.lastCleanupAt
                ? new Date(telemetry.lastCleanupAt).toLocaleTimeString()
                : 'Pending first run'
              : 'Coordinator offline'}
          </p>
        </div>
      </section>

      {/* Investigation Picker + Controls */}
      <section className={`rounded-2xl border p-4 space-y-4 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="telemetry-inv-select" className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
              Attached Investigation Stream
            </label>
            <select
              id="telemetry-inv-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-mono ${inputBg}`}
            >
              {investigations.length === 0 ? (
                <option value="">No investigations yet — launch one from Overview</option>
              ) : (
                investigations.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.id} · {inv.repository}#{inv.issueNumber} ({inv.status})
                  </option>
                ))
              )}
            </select>
          </div>

          {selectedInvestigation && (
            <div className="flex items-center gap-2 shrink-0 self-end">
              <VerdictBadge verdict={selectedInvestigation.verdict} status={selectedInvestigation.status} />
              <span
                className={`text-[11px] font-mono px-2.5 py-1 rounded-full border ${
                  streamStatus === 'live'
                    ? 'border-[#C4F135]/40 text-[#65A30D] dark:text-[#C4F135]'
                    : streamStatus === 'error'
                      ? 'border-rose-500/40 text-rose-500'
                      : 'border-current/15 opacity-70'
                }`}
              >
                SSE: {streamStatus}
              </span>
            </div>
          )}
        </div>

        {/* Phase Filter Pills + Text Search + Stream Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Phase filter">
            {PHASE_FILTERS.map((phase) => {
              const active = phaseFilter === phase;
              return (
                <button
                  key={phase}
                  type="button"
                  onClick={() => setPhaseFilter(phase)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#C4F135] text-[#0A0D0B]'
                      : darkMode
                        ? 'bg-white/5 text-white/75 hover:bg-white/10'
                        : 'bg-black/5 text-black/75 hover:bg-black/10'
                  }`}
                >
                  {phase}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Filter logs..."
                aria-label="Filter telemetry logs"
                className={`pl-8 pr-3 py-1.5 rounded-lg border text-xs w-44 ${inputBg}`}
              />
            </div>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${cardBg}`}
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {paused ? 'Resume scroll' : 'Pause scroll'}
            </button>

            <button
              type="button"
              onClick={handleCopyLogs}
              disabled={filteredEvents.length === 0}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${cardBg}`}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#65A30D]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>

            <button
              type="button"
              onClick={handleExportLogs}
              disabled={filteredEvents.length === 0}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${cardBg}`}
            >
              <Download className="w-3.5 h-3.5" />
              Export .log
            </button>
          </div>
        </div>

        {copyError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
            {copyError}
          </div>
        )}

        {/* Full-Height Escaped Plain-Text SSE Console */}
        <div className="rounded-xl overflow-hidden border border-white/10 bg-[#090B0A] text-white">
          <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono text-white/60">
            <span className="break-all">/api/investigations/{selectedId || ':id'}/events</span>
            <span>
              Showing {filteredEvents.length} of {events.length} events (plain text escaped)
            </span>
          </div>
          <div ref={logRef} className="p-4 font-mono text-xs space-y-1.5 min-h-[240px] sm:min-h-[380px] max-h-[60vh] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <p className="text-white/45">
                {selectedId
                  ? 'No matching events yet for this filter.'
                  : 'Select an investigation to stream live SSE events.'}
              </p>
            ) : (
              filteredEvents.map((ev) => (
                <div key={ev.id} className="flex flex-wrap sm:flex-nowrap items-start gap-x-2.5 leading-relaxed">
                  <span className="text-white/40 shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                  <span className="text-[#C4F135] font-bold shrink-0">[{ev.phase}]</span>
                  <span className={`min-w-0 break-words whitespace-pre-wrap ${levelColor(ev.level)}`}>
                    {ev.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
