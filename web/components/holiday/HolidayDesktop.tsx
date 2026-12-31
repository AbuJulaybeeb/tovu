import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  FileSearch,
  FileText,
  LogOut,
  ShieldCheck,
  Terminal,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import type { Investigation, SandboxTelemetry } from '../../../shared/types.js';
import { AccountButton, useLogOut } from '../../auth.js';
import { TovuLogo } from '../TovuLogo.js';
import { InterfaceModeSwitcher, type InterfaceMode } from '../InterfaceModeSwitcher.js';
import { RetroWindow } from './RetroWindow.js';
import { InvestigationWindow } from './InvestigationWindow.js';
import { LiveTerminalWindow } from './LiveTerminalWindow.js';
import { EvidenceWindow } from './EvidenceWindow.js';
import { SecurityWindow } from './SecurityWindow.js';
import { VaultWindow } from './VaultWindow.js';
import { TovuMascot } from './TovuMascot.js';
import { HolidayWallpaper } from './HolidayWallpaper.js';
import {
  MASCOT_STATE_META,
  deriveMascotState,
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
    description: 'Live log of each investigation',
    icon: Terminal,
    accent: 'emerald',
    defaultWidth: 480,
  },
  {
    id: 'evidence',
    label: 'Evidence Viewer',
    description: 'Verdict, runs and reproduction test',
    icon: FileText,
    accent: 'sky',
    defaultWidth: 560,
  },
  {
    id: 'security',
    label: 'Security Centre',
    description: 'Review flagged reports',
    icon: ShieldCheck,
    accent: 'crimson',
    defaultWidth: 560,
  },
  {
    id: 'vault',
    label: 'Evidence Vault',
    description: 'Past investigations, replies and Box',
    icon: Archive,
    accent: 'gold',
    defaultWidth: 560,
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

interface WindowContentProps {
  investigations: Investigation[];
  telemetry: SandboxTelemetry | null;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  onInvestigationChange: (investigation: Investigation) => void;
  onOpenSecurity: (investigationId: string) => void;
  focusedSecurityId: string | null;
  evidenceId: string | null;
  onSelectEvidence: (investigationId: string) => void;
  onSelectSecurity: (investigationId: string) => void;
  onOpenEvidence: (investigationId: string) => void;
  selectedInvestigationId: string | null;
  onOpenTerminal: (investigationId: string) => void;
  onOpenInvestigationCentre: () => void;
  onSelectedInvestigationChange: (investigationId: string | null) => void;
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
      return (
        <EvidenceWindow
          investigations={props.investigations}
          investigationId={props.evidenceId ?? props.selectedInvestigationId}
          onSelect={props.onSelectEvidence}
        />
      );
    case 'security':
      return (
        <SecurityWindow
          investigations={props.investigations}
          telemetry={props.telemetry}
          investigationId={props.focusedSecurityId}
          onSelect={props.onSelectSecurity}
          onInvestigationChange={props.onInvestigationChange}
          onOpenTerminal={props.onOpenTerminal}
        />
      );
    case 'vault':
      return (
        <VaultWindow
          investigations={props.investigations}
          onInvestigationChange={props.onInvestigationChange}
          onOpenEvidence={props.onOpenEvidence}
        />
      );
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

/** Below 900px windows are stacked in one column, so an opened one can be off screen. */
function revealWindow(host: HTMLElement | null | undefined): void {
  if (!host) return;
  host.focus({ preventScroll: true });
  if (window.matchMedia('(max-width: 900px)').matches) host.scrollIntoView({ block: 'start' });
}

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
  const [evidenceId, setEvidenceId] = useState<string | null>(null);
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
  const account = useLogOut();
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
        revealWindow(windowHostRefs.current[id]);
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

  const openEvidenceForInvestigation = useCallback(
    (investigationId: string) => {
      setEvidenceId(investigationId);
      openApp('evidence');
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
      if (!win.minimized && activeId === id) {
        minimizeWindow(id);
      } else {
        focusWindow(id);
        window.setTimeout(() => {
          revealWindow(windowHostRefs.current[id]);
        }, 30);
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
    evidenceId,
    onSelectEvidence: setEvidenceId,
    onSelectSecurity: setSecurityFocusId,
    onOpenEvidence: openEvidenceForInvestigation,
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
            <TovuLogo size={36} onDark />
            <div>
              <p className="holiday-topbar__title">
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
            <AccountButton className="retro-btn retro-btn--primary retro-btn--sm" />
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
              <TovuLogo size={30} onDark />
              <div>
                <p className="holiday-start-menu__title">Holiday</p>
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
              {account.signedIn ? (
                <button
                  type="button"
                  role="menuitem"
                  className="holiday-start-menu__item"
                  disabled={account.busy}
                  onClick={() => void account.logOut()}
                >
                  <span className="holiday-start-menu__icon holiday-accent--crimson">
                    <LogOut size={17} aria-hidden="true" />
                  </span>
                  <span className="holiday-start-menu__text">
                    <span className="holiday-start-menu__label">{account.busy ? 'Logging out…' : 'Log out'}</span>
                    <span className="holiday-start-menu__desc">
                      {account.error ? <span role="alert">{account.error}</span> : 'Return to the landing page'}
                    </span>
                  </span>
                </button>
              ) : null}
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
              src="/favicon.png"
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
