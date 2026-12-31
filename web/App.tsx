import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Investigation, InvestigationStatus, SandboxTelemetry } from '../shared/types.js';
import { LandingPage } from './components/LandingPage.js';
import { useAccountGate, useOnSignOut } from './auth.js';
import { CurveWorkspace } from './components/CurveWorkspace.js';
import { HolidayDesktop } from './components/holiday/HolidayDesktop.js';
import {
  InterfaceModeSwitcher,
  INTERFACE_MODE_STORAGE_KEY,
  type InterfaceMode,
} from './components/InterfaceModeSwitcher.js';
import './components/InterfaceTransition.css';

const ACTIVE_STATUSES = new Set<InvestigationStatus>(['QUEUED', 'ANALYSING', 'INSPECTING', 'PREPARING', 'EXECUTING', 'EVALUATING']);

function readStoredMode(): InterfaceMode {
  try {
    const stored = window.localStorage.getItem(INTERFACE_MODE_STORAGE_KEY);
    return stored === 'holiday' || stored === 'modern' ? stored : 'modern';
  } catch {
    return 'modern';
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [mode, setMode] = useState<InterfaceMode>(readStoredMode);
  const [view, setView] = useState<'landing' | 'app'>('landing');
  const [prefillUrl, setPrefillUrl] = useState<string | undefined>(undefined);
  const [telemetry, setTelemetry] = useState<SandboxTelemetry | null>(null);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(INTERFACE_MODE_STORAGE_KEY, mode);
    } catch {
      // storage unavailable (private mode); mode still works for this session
    }
  }, [mode]);

  // Single source of live state and polling for both interface modes.
  const fetchHealthAndList = useCallback(async () => {
    try {
      const [hRes, lRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/investigations'),
      ]);
      if (hRes.ok) setTelemetry((await hRes.json()) as SandboxTelemetry);
      if (lRes.ok) {
        const data = (await lRes.json()) as { investigations: Investigation[] };
        setInvestigations(data.investigations);
      }
    } catch {
      // Keep the list on screen, but never claim a server that did not answer is online.
      setTelemetry((last) => last && { ...last, coordinatorOnline: false, runnerOnline: false });
    }
  }, []);

  useEffect(() => {
    void fetchHealthAndList();
  }, [fetchHealthAndList]);

  // Views without a live log only learn of progress here, so look more often while a job runs.
  const running = investigations.some((i) => ACTIVE_STATUSES.has(i.status));
  useEffect(() => {
    const interval = setInterval(() => void fetchHealthAndList(), running ? 3000 : 12000);
    return () => clearInterval(interval);
  }, [fetchHealthAndList, running]);

  // Shared state update for Holiday investigation submission and SSE state frames.
  // No second store and no extra polling interval are added.
  const handleInvestigationChange = useCallback((updated: Investigation) => {
    setInvestigations((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      return exists
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...prev];
    });
  }, []);

  // Move keyboard focus to the newly active mode's switcher so focus is not
  // lost when the previous pane becomes inert.
  const previousMode = useRef(mode);
  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    const paneName = mode === 'holiday' ? 'holiday' : 'core';
    const activeButton = document.querySelector<HTMLButtonElement>(
      `[data-interface-pane="${paneName}"] button[aria-pressed="true"]`
    );
    activeButton?.focus({ preventScroll: true });
  }, [mode]);

  const { requireAccount, waiting } = useAccountGate();
  const handleLaunchApp = (url?: string) =>
    requireAccount(() => {
      setPrefillUrl(url);
      setView('app');
      window.scrollTo({ top: 0 });
    });

  // The landing page belongs to Modern Curve, so leave Holiday as well.
  const returnToLanding = useCallback(() => {
    setPrefillUrl(undefined);
    setView('landing');
    setMode('modern');
    window.scrollTo({ top: 0 });
  }, []);
  useOnSignOut(returnToLanding);

  const modeSwitcher = (
    <InterfaceModeSwitcher
      mode={mode}
      onChange={setMode}
      variant="modern"
      darkMode={darkMode}
    />
  );

  const isHoliday = mode === 'holiday';

  return (
    <div className="interface-stack" data-mode={mode}>
      {/* Core workspace stays mounted so its state and SSE connection survive
          a switch to Holiday and back. */}
      <div
        className="interface-pane"
        data-interface-pane="core"
        data-active={!isHoliday}
        aria-hidden={isHoliday ? true : undefined}
        inert={isHoliday ? true : undefined}
      >
        {view === 'landing' ? (
          <LandingPage
            onLaunchApp={handleLaunchApp}
            launching={waiting}
            telemetry={telemetry}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            modeSwitcher={modeSwitcher}
          />
        ) : (
          <CurveWorkspace
            onBackToLanding={() => {
              setView('landing');
              window.scrollTo({ top: 0 });
            }}
            telemetry={telemetry}
            investigations={investigations}
            setInvestigations={setInvestigations}
            onRefresh={fetchHealthAndList}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            initialIssueUrl={prefillUrl}
            modeSwitcher={modeSwitcher}
            sidebarModeSwitcher={<InterfaceModeSwitcher mode={mode} onChange={setMode} variant="modern" darkMode />}
            onHolidayMode={() => setMode('holiday')}
          />
        )}
      </div>

      <div
        className="interface-pane"
        data-interface-pane="holiday"
        data-active={isHoliday}
        aria-hidden={!isHoliday ? true : undefined}
        inert={!isHoliday ? true : undefined}
      >
        <HolidayDesktop
          investigations={investigations}
          telemetry={telemetry}
          mode={mode}
          onModeChange={setMode}
          onRefresh={fetchHealthAndList}
          onInvestigationChange={handleInvestigationChange}
        />
      </div>
    </div>
  );
}
