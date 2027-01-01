import React, { useEffect, useRef, useState } from 'react';
import { Terminal, WifiOff, Trash2, Activity, PlugZap } from 'lucide-react';
import { EventStream } from '../../event-stream.js';
import { sidesOf } from '../../../shared/labels.js';
import type { Investigation, InvestigationEvent, VersionRunSummary } from '../../../shared/types.js';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export const PHASE_BADGES = ['ANALYSING', 'SECURITY', 'RUNNER', 'CLEANUP', 'CONNECTOR'] as const;
export type PhaseBadge = (typeof PHASE_BADGES)[number];

export function isPhaseBadge(value: unknown): value is PhaseBadge {
  return typeof value === 'string' && (PHASE_BADGES as readonly string[]).includes(value);
}

export interface TerminalLogEntry {
  id: number | null;
  phase: string;
  level: 'info' | 'warn' | 'error' | 'success' | 'unknown';
  message: string;
  timestamp: string;
  receivedAt: number;
}

export function isInvestigationEvent(value: unknown): value is InvestigationEvent {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.investigationId === 'string' &&
    typeof candidate.timestamp === 'string' &&
    typeof candidate.phase === 'string' &&
    typeof candidate.level === 'string' &&
    typeof candidate.message === 'string'
  );
}

export function isInvestigation(value: unknown): value is Investigation {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.issueUrl === 'string' &&
    typeof candidate.status === 'string'
  );
}

export function normalizeLevel(value: unknown): TerminalLogEntry['level'] {
  if (value === 'info' || value === 'warn' || value === 'error' || value === 'success') return value;
  return 'unknown';
}

export function computeBlockedNetworkCount(investigation: Investigation | null): number | null {
  if (!investigation) return null;
  const reported = investigation.reportedRuns;
  const latest = investigation.latestRuns;
  if (!reported && !latest) return null;
  const sumAttempts = (summary: VersionRunSummary | null) =>
    (summary?.attempts ?? []).reduce((total, attempt) => total + (attempt.networkBlockedAttempts || 0), 0);
  return sumAttempts(reported) + sumAttempts(latest);
}

export type CheckpointState = 'confirmed' | 'failed' | 'pending' | 'unavailable';

export interface CheckpointPresentation {
  state: CheckpointState;
  label: string;
  detail: string;
}

export function checkpointPresentation(investigation: Investigation | null): CheckpointPresentation {
  if (!investigation) {
    return { state: 'unavailable', label: 'Unavailable', detail: 'No investigation selected.' };
  }
  if (investigation.cleanupStatus === 'CONFIRMED' && investigation.cleanupCheckpointId) {
    return {
      state: 'confirmed',
      label: 'Restored',
      detail: `Checkpoint ${investigation.cleanupCheckpointId} restored.`,
    };
  }
  if (investigation.cleanupStatus === 'FAILED') {
    return {
      state: 'failed',
      label: 'Failed',
      detail: investigation.cleanupCheckpointId
        ? `Cleanup failed for checkpoint ${investigation.cleanupCheckpointId}.`
        : 'Cleanup verification failed.',
    };
  }
  return {
    state: 'pending',
    label: 'Pending',
    detail: 'Checkpoint restoration not yet confirmed.',
  };
}

export interface LiveTerminalWindowProps {
  investigationId: string | null;
  investigations: Investigation[];
  onInvestigationChange?: (investigation: Investigation) => void;
  onOpenInvestigationCentre?: () => void;
}

const LEVEL_CLASS: Record<TerminalLogEntry['level'], string> = {
  info: 'live-terminal__log--info',
  warn: 'live-terminal__log--warn',
  error: 'live-terminal__log--error',
  success: 'live-terminal__log--success',
  unknown: 'live-terminal__log--info',
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function connectionLabel(status: ConnectionStatus): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'reconnecting':
      return 'Reconnecting';
    case 'disconnected':
      return 'Disconnected';
    default:
      return 'Connecting';
  }
}

export function LiveTerminalWindow({
  investigationId,
  investigations,
  onInvestigationChange,
  onOpenInvestigationCentre,
}: LiveTerminalWindowProps) {
  const [investigation, setInvestigation] = useState<Investigation | null>(() =>
    investigationId ? investigations.find((item) => item.id === investigationId) ?? null : null
  );
  const [logs, setLogs] = useState<TerminalLogEntry[]>([]);
  const [phaseBadges, setPhaseBadges] = useState<Set<PhaseBadge>>(new Set());
  const [currentPhase, setCurrentPhase] = useState<PhaseBadge | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    investigationId ? 'connecting' : 'disconnected'
  );
  const [clearNonce, setClearNonce] = useState(0);

  const sourceRef = useRef<EventStream | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Keep investigation in sync with shared App state.
  useEffect(() => {
    if (!investigationId) {
      setInvestigation(null);
      return;
    }
    const found = investigations.find((item) => item.id === investigationId);
    if (found) setInvestigation(found);
  }, [investigations, investigationId]);

  // SSE subscription lifecycle: one connection per selected investigation.
  useEffect(() => {
    if (!investigationId) {
      setLogs([]);
      setPhaseBadges(new Set());
      setCurrentPhase(null);
      setConnectionStatus('disconnected');
      setInvestigation(null);
      return;
    }

    setLogs([]);
    setPhaseBadges(new Set());
    setCurrentPhase(null);
    setConnectionStatus('connecting');

    const source = new EventStream(`/api/investigations/${encodeURIComponent(investigationId)}/events`);
    sourceRef.current = source;

    const handleOpen = () => setConnectionStatus('connected');
    const handleError = () => {
      if (source.readyState === EventStream.CONNECTING) setConnectionStatus('reconnecting');
      else if (source.readyState === EventStream.CLOSED) setConnectionStatus('disconnected');
      else setConnectionStatus('reconnecting');
    };

    source.onopen = handleOpen;
    source.onerror = handleError;

    const handleLog = (event: Event) => {
      const message = event as MessageEvent<string>;
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.data);
      } catch {
        return;
      }
      if (!isInvestigationEvent(parsed)) return;

      setLogs((prev) => {
        if (prev.some((entry) => entry.id !== null && entry.id === parsed.id)) return prev;
        const entry: TerminalLogEntry = {
          id: parsed.id,
          phase: parsed.phase,
          level: normalizeLevel(parsed.level),
          message: parsed.message,
          timestamp: parsed.timestamp,
          receivedAt: Date.now(),
        };

        if (isPhaseBadge(parsed.phase)) {
          setPhaseBadges((prevBadges) => {
            const next = new Set(prevBadges);
            next.add(parsed.phase as PhaseBadge);
            return next;
          });
          setCurrentPhase(parsed.phase as PhaseBadge);
        }

        return [...prev, entry];
      });
    };

    const handleState = (event: Event) => {
      const message = event as MessageEvent<string>;
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.data);
      } catch {
        return;
      }
      if (!isInvestigation(parsed)) return;
      setInvestigation(parsed);
      onInvestigationChange?.(parsed);
    };

    source.addEventListener('log', handleLog);
    source.addEventListener('state', handleState);

    return () => {
      source.removeEventListener('log', handleLog);
      source.removeEventListener('state', handleState);
      source.onopen = null;
      source.onerror = null;
      source.close();
      if (sourceRef.current === source) sourceRef.current = null;
      setConnectionStatus('disconnected');
    };
  }, [investigationId, onInvestigationChange]);

  // Auto-scroll to newest log.
  useEffect(() => {
    // Scroll the log alone: scrollIntoView would also drag the whole page along on a phone.
    const log = endRef.current?.parentElement;
    log?.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
  }, [logs, clearNonce]);

  const handleClear = () => {
    setLogs([]);
    setPhaseBadges(new Set());
    setCurrentPhase(null);
    setClearNonce((value) => value + 1);
  };

  const blockedCount = computeBlockedNetworkCount(investigation);
  const checkpoint = checkpointPresentation(investigation);

  const reportedRuns = investigation?.reportedRuns ?? null;
  const latestRuns = investigation?.latestRuns ?? null;

  if (!investigationId) {
    return (
      <div className="holiday-window-content live-terminal">
        <div className="holiday-content-head">
          <div>
            <p className="retro-eyebrow">Live telemetry</p>
            <h3 className="retro-heading retro-heading--md">Live Terminal</h3>
          </div>
          <span className="retro-badge">Idle</span>
        </div>

        <div className="holiday-empty">
          <Terminal size={24} aria-hidden="true" />
          <p>No investigation selected.</p>
          <span>Select an investigation in Investigation Centre, then open Live Terminal to stream its events.</span>
        </div>

        {onOpenInvestigationCentre ? (
          <div className="live-terminal__actions">
            <button type="button" className="retro-button retro-button--secondary" onClick={onOpenInvestigationCentre}>
              Open Investigation Centre
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="holiday-window-content live-terminal">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Live telemetry</p>
          <h3 className="retro-heading retro-heading--md">
            {investigation
              ? `${investigation.repository}#${investigation.issueNumber}`
              : 'Loading investigation…'}
          </h3>
          {investigation?.id ? (
            <p className="live-terminal__sub">{investigation.id} · {investigation.issueTitle || 'Untitled issue'}</p>
          ) : null}
        </div>
        <div className="live-terminal__status" aria-live="polite">
          <span className={`live-terminal__status-dot live-terminal__status-dot--${connectionStatus}`} aria-hidden="true" />
          <span>{connectionLabel(connectionStatus)}</span>
        </div>
      </div>

      <div className="live-terminal__badges" aria-label="Live phase badges">
        {PHASE_BADGES.map((phase) => {
          const seen = phaseBadges.has(phase);
          const active = currentPhase === phase;
          if (!seen) return null;
          return (
            <span
              key={phase}
              className={`retro-badge live-terminal__phase${active ? ' live-terminal__phase--active' : ''}`}
            >
              {phase}
            </span>
          );
        })}
        {phaseBadges.size === 0 ? <span className="retro-badge retro-badge--dark">Awaiting phase</span> : null}
      </div>

      <div className="live-terminal__telemetry" aria-label="Investigation telemetry">
        <div className="holiday-kv-grid">
          <div className="holiday-kv">
            <span className="holiday-kv__label">Blocked network</span>
            <span className="holiday-kv__value">{blockedCount === null ? '—' : blockedCount}</span>
          </div>
          <div className="holiday-kv">
            <span className="holiday-kv__label">Checkpoint</span>
            <span className={`holiday-kv__value live-terminal__checkpoint--${checkpoint.state}`}>
              {checkpoint.label}
            </span>
          </div>
          <div className="holiday-kv">
            <span className="holiday-kv__label">Status</span>
            <span className="holiday-kv__value">{investigation ? investigation.status.replace(/_/g, ' ') : '—'}</span>
          </div>
          <div className="holiday-kv">
            <span className="holiday-kv__label">Verdict</span>
            <span className="holiday-kv__value">{investigation && investigation.verdict !== 'PENDING' ? investigation.verdict.replace(/_/g, ' ') : 'Pending'}</span>
          </div>
        </div>

        <div className="live-terminal__runs" aria-label="Three-run counters">
          <div className="live-terminal__runs-head">
            <Activity size={14} aria-hidden="true" />
            <span>Three-run counters</span>
          </div>
          <div className="live-terminal__runs-grid">
            <div>
              <span className="live-terminal__runs-label">{investigation ? sidesOf(investigation).before : 'Reported'}</span>
              {reportedRuns ? (
                <ul className="live-terminal__runs-list">
                  <li>Total runs: {reportedRuns.totalRuns}</li>
                  <li>Bug reproduced: {reportedRuns.bugReproducedCount}</li>
                  <li>Passed without bug: {reportedRuns.passedWithoutBugCount}</li>
                  <li>Errors: {reportedRuns.errorCount}</li>
                </ul>
              ) : (
                <p className="live-terminal__runs-empty">No reported runs yet.</p>
              )}
            </div>
            <div>
              <span className="live-terminal__runs-label">{investigation ? sidesOf(investigation).after : 'Latest'}</span>
              {latestRuns ? (
                <ul className="live-terminal__runs-list">
                  <li>Total runs: {latestRuns.totalRuns}</li>
                  <li>Bug reproduced: {latestRuns.bugReproducedCount}</li>
                  <li>Passed without bug: {latestRuns.passedWithoutBugCount}</li>
                  <li>Errors: {latestRuns.errorCount}</li>
                </ul>
              ) : (
                <p className="live-terminal__runs-empty">No runs yet.</p>
              )}
            </div>
          </div>
        </div>

        {checkpoint.detail ? (
          <p className="retro-note">{checkpoint.detail}</p>
        ) : null}
      </div>

      <div className="live-terminal__toolbar">
        <span className="live-terminal__count">{logs.length} log entries</span>
        <button
          type="button"
          className="retro-button retro-button--secondary live-terminal__clear"
          onClick={handleClear}
          disabled={logs.length === 0}
        >
          <Trash2 size={13} aria-hidden="true" />
          Clear history
        </button>
      </div>

      <div className="live-terminal__stream" role="log" aria-live="polite" aria-label="Live event stream">
        {connectionStatus === 'connecting' || connectionStatus === 'reconnecting' ? (
          <div className="holiday-empty holiday-empty--compact">
            <PlugZap size={20} aria-hidden="true" />
            <p>{connectionStatus === 'reconnecting' ? 'Reconnecting to event stream…' : 'Connecting to event stream…'}</p>
          </div>
        ) : null}

        {connectionStatus === 'disconnected' ? (
          <div className="holiday-empty holiday-empty--compact">
            <WifiOff size={20} aria-hidden="true" />
            <p>Disconnected from event stream.</p>
            <span>The terminal is not receiving live events.</span>
          </div>
        ) : null}

        {logs.length === 0 && connectionStatus === 'connected' ? (
          <div className="holiday-empty holiday-empty--compact">
            <Terminal size={20} aria-hidden="true" />
            <p>No events yet.</p>
            <span>Live events will appear here when the coordinator emits them.</span>
          </div>
        ) : null}

        {logs.map((entry, index) => (
          <div
            key={`${entry.id ?? 'log'}-${entry.receivedAt}-${index}`}
            className={`live-terminal__log ${LEVEL_CLASS[entry.level]}`}
          >
            <span className="live-terminal__log-time">{formatTime(entry.timestamp || new Date(entry.receivedAt).toISOString())}</span>
            <span className="live-terminal__log-phase">{entry.phase}</span>
            <span className="live-terminal__log-level">{entry.level}</span>
            <span className="live-terminal__log-message">{entry.message}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
    </div>
  );
}

export default LiveTerminalWindow;
