import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  FileSearch,
  Info,
  KeyRound,
  Lock,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Terminal,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type { CleanupStatus, Investigation, SandboxTelemetry } from '../../../shared/types.js';
import { TovuLogo } from '../TovuLogo.js';
import { RetroButton } from './RetroButton.js';
import { RetroWindow } from './RetroWindow.js';
import { TovuMascot } from './TovuMascot.js';
import { InterfaceModeSwitcher, type InterfaceMode } from '../InterfaceModeSwitcher.js';

interface HolidayShellProps {
  /** Live investigations owned by App.tsx. */
  investigations: Investigation[];
  /** Live sandbox telemetry owned by App.tsx. */
  telemetry: SandboxTelemetry | null;
  /** Active interface mode (always 'holiday' when mounted). */
  mode: InterfaceMode;
  /** Switch interface mode; owned by App.tsx. */
  onModeChange: (mode: InterfaceMode) => void;
  /** Re-run the existing App.tsx health/list fetch. Does not add polling. */
  onRefresh: () => Promise<void>;
}

const STATUS_SAMPLES: Array<{ label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'neutral' }> = [
  { label: 'ANALYSING', tone: 'info' },
  { label: 'NEEDS_REVIEW', tone: 'danger' },
  { label: 'REPRODUCED', tone: 'success' },
  { label: 'NOT_REPRODUCED', tone: 'warning' },
  { label: 'CONFIRMED', tone: 'neutral' },
];

function statusTone(inv: Investigation): string {
  if (inv.verdict === 'REPRODUCED') return ' retro-badge--success';
  if (inv.verdict === 'NOT_REPRODUCED') return ' retro-badge--warning';
  if (inv.status === 'NEEDS_REVIEW' || inv.securityStatus === 'FLAGGED') return ' retro-badge--danger';
  if (inv.status === 'COMPLETED') return ' retro-badge--info';
  return '';
}

function cleanupTone(cleanup: CleanupStatus): string {
  if (cleanup === 'CONFIRMED') return ' retro-badge--success';
  if (cleanup === 'FAILED') return ' retro-badge--danger';
  return ' retro-badge--warning';
}

/**
 * Holiday workspace shell for Issue #13.
 * It reads live state from App.tsx and previews the refined RetroWindow,
 * RetroButton, status and table styling. The full desktop (apps, taskbar,
 * Start menu, draggable windows, Live Terminal) arrives in Issue #14.
 */
export function HolidayShell({
  investigations,
  telemetry,
  mode,
  onModeChange,
  onRefresh,
}: HolidayShellProps) {
  const [windowVisible, setWindowVisible] = useState(true);
  const [windowMinimized, setWindowMinimized] = useState(false);
  const [showcaseVisible, setShowcaseVisible] = useState(true);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeSample, setActiveSample] = useState('all');

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleLoadingDemo = () => {
    setLoadingDemo(true);
    window.setTimeout(() => setLoadingDemo(false), 1400);
  };

  const recent = investigations.slice(0, 4);

  const runnerValue = telemetry?.runnerOnline ? 'Online' : telemetry ? 'Offline' : 'Checking…';
  const networkValue = telemetry?.runnerNetworkBlocked
    ? 'Blocked'
    : telemetry
      ? 'Open'
      : 'Checking…';

  return (
    <div className="retro-os">
      <div className="retro-desktop">
        <div className="retro-desktop__glow" aria-hidden="true" />
        <div className="retro-desktop__grain" aria-hidden="true" />

        <div className="retro-desktop__inner">
          {/* Header with brand and mode switcher */}
          <header className="retro-shell-top">
            <div className="retro-shell-brand">
              <span className="retro-shell-logo">
                <TovuLogo size={36} />
              </span>
              <div>
                <p className="retro-shell-title">
                  <span>
                    tovu<span className="retro-shell-title-dot">.</span>
                  </span>
                  <span className="retro-shell-edition">Holiday</span>
                </p>
                <p className="retro-shell-subtitle">Seasonal workspace · 1998 Edition</p>
              </div>
            </div>

            <InterfaceModeSwitcher mode={mode} onChange={onModeChange} variant="holiday" />
          </header>

          {/* Hero with mascot */}
          <section className="retro-hero" aria-labelledby="holiday-hero-title">
            <div className="retro-hero__copy">
              <p className="retro-eyebrow">Winter investigation workspace</p>
              <h1 id="holiday-hero-title" className="retro-hero__title">
                Reproduce the bug. <span className="retro-hero__accent">Not the risk.</span>
              </h1>
              <p className="retro-hero__text">
                The same TOVU workspace, dressed for the season. Live investigations and
                air-gapped runner telemetry stay in sync with TOVU Core. The full desktop,
                investigation windows and Live Terminal arrive in the next issues.
              </p>
              <div className="retro-hero__chips">
                <span className="retro-chip">
                  <ShieldCheck size={13} aria-hidden="true" />
                  Air-gapped runner
                </span>
                <span className="retro-chip">
                  <Snowflake size={13} aria-hidden="true" />
                  Shared live state
                </span>
              </div>
            </div>

            <figure className="retro-mascot-card">
              <TovuMascot size={172} />
              <figcaption className="retro-mascot-card__caption">
                Tovu · Investigation companion
              </figcaption>
            </figure>
          </section>

          {/* Main preview window */}
          {windowVisible ? (
            windowMinimized ? (
              <div className="retro-restore-bar">
                <span>Holiday Workspace Preview is minimized.</span>
                <RetroButton size="sm" variant="secondary" onClick={() => setWindowMinimized(false)}>
                  Restore window
                </RetroButton>
              </div>
            ) : (
              <RetroWindow
                title="Holiday Workspace Preview"
                icon={<Snowflake size={15} />}
                active
                onMinimize={() => setWindowMinimized(true)}
                onClose={() => setWindowVisible(false)}
              >
                <div className="retro-stack">
                  <div className="retro-spread">
                    <div>
                      <p className="retro-eyebrow">Workspace link</p>
                      <h2 className="retro-heading retro-heading--lg" style={{ marginTop: 4 }}>
                        Live state, shared with TOVU Core.
                      </h2>
                    </div>
                    <span className="retro-badge retro-badge--success">
                      <span className="retro-live-dot" aria-hidden="true" />
                      Connected
                    </span>
                  </div>

                  <div className="retro-stat-grid">
                    <div className="retro-stat">
                      <div className="retro-stat__top">
                        <span className="retro-stat__label">Investigations</span>
                        <span className="retro-stat__icon retro-stat__icon--lemon" aria-hidden="true">
                          <FileSearch size={14} />
                        </span>
                      </div>
                      <span className="retro-stat__value">{investigations.length}</span>
                    </div>
                    <div className="retro-stat">
                      <div className="retro-stat__top">
                        <span className="retro-stat__label">Sandbox runner</span>
                        <span className="retro-stat__icon retro-stat__icon--emerald" aria-hidden="true">
                          <Server size={14} />
                        </span>
                      </div>
                      <span className="retro-stat__value retro-stat__value--sm">{runnerValue}</span>
                    </div>
                    <div className="retro-stat">
                      <div className="retro-stat__top">
                        <span className="retro-stat__label">Outbound network</span>
                        <span className="retro-stat__icon retro-stat__icon--crimson" aria-hidden="true">
                          <WifiOff size={14} />
                        </span>
                      </div>
                      <span className="retro-stat__value retro-stat__value--sm">{networkValue}</span>
                    </div>
                    <div className="retro-stat">
                      <div className="retro-stat__top">
                        <span className="retro-stat__label">Runner env keys</span>
                        <span className="retro-stat__icon" aria-hidden="true">
                          <KeyRound size={14} />
                        </span>
                      </div>
                      <span className="retro-stat__value">
                        {telemetry ? telemetry.runnerEnvKeysCount : '—'}
                      </span>
                    </div>
                  </div>

                  <p className="retro-note">
                    These values come from the existing App-level fetch every 12 seconds. Switching
                    modes keeps this state and does not start a second poll.
                  </p>

                  <hr className="retro-divider" />

                  <div className="retro-row">
                    <RetroButton
                      variant="primary"
                      icon={<ArrowRight size={15} />}
                      onClick={() => onModeChange('modern')}
                    >
                      Open Modern Curve Workspace
                    </RetroButton>
                    <RetroButton
                      variant="secondary"
                      icon={<RefreshCw size={15} />}
                      loading={refreshing}
                      onClick={() => void handleRefresh()}
                    >
                      {refreshing ? 'Refreshing' : 'Refresh status'}
                    </RetroButton>
                    <RetroButton
                      variant="ghost"
                      iconOnly
                      aria-label="About the Holiday preview"
                      tooltip="Holiday preview shell for Issue #13"
                      icon={<Info size={16} />}
                    />
                  </div>
                </div>
              </RetroWindow>
            )
          ) : (
            <div className="retro-restore-bar">
              <span>Holiday Workspace Preview is closed.</span>
              <RetroButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setWindowVisible(true);
                  setWindowMinimized(false);
                }}
              >
                Reopen window
              </RetroButton>
            </div>
          )}

          {/* Component preview window */}
          {showcaseVisible ? (
            <RetroWindow
              title="Component Preview"
              icon={<Activity size={15} />}
              active={!windowVisible || windowMinimized}
              onClose={() => setShowcaseVisible(false)}
            >
              <div className="retro-stack">
                {/* Buttons */}
                <div>
                  <p className="retro-eyebrow">Controls</p>
                  <h2 className="retro-heading retro-heading--md" style={{ margin: '4px 0 10px' }}>
                    Button variants and states
                  </h2>
                  <div className="retro-row">
                    <RetroButton variant="primary" icon={<Play size={14} />} onClick={handleLoadingDemo}>
                      Primary action
                    </RetroButton>
                    <RetroButton variant="secondary" onClick={() => setActiveSample('all')}>
                      Secondary
                    </RetroButton>
                    <RetroButton
                      variant="ghost"
                      icon={<Terminal size={14} />}
                      onClick={() => setActiveSample('all')}
                    >
                      Ghost action
                    </RetroButton>
                    <RetroButton
                      variant="destructive"
                      icon={<Trash2 size={14} />}
                      onClick={() => setActiveSample('all')}
                    >
                      Destructive
                    </RetroButton>
                    <RetroButton
                      variant="secondary"
                      size="sm"
                      icon={<Lock size={13} />}
                      loading={loadingDemo}
                      onClick={handleLoadingDemo}
                    >
                      {loadingDemo ? 'Working' : 'Test loading'}
                    </RetroButton>
                    <RetroButton
                      variant="secondary"
                      size="sm"
                      iconOnly
                      aria-label="Search investigations"
                      tooltip="Search investigations"
                      icon={<Search size={14} />}
                      onClick={() => setActiveSample('all')}
                    />
                    <RetroButton variant="secondary" size="sm" disabled>
                      Disabled
                    </RetroButton>
                    <RetroButton
                      variant="secondary"
                      size="sm"
                      pressed={activeSample === 'all'}
                      onClick={() => setActiveSample(activeSample === 'all' ? 'none' : 'all')}
                    >
                      Toggle
                    </RetroButton>
                  </div>
                </div>

                <hr className="retro-divider" />

                {/* Status badges */}
                <div>
                  <p className="retro-eyebrow">Status language</p>
                  <div className="retro-row" style={{ marginTop: 10 }}>
                    {STATUS_SAMPLES.map((s) => (
                      <span
                        key={s.label}
                        className={`retro-badge${
                          s.tone === 'neutral' ? '' : ` retro-badge--${s.tone}`
                        }`}
                      >
                        {s.label}
                      </span>
                    ))}
                  </div>
                </div>

                <hr className="retro-divider" />

                {/* Structured data preview */}
                <div>
                  <p className="retro-eyebrow">Structured data</p>
                  <h2 className="retro-heading retro-heading--md" style={{ margin: '4px 0 10px' }}>
                    Recent investigations
                  </h2>
                  {recent.length === 0 ? (
                    <div className="retro-panel retro-panel--sunken">
                      <p className="retro-note">
                        No investigations yet. Switch to TOVU Core and submit a GitHub issue URL.
                        The record will show here after the next refresh.
                      </p>
                    </div>
                  ) : (
                    <div className="retro-scroll-x retro-panel" style={{ padding: 0, overflow: 'hidden' }}>
                      <table className="retro-table">
                        <thead>
                          <tr>
                            <th scope="col">Issue</th>
                            <th scope="col">Verdict</th>
                            <th scope="col">Cleanup</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recent.map((inv) => (
                            <tr key={inv.id}>
                              <td>
                                <span
                                  className="retro-mono"
                                  style={{
                                    display: 'block',
                                    fontSize: 10.5,
                                    letterSpacing: '0.04em',
                                    color: 'var(--retro-ink-on-dark-muted)',
                                  }}
                                >
                                  {inv.repository}#{inv.issueNumber}
                                </span>
                                <span style={{ fontWeight: 600 }}>{inv.issueTitle}</span>
                              </td>
                              <td>
                                <span className={`retro-badge${statusTone(inv)}`}>
                                  {inv.verdict === 'PENDING'
                                    ? inv.status.replace(/_/g, ' ')
                                    : inv.verdict.replace(/_/g, ' ')}
                                </span>
                              </td>
                              <td>
                                <span className={`retro-badge${cleanupTone(inv.cleanupStatus)}`}>
                                  {inv.cleanupStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </RetroWindow>
          ) : (
            <div className="retro-restore-bar">
              <span>Component Preview is closed.</span>
              <RetroButton size="sm" variant="secondary" onClick={() => setShowcaseVisible(true)}>
                Reopen showcase
              </RetroButton>
            </div>
          )}

          {/* Footer */}
          <footer className="retro-footer">
            <span>TOVU · HOLIDAY WORKSPACE · PREVIEW BUILD 1998.1</span>
            <span className="retro-badge retro-badge--dark">
              <ShieldAlert size={11} aria-hidden="true" />
              Air-gapped runner
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default HolidayShell;
