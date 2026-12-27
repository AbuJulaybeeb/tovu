import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  FileSearch,
  FileText,
  LayoutGrid,
  ShieldCheck,
  Terminal,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import type {
  CleanupStatus,
  Investigation,
  SandboxTelemetry,
} from '../../../shared/types.js';
import { InterfaceModeSwitcher, type InterfaceMode } from '../InterfaceModeSwitcher.js';
import { RetroWindow } from './RetroWindow.js';
import { InvestigationWindow } from './InvestigationWindow.js';
import { LiveTerminalWindow } from './LiveTerminalWindow.js';
import { TovuMascot } from './TovuMascot.js';
import { HolidayWallpaper } from './HolidayWallpaper.js';
import {
  MASCOT_STATE_META,
  deriveMascotState,
  getLatestInvestigation,
  mascotBadgeClass,
} from './mascotState.js';
import './holiday-desktop.css';

export interface HolidayDesktopProps {
  /** Live investigations owned by App.tsx. */
  investigations: Investigation[];
  /** Live sandbox telemetry owned by App.tsx. */
  telemetry: SandboxTelemetry | null;
  /** Active interface mode. */
  mode: InterfaceMode;
  /** Switch interface mode; owned by App.tsx. */
  onModeChange: (mode: InterfaceMode) => void;
  /** Re-run the existing App.tsx health/list fetch. Does not add polling. */
  onRefresh: () => Promise<void>;
  /** Write a created or updated investigation into the App-level shared state. */
  onInvestigationChange: (investigation: Investigation) => void;
}

export type HolidayDesktopAppId =
  | 'investigations'
  | 'terminal'
  | 'evidence'
  | 'security'
  | 'vault';

type IconAccent = 'lemon' | 'gold' | 'crimson' | 'emerald' | 'sky';

interface DesktopAppDef {
  id: HolidayDesktopAppId;
  label: string;
  description: string;
  icon: LucideIcon;
  accent: IconAccent;
  defaultWidth: number;
}

const APPS: DesktopAppDef[] = [
  {
    id: 'investigations',
    label: 'Investigation Centre',
    description: 'Live investigations and verdicts',
    icon: FileSearch,
    accent: 'lemon',
    defaultWidth: 530,
  },
  {
    id: 'terminal',
    label: 'Live Terminal',
    description: 'Runner telemetry and event stream shell',
    icon: Terminal,
    accent: 'emerald',
    defaultWidth: 480,
  },
  {
    id: 'evidence',
    label: 'Evidence Viewer',
    description: 'Latest verdict and cleanup evidence',
    icon: FileText,
    accent: 'sky',
    defaultWidth: 500,
  },
  {
    id: 'security',
    label: 'Security Centre',
    description: 'Air-gap status and security flags',
    icon: ShieldCheck,
    accent: 'crimson',
    defaultWidth: 500,
  },
  {
    id: 'vault',
    label: 'Evidence Vault',
    description: 'Cleanup status and vault shell',
    icon: Archive,
    accent: 'gold',
    defaultWidth: 470,
  },
];

interface DesktopWindowState {
  id: HolidayDesktopAppId;
  x: number;
  y: number;
  width: number;
  z: number;
  minimized: boolean;
}

type WindowMap = Partial<Record<HolidayDesktopAppId, DesktopWindowState>>;

interface DragState {
  id: HolidayDesktopAppId;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function maxZ(windows: WindowMap): number {
  let top = 0;
  for (const key of Object.keys(windows) as HolidayDesktopAppId[]) {
    const win = windows[key];
    if (win && win.z > top) top = win.z;
  }
  return top;
}

function topVisibleId(windows: WindowMap): HolidayDesktopAppId | null {
  let topId: HolidayDesktopAppId | null = null;
  let top = -1;
  for (const key of Object.keys(windows) as HolidayDesktopAppId[]) {
    const win = windows[key];
    if (win && !win.minimized && win.z > top) {
      top = win.z;
      topId = win.id;
    }
  }
  return topId;
}

/* --------------------------------------------------------------------------
   Small window-content helpers
   -------------------------------------------------------------------------- */

function investigationBadge(inv: Investigation): { text: string; className: string } {
  if (inv.status === 'NEEDS_REVIEW') {
    return { text: 'NEEDS REVIEW', className: ' retro-badge--danger' };
  }
  if (inv.verdict === 'REPRODUCED') {
    return { text: 'REPRODUCED', className: ' retro-badge--success' };
  }
  if (inv.verdict === 'NOT_REPRODUCED') {
    return { text: 'NOT REPRODUCED', className: ' retro-badge--warning' };
  }
  if (inv.status === 'COMPLETED') {
    return { text: 'UNTRIAGED', className: ' retro-badge--info' };
  }
  const text = (inv.verdict === 'PENDING' ? inv.status : inv.verdict).replace(/_/g, ' ');
  return {
    text,
    className: inv.verdict === 'UNCLEAR' ? ' retro-badge--danger' : '',
  };
}

function cleanupBadge(cleanup: CleanupStatus): { text: string; className: string } {
  if (cleanup === 'CONFIRMED') return { text: 'CLEANUP CONFIRMED', className: ' retro-badge--success' };
  if (cleanup === 'FAILED') return { text: 'CLEANUP FAILED', className: ' retro-badge--danger' };
  return { text: 'CLEANUP PENDING', className: ' retro-badge--warning' };
}

function PlaceholderNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="holiday-placeholder">
      <span className="retro-badge retro-badge--dark">Preview shell</span>
      <p>{children}</p>
    </div>
  );
}

interface WindowContentProps {
  investigations: Investigation[];
  telemetry: SandboxTelemetry | null;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  onInvestigationChange: (investigation: Investigation) => void;
  onOpenSecurity: (investigationId: string) => void;
  focusedSecurityId: string | null;
  selectedInvestigationId: string | null;
  onOpenTerminal: (investigationId: string) => void;
  onOpenInvestigationCentre: () => void;
  onSelectedInvestigationChange: (investigationId: string | null) => void;
}

function TerminalContent({ telemetry }: WindowContentProps) {
  const runner = telemetry?.runnerOnline ? 'Online' : telemetry ? 'Offline' : 'Checking…';
  const network = telemetry?.runnerNetworkBlocked
    ? 'Blocked'
    : telemetry
      ? 'Open'
      : 'Checking…';

  return (
    <div className="holiday-window-content">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Runner stream</p>
          <h3 className="retro-heading retro-heading--md">Runner status preview</h3>
        </div>
        <span className="retro-badge retro-badge--info">Issue #16</span>
      </div>

      <div className="holiday-kv-grid">
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner</span>
          <span className="holiday-kv__value">{runner}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Outbound network</span>
          <span className="holiday-kv__value">{network}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner env keys</span>
          <span className="holiday-kv__value">{telemetry ? telemetry.runnerEnvKeysCount : '—'}</span>
        </div>
      </div>

      <div className="holiday-empty holiday-empty--compact">
        <Terminal size={22} aria-hidden="true" />
        <p>Terminal stream not connected in this preview.</p>
        <span>The Live Terminal window and SSE event stream arrive in Issue #16. No fake log output is shown.</span>
      </div>
    </div>
  );
}

function EvidenceContent({ investigations }: WindowContentProps) {
  const latest = getLatestInvestigation(investigations);
  const verdict = latest ? investigationBadge(latest) : null;
  const cleanup = latest ? cleanupBadge(latest.cleanupStatus) : null;

  return (
    <div className="holiday-window-content">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Latest evidence</p>
          <h3 className="retro-heading retro-heading--md">Evidence summary</h3>
        </div>
        <span className="retro-badge">Preview shell</span>
      </div>

      {latest ? (
        <>
          <div className="holiday-evidence-card">
            <span className="holiday-list__eyebrow">
              {latest.repository}#{latest.issueNumber}
            </span>
            <p className="holiday-evidence-card__title">{latest.issueTitle}</p>
            <div className="retro-row">
              {verdict ? <span className={`retro-badge${verdict.className}`}>{verdict.text}</span> : null}
              {cleanup ? <span className={`retro-badge${cleanup.className}`}>{cleanup.text}</span> : null}
              {latest.packageName ? (
                <span className="retro-badge">
                  {latest.packageName}
                  {latest.reportedVersion ? `@${latest.reportedVersion}` : ''}
                </span>
              ) : null}
            </div>
          </div>
          <p className="retro-note">
            Summary read from the latest live investigation. Detailed evidence views arrive in a
            later issue.
          </p>
        </>
      ) : (
        <div className="holiday-empty">
          <FileText size={24} aria-hidden="true" />
          <p>No evidence yet.</p>
          <span>Evidence records appear here after an investigation completes.</span>
        </div>
      )}

      <PlaceholderNote>
        This window is a structural shell for Issue #14. The full Evidence Viewer arrives in a
        later issue.
      </PlaceholderNote>
    </div>
  );
}

function SecurityContent({ investigations, telemetry, focusedSecurityId }: WindowContentProps) {
  const flagged = investigations.filter(
    (inv) => inv.securityStatus === 'FLAGGED' || inv.status === 'NEEDS_REVIEW'
  ).length;
  const needsReview = investigations.filter((inv) => inv.status === 'NEEDS_REVIEW').length;
  const linked = focusedSecurityId
    ? investigations.find((inv) => inv.id === focusedSecurityId)
    : undefined;

  const coordinator = telemetry?.coordinatorOnline ? 'Online' : telemetry ? 'Offline' : 'Checking…';
  const runner = telemetry?.runnerOnline ? 'Online' : telemetry ? 'Offline' : 'Checking…';
  const network = telemetry?.runnerNetworkBlocked
    ? 'Blocked'
    : telemetry
      ? 'Open'
      : 'Checking…';

  return (
    <div className="holiday-window-content">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Air-gap boundary</p>
          <h3 className="retro-heading retro-heading--md">Security overview</h3>
        </div>
        <span className="retro-badge retro-badge--danger">
          {flagged} flagged
        </span>
      </div>

      <div className="holiday-kv-grid">
        <div className="holiday-kv">
          <span className="holiday-kv__label">Coordinator</span>
          <span className="holiday-kv__value">{coordinator}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner</span>
          <span className="holiday-kv__value">{runner}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Outbound network</span>
          <span className="holiday-kv__value">{network}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner env keys</span>
          <span className="holiday-kv__value">{telemetry ? telemetry.runnerEnvKeysCount : '—'}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Awaiting review</span>
          <span className="holiday-kv__value">{needsReview}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Flagged records</span>
          <span className="holiday-kv__value">{flagged}</span>
        </div>
      </div>

      {focusedSecurityId ? (
        linked ? (
          <div className="holiday-evidence-card holiday-security-linked" aria-label="Linked investigation">
            <span className="holiday-list__eyebrow">
              Linked from Investigation Centre · {linked.id}
            </span>
            <p className="holiday-evidence-card__title">
              {linked.repository}#{linked.issueNumber} — {linked.issueTitle || 'Untitled issue'}
            </p>
            <div className="retro-row">
              <span className="retro-badge retro-badge--danger">
                {linked.status.replace(/_/g, ' ')}
              </span>
              <span className="retro-badge retro-badge--dark">
                {linked.securityStatus.replace(/_/g, ' ')}
              </span>
              <span className="retro-badge">{linked.securityFlags.length} flags</span>
            </div>
            {linked.securityFlags.length > 0 ? (
              <ul className="holiday-flag-list" aria-label="Linked investigation security flags">
                {linked.securityFlags.map((flag, index) => (
                  <li key={`${flag.id}-${flag.category}-${index}`} className="holiday-flag">
                    <div className="holiday-flag__head">
                      <span className="retro-badge retro-badge--danger">
                        {flag.severity.replace(/_/g, ' ')}
                      </span>
                      <span className="holiday-flag__category">
                        {flag.category.replace(/_/g, ' ')}
                      </span>
                      {flag.id ? <span className="holiday-flag__id">{flag.id}</span> : null}
                    </div>
                    {flag.reason ? <p className="holiday-flag__reason">{flag.reason}</p> : null}
                    {flag.snippet ? (
                      <code className="holiday-flag__snippet">{flag.snippet}</code>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="retro-note">
                No detailed security flags are recorded for this investigation.
              </p>
            )}
            <p className="retro-note">
              This identifier links the two windows. Approval and quarantine controls remain outside
              this preview shell.
            </p>
          </div>
        ) : (
          <div className="holiday-empty holiday-empty--compact">
            <ShieldCheck size={22} aria-hidden="true" />
            <p>Linked investigation is not in the current list.</p>
            <span>Refresh the Investigation Centre to reload it.</span>
          </div>
        )
      ) : null}

      <p className="retro-note">
        Values come from the existing App-level <span className="retro-mono">/api/health</span> and
        investigation list. This shell adds no new API calls.
      </p>

      <PlaceholderNote>
        This is the Issue #14 security window shell. Full approval and quarantine controls arrive
        in a later issue.
      </PlaceholderNote>
    </div>
  );
}

function VaultContent({ investigations }: WindowContentProps) {
  const confirmed = investigations.filter((inv) => inv.cleanupStatus === 'CONFIRMED');
  const failed = investigations.filter((inv) => inv.cleanupStatus === 'FAILED').length;
  const pending = investigations.filter((inv) => inv.cleanupStatus === 'PENDING').length;

  return (
    <div className="holiday-window-content">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Cleanup ledger</p>
          <h3 className="retro-heading retro-heading--md">Cleanup summary</h3>
        </div>
        <span className="retro-badge retro-badge--success">
          {confirmed.length} confirmed
        </span>
      </div>

      <div className="holiday-kv-grid holiday-kv-grid--three">
        <div className="holiday-kv">
          <span className="holiday-kv__label">Cleanup confirmed</span>
          <span className="holiday-kv__value">{confirmed.length}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Pending</span>
          <span className="holiday-kv__value">{pending}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Failed</span>
          <span className="holiday-kv__value">{failed}</span>
        </div>
      </div>

      {confirmed.length > 0 ? (
        <ul className="holiday-list" aria-label="Confirmed cleanups">
          {confirmed.slice(0, 3).map((inv) => (
            <li key={inv.id} className="holiday-list__row">
              <div className="holiday-list__main">
                <span className="holiday-list__eyebrow">
                  {inv.repository}#{inv.issueNumber}
                </span>
                <span className="holiday-list__title">{inv.issueTitle}</span>
              </div>
              <span className="retro-badge retro-badge--success">CLEANUP CONFIRMED</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="holiday-empty holiday-empty--compact">
          <Archive size={22} aria-hidden="true" />
          <p>No confirmed cleanups yet.</p>
          <span>Runner cleanup checkpoints appear here when an investigation finishes.</span>
        </div>
      )}

      <PlaceholderNote>
        This is the Issue #14 vault shell. Evidence Vault storage and Box export arrive in a later
        issue.
      </PlaceholderNote>
    </div>
  );
}

function renderWindowContent(id: HolidayDesktopAppId, props: WindowContentProps) {
  switch (id) {
    case 'investigations':
      return (
        <InvestigationWindow
          investigations={props.investigations}
          refreshing={props.refreshing}
          historyLoading={props.telemetry === null}
          onRefresh={props.onRefresh}
          onInvestigationChange={props.onInvestigationChange}
          onOpenSecurity={props.onOpenSecurity}
          onSelectedInvestigationChange={props.onSelectedInvestigationChange}
          onOpenTerminal={props.onOpenTerminal}
        />
      );
    case 'terminal':
      return (
        <LiveTerminalWindow
          investigationId={props.selectedInvestigationId}
          investigations={props.investigations}
          onInvestigationChange={props.onInvestigationChange}
          onOpenInvestigationCentre={props.onOpenInvestigationCentre}
        />
      );
    case 'evidence':
      return <EvidenceContent {...props} />;
    case 'security':
      return <SecurityContent {...props} />;
    case 'vault':
      return <VaultContent {...props} />;
    default:
      return null;
  }
}

/* --------------------------------------------------------------------------
   Clock
   -------------------------------------------------------------------------- */

function useLocalClock(): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return now;
}

/* --------------------------------------------------------------------------
   Mascot companion
   -------------------------------------------------------------------------- */

function MascotCompanion({ investigations }: { investigations: Investigation[] }) {
  const state = useMemo(() => deriveMascotState(investigations), [investigations]);
  const meta = MASCOT_STATE_META[state];

  return (
    <aside
      className={`holiday-companion holiday-companion--${meta.tone}`}
      aria-label="TOVU investigation companion"
      data-mascot-state={state}
    >
      <div className="holiday-companion__mascot">
        <TovuMascot size={94} state={state} label={`Tovu, ${meta.label.toLowerCase()}`} />
      </div>
      <div className="holiday-companion__body">
        <div className="holiday-companion__head">
          <span className="holiday-companion__name">Tovu</span>
          <span className={`retro-badge${mascotBadgeClass(meta.tone)}`}>{meta.label}</span>
        </div>
        <p className="holiday-companion__message">{meta.message}</p>
      </div>
    </aside>
  );
}

/* --------------------------------------------------------------------------
   HolidayDesktop
   -------------------------------------------------------------------------- */

export function HolidayDesktop({
  investigations,
  telemetry,
  mode,
  onModeChange,
  onRefresh,
  onInvestigationChange,
}: HolidayDesktopProps) {
  const [windows, setWindows] = useState<WindowMap>({});
  const [draggingId, setDraggingId] = useState<HolidayDesktopAppId | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [securityFocusId, setSecurityFocusId] = useState<string | null>(null);
  const [selectedInvestigationId, setSelectedInvestigationId] = useState<string | null>(null);

  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const windowHostRefs = useRef<Partial<Record<HolidayDesktopAppId, HTMLDivElement | null>>>({});
  const iconRefs = useRef<Partial<Record<HolidayDesktopAppId, HTMLButtonElement | null>>>({});
  const taskbarRefs = useRef<Partial<Record<HolidayDesktopAppId, HTMLButtonElement | null>>>({});
  const startButtonRef = useRef<HTMLButtonElement | null>(null);
  const startMenuRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const activeId = useMemo(() => topVisibleId(windows), [windows]);
  const openApps = useMemo(() => APPS.filter((app) => Boolean(windows[app.id])), [windows]);
  const visibleApps = useMemo(
    () => openApps.filter((app) => !windows[app.id]?.minimized),
    [openApps, windows]
  );
  const now = useLocalClock();
  const timeText = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const dateText = now.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  // Compact layout: docked, stacked windows with no free-form dragging.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)');
    const update = () => setIsCompact(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // Keep the terminal's selected investigation in sync with the shared list.
  useEffect(() => {
    if (investigations.length === 0) {
      setSelectedInvestigationId(null);
      return;
    }
    if (
      selectedInvestigationId &&
      !investigations.some((inv) => inv.id === selectedInvestigationId)
    ) {
      setSelectedInvestigationId(investigations[0].id);
      return;
    }
    if (!selectedInvestigationId) {
      setSelectedInvestigationId(investigations[0].id);
    }
  }, [investigations, selectedInvestigationId]);

  // Stop any active drag on unmount.
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  // Close the Start menu on outside click or Escape.
  useEffect(() => {
    if (!startOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (startMenuRef.current?.contains(target)) return;
      if (startButtonRef.current?.contains(target)) return;
      setStartOpen(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStartOpen(false);
        startButtonRef.current?.focus({ preventScroll: true });
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    const focusTimer = window.setTimeout(() => {
      const firstItem = startMenuRef.current?.querySelector<HTMLButtonElement>(
        'button[role="menuitem"]'
      );
      firstItem?.focus({ preventScroll: true });
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [startOpen]);

  // Keep floating windows inside the workspace when the viewport changes.
  useEffect(() => {
    if (isCompact) return;

    const clampAll = () => {
      const workspace = workspaceRef.current;
      if (!workspace) return;
      const rect = workspace.getBoundingClientRect();

      setWindows((prev) => {
        let changed = false;
        const next: WindowMap = { ...prev };

        for (const app of APPS) {
          const win = prev[app.id];
          if (!win) continue;
          const host = windowHostRefs.current[app.id];
          const hostW = host?.offsetWidth ?? win.width;
          const hostH = host?.offsetHeight ?? 360;
          const maxX = Math.max(8, rect.width - hostW - 8);
          const maxY = Math.max(8, rect.height - hostH - 8);
          const nx = clamp(win.x, 8, maxX);
          const ny = clamp(win.y, 8, maxY);
          if (nx !== win.x || ny !== win.y) {
            next[app.id] = { ...win, x: nx, y: ny };
            changed = true;
          }
        }

        return changed ? next : prev;
      });
    };

    window.addEventListener('resize', clampAll);
    return () => window.removeEventListener('resize', clampAll);
  }, [isCompact]);

  const focusWindow = useCallback((id: HolidayDesktopAppId) => {
    setWindows((prev) => {
      const win = prev[id];
      if (!win) return prev;
      const top = maxZ(prev);
      if (!win.minimized && win.z === top) return prev;
      return {
        ...prev,
        [id]: { ...win, minimized: false, z: top + 1 },
      };
    });
  }, []);

  const openApp = useCallback(
    (id: HolidayDesktopAppId) => {
      setStartOpen(false);

      setWindows((prev) => {
        const existing = prev[id];
        const top = maxZ(prev);
        if (existing) {
          return { ...prev, [id]: { ...existing, minimized: false, z: top + 1 } };
        }

        const def = APPS.find((app) => app.id === id);
        if (!def) return prev;

        const workspace = workspaceRef.current;
        const rect = workspace?.getBoundingClientRect();
        const compact =
          typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
        const vw = rect?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
        const vh = rect?.height ?? (typeof window !== 'undefined' ? window.innerHeight - 120 : 720);
        const width = Math.min(def.defaultWidth, Math.max(280, vw - 32));
        const cascade = Object.keys(prev).length;
        const estHeight = 440;
        const maxX = Math.max(8, vw - width - 8);
        const maxY = Math.max(8, vh - Math.min(estHeight, vh - 24) - 8);

        const win: DesktopWindowState = {
          id,
          x: compact ? 0 : clamp(140 + cascade * 34, 8, maxX),
          y: compact ? 0 : clamp(20 + cascade * 28, 8, maxY),
          width,
          z: top + 1,
          minimized: false,
        };

        return { ...prev, [id]: win };
      });

      // Move keyboard focus into the opened window.
      window.setTimeout(() => {
        windowHostRefs.current[id]?.focus({ preventScroll: true });
      }, 30);
    },
    []
  );

  const openSecurityForInvestigation = useCallback(
    (investigationId: string) => {
      setSecurityFocusId(investigationId);
      // Reuses the existing window manager: opens, restores, raises and focuses.
      openApp('security');
    },
    [openApp]
  );

  const openTerminalForInvestigation = useCallback(
    (investigationId: string) => {
      setSelectedInvestigationId(investigationId);
      openApp('terminal');
    },
    [openApp]
  );

  const minimizeWindow = useCallback((id: HolidayDesktopAppId) => {
    setWindows((prev) => {
      const win = prev[id];
      if (!win) return prev;
      return { ...prev, [id]: { ...win, minimized: true } };
    });
    window.setTimeout(() => {
      taskbarRefs.current[id]?.focus({ preventScroll: true });
    }, 0);
  }, []);

  const closeWindow = useCallback((id: HolidayDesktopAppId) => {
    setWindows((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    window.setTimeout(() => {
      iconRefs.current[id]?.focus({ preventScroll: true });
    }, 0);
  }, []);

  const toggleTaskbarWindow = useCallback(
    (id: HolidayDesktopAppId) => {
      const win = windows[id];
      if (!win) return;
      if (win.minimized) {
        focusWindow(id);
        window.setTimeout(() => {
          windowHostRefs.current[id]?.focus({ preventScroll: true });
        }, 30);
      } else if (activeId === id) {
        minimizeWindow(id);
      } else {
        focusWindow(id);
      }
    },
    [activeId, focusWindow, minimizeWindow, windows]
  );

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, id: HolidayDesktopAppId) => {
      if (isCompact || event.button !== 0) return;
      const win = windows[id];
      const workspace = workspaceRef.current;
      if (!win || !workspace) return;

      const rect = workspace.getBoundingClientRect();
      const host = windowHostRefs.current[id];
      const hostW = host?.offsetWidth ?? win.width;
      const hostH = host?.offsetHeight ?? 360;

      focusWindow(id);

      const drag: DragState = {
        id,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: win.x,
        originY: win.y,
        minX: 8,
        maxX: Math.max(8, rect.width - hostW - 8),
        minY: 8,
        maxY: Math.max(8, rect.height - hostH - 8),
      };

      dragCleanupRef.current?.();

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== drag.pointerId) return;
        const nx = clamp(drag.originX + (moveEvent.clientX - drag.startX), drag.minX, drag.maxX);
        const ny = clamp(drag.originY + (moveEvent.clientY - drag.startY), drag.minY, drag.maxY);
        setWindows((prev) => {
          const current = prev[drag.id];
          if (!current) return prev;
          if (current.x === nx && current.y === ny) return prev;
          return { ...prev, [drag.id]: { ...current, x: nx, y: ny } };
        });
      };

      const onEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== drag.pointerId) return;
        cleanup();
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        dragCleanupRef.current = null;
        setDraggingId(null);
      };

      dragCleanupRef.current = cleanup;
      setDraggingId(id);
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // pointer capture is a nice-to-have; window listeners still track the drag
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [focusWindow, isCompact, windows]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const contentProps: WindowContentProps = {
    investigations,
    telemetry,
    onRefresh: handleRefresh,
    refreshing,
    onInvestigationChange,
    onOpenSecurity: openSecurityForInvestigation,
    focusedSecurityId: securityFocusId,
    selectedInvestigationId,
    onOpenTerminal: openTerminalForInvestigation,
    onOpenInvestigationCentre: () => openApp('investigations'),
    onSelectedInvestigationChange: setSelectedInvestigationId,
  };

  const runnerOnline = telemetry?.runnerOnline;
  const networkBlocked = telemetry?.runnerNetworkBlocked;

  return (
    <div className="retro-os holiday-os">
      <div className="holiday-desktop">
        {/* Top bar with TOVU brand, live status and the mode switcher */}
        <header className="holiday-topbar">
          <div className="holiday-topbar__brand">
            <span className="retro-shell-logo">
              <img
                src="/tovu-crest-icon.png"
                alt="TOVU crest"
                width={34}
                height={34}
                className="h-[34px] w-[34px] object-contain"
              />
            </span>
            <div>
              <p className="holiday-topbar__title">
                <span>
                  tovu<span className="retro-shell-title-dot">.</span>
                </span>
                <span className="retro-shell-edition">Holiday</span>
              </p>
              <p className="holiday-topbar__subtitle">1998 Desktop · Seasonal workspace</p>
            </div>
          </div>

          <div className="holiday-topbar__actions">
            <div className="holiday-topbar__status" aria-label="Live sandbox status">
              <span className={`holiday-status-pill${runnerOnline ? ' is-online' : ''}`}>
                <span className="holiday-status-pill__dot" aria-hidden="true" />
                {runnerOnline ? 'Runner online' : telemetry ? 'Runner offline' : 'Checking runner'}
              </span>
              <span
                className={`holiday-status-pill${networkBlocked ? ' is-secure' : ''}`}
                title="Outbound network policy"
              >
                <WifiOff size={12} aria-hidden="true" />
                {networkBlocked ? 'Network blocked' : telemetry ? 'Network open' : 'Checking network'}
              </span>
            </div>
            <InterfaceModeSwitcher mode={mode} onChange={onModeChange} variant="holiday" />
          </div>
        </header>

        {/* Desktop workspace */}
        <div
          className="holiday-workspace"
          ref={workspaceRef}
          data-dragging={draggingId ? 'true' : undefined}
          data-compact={isCompact ? 'true' : 'false'}
        >
          <HolidayWallpaper />
          <div className="holiday-wallpaper-shade" aria-hidden="true" />

          <div className="holiday-workspace__content">
            <div className="holiday-icons" role="group" aria-label="Desktop applications">
              {APPS.map((app) => {
                const Icon = app.icon;
                const win = windows[app.id];
                const isOpen = Boolean(win);
                const isActive = activeId === app.id;
                return (
                  <button
                    key={app.id}
                    ref={(element) => {
                      iconRefs.current[app.id] = element;
                    }}
                    type="button"
                    className={`holiday-icon holiday-icon--${app.accent}${isOpen ? ' is-open' : ''}${
                      isActive ? ' is-active' : ''
                    }`}
                    onClick={() => openApp(app.id)}
                    aria-label={`Open ${app.label}${isOpen ? ' (window open)' : ''}`}
                    title={`Open ${app.label}`}
                  >
                    <span className="holiday-icon__tile">
                      <Icon size={24} strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="holiday-icon__label">{app.label}</span>
                    {isOpen ? <span className="holiday-icon__open" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>

            <MascotCompanion investigations={investigations} />
          </div>

          {/* Floating windows */}
          <div className="holiday-window-layer">
            {visibleApps.map((app) => {
              const win = windows[app.id];
              if (!win) return null;
              const Icon = app.icon;
              const active = activeId === app.id;
              const hostStyle: React.CSSProperties = isCompact
                ? { zIndex: win.z }
                : { left: win.x, top: win.y, width: win.width, zIndex: win.z };

              return (
                <div
                  key={app.id}
                  ref={(element) => {
                    windowHostRefs.current[app.id] = element;
                  }}
                  className="holiday-window-host"
                  data-app={app.id}
                  data-active={active ? 'true' : 'false'}
                  data-dragging={draggingId === app.id ? 'true' : undefined}
                  tabIndex={-1}
                  style={hostStyle}
                  onPointerDownCapture={() => focusWindow(app.id)}
                  onFocusCapture={() => focusWindow(app.id)}
                >
                  <RetroWindow
                    title={app.label}
                    icon={<Icon size={15} />}
                    active={active}
                    dragging={draggingId === app.id}
                    onMinimize={() => minimizeWindow(app.id)}
                    onClose={() => closeWindow(app.id)}
                    onTitleBarPointerDown={
                      isCompact ? undefined : (event) => startDrag(event, app.id)
                    }
                  >
                    {renderWindowContent(app.id, contentProps)}
                  </RetroWindow>
                </div>
              );
            })}
          </div>
        </div>

        {/* Start menu */}
        {startOpen ? (
          <div
            ref={startMenuRef}
            id="holiday-start-menu"
            className="holiday-start-menu"
            role="menu"
            aria-label="Start menu"
          >
            <div className="holiday-start-menu__header">
              <img
              src="/tovu-crest-icon.png"
              alt="TOVU crest"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
              <div>
                <p className="holiday-start-menu__title">
                  tovu<span className="retro-shell-title-dot">.</span> Holiday
                </p>
                <p className="holiday-start-menu__subtitle">Desktop applications</p>
              </div>
            </div>

            <div className="holiday-start-menu__items">
              {APPS.map((app) => {
                const Icon = app.icon;
                const isOpen = Boolean(windows[app.id]);
                return (
                  <button
                    key={app.id}
                    type="button"
                    role="menuitem"
                    className="holiday-start-menu__item"
                    onClick={() => openApp(app.id)}
                  >
                    <span className={`holiday-start-menu__icon holiday-accent--${app.accent}`}>
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="holiday-start-menu__text">
                      <span className="holiday-start-menu__label">{app.label}</span>
                      <span className="holiday-start-menu__desc">{app.description}</span>
                    </span>
                    {isOpen ? <span className="holiday-start-menu__open">Open</span> : null}
                  </button>
                );
              })}
            </div>

            <div className="holiday-start-menu__footer">
              <span>TOVU Holiday workspace</span>
              <span className="retro-badge retro-badge--dark">1998 Edition</span>
            </div>
          </div>
        ) : null}

        {/* Taskbar */}
        <footer className="holiday-taskbar" aria-label="Taskbar">
          <button
            ref={startButtonRef}
            type="button"
            className={`holiday-taskbar__start${startOpen ? ' is-open' : ''}`}
            onClick={() => setStartOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={startOpen}
            aria-controls="holiday-start-menu"
          >
            <img
              src="/tovu-crest-icon.png"
              alt=""
              width={16}
              height={16}
              aria-hidden="true"
              className="h-4 w-4 object-contain"
            />
            <span>Start</span>
          </button>

          <div className="holiday-taskbar__divider" aria-hidden="true" />

          <div className="holiday-taskbar__windows" role="group" aria-label="Open windows">
            {openApps.length === 0 ? (
              <span className="holiday-taskbar__hint">No open windows</span>
            ) : (
              openApps.map((app) => {
                const Icon = app.icon;
                const win = windows[app.id];
                if (!win) return null;
                const active = activeId === app.id;
                return (
                  <button
                    key={app.id}
                    ref={(element) => {
                      taskbarRefs.current[app.id] = element;
                    }}
                    type="button"
                    className={`holiday-taskbar__window${active ? ' is-active' : ''}${
                      win.minimized ? ' is-minimized' : ''
                    }`}
                    onClick={() => toggleTaskbarWindow(app.id)}
                    aria-label={`${app.label}${
                      active ? ' (active)' : win.minimized ? ' (minimised)' : ''
                    }`}
                    title={
                      active
                        ? `Minimise ${app.label}`
                        : win.minimized
                          ? `Restore ${app.label}`
                          : `Focus ${app.label}`
                    }
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span className="holiday-taskbar__window-label">{app.label}</span>
                  </button>
                );
              })
            )}
          </div>

          <div className="holiday-taskbar__spacer" />

          <time
            className="holiday-clock"
            dateTime={now.toISOString()}
            aria-label={`Local time ${timeText}, ${dateText}`}
          >
            <span className="holiday-clock__time">{timeText}</span>
            <span className="holiday-clock__date">{dateText}</span>
          </time>
        </footer>
      </div>
    </div>
  );
}

export default HolidayDesktop;
