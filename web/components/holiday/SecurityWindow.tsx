import React, { useState } from 'react';
import { AlertTriangle, ShieldCheck, ShieldX, Terminal } from 'lucide-react';
import type { Investigation, SandboxTelemetry } from '../../../shared/types.js';
import { reviewInvestigation } from '../../actions.js';
import { AlertBox } from './InvestigationWindow.js';
import { RetroButton } from './RetroButton.js';
import { cleanupBadge, investigationBadge } from './investigationBadges.js';

interface SecurityWindowProps {
  investigations: Investigation[];
  telemetry: SandboxTelemetry | null;
  investigationId: string | null;
  onSelect: (investigationId: string) => void;
  onInvestigationChange: (investigation: Investigation) => void;
  onOpenTerminal: (investigationId: string) => void;
}

function ReviewPanel({
  inv,
  onInvestigationChange,
  onOpenTerminal,
}: Pick<SecurityWindowProps, 'onInvestigationChange' | 'onOpenTerminal'> & { inv: Investigation }) {
  const [busy, setBusy] = useState<'approve' | 'quarantine' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const badge = investigationBadge(inv);
  const cleanup = cleanupBadge(inv.cleanupStatus);

  const review = async (action: 'approve' | 'quarantine') => {
    setBusy(action);
    setError(null);
    try {
      onInvestigationChange(await reviewInvestigation(inv.id, action));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The review could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="holiday-evidence-card holiday-security-linked" aria-label={`Review ${inv.id}`}>
      <span className="holiday-list__eyebrow">
        {inv.id} · {inv.repository}#{inv.issueNumber}
      </span>
      <p className="holiday-evidence-card__title">{inv.issueTitle || 'Untitled issue'}</p>
      <div className="retro-row">
        <span className={`retro-badge${badge.className}`}>{badge.text}</span>
        {inv.securityStatus === 'APPROVED_BY_HUMAN' ? (
          <span className="retro-badge retro-badge--info">APPROVED BY HUMAN</span>
        ) : null}
        {inv.reportedRuns ? (
          <span className={`retro-badge${cleanup.className}`}>
            {cleanup.text}
            {inv.cleanupCheckpointId ? ` · ${inv.cleanupCheckpointId}` : ''}
          </span>
        ) : null}
      </div>

      {inv.securityFlags.length > 0 ? (
        <ul className="holiday-flag-list" aria-label="Security flags">
          {inv.securityFlags.map((flag, index) => (
            <li key={`${flag.id}-${index}`} className="holiday-flag">
              <div className="holiday-flag__head">
                <span className="retro-badge retro-badge--danger">{flag.severity}</span>
                <span className="holiday-flag__category">{flag.category.replace(/_/g, ' ')}</span>
                <span className="holiday-flag__id">{flag.id}</span>
              </div>
              <p className="holiday-flag__reason">{flag.reason}</p>
              <code className="holiday-flag__snippet">{flag.snippet}</code>
            </li>
          ))}
        </ul>
      ) : (
        <p className="retro-note">No security flags were raised for this investigation.</p>
      )}

      {inv.status === 'NEEDS_REVIEW' && inv.securityStatus !== 'QUARANTINED' ? (
        <>
          <p className="retro-note">
            Nothing has run yet. Approving runs the test on the isolated Runner; quarantining makes sure it never runs.
          </p>
          <div className="retro-row">
            <RetroButton
              variant="primary"
              size="sm"
              icon={<ShieldCheck size={14} />}
              loading={busy === 'approve'}
              disabled={busy !== null}
              onClick={() => void review('approve')}
            >
              Approve run
            </RetroButton>
            <RetroButton
              variant="destructive"
              size="sm"
              icon={<ShieldX size={14} />}
              loading={busy === 'quarantine'}
              disabled={busy !== null}
              onClick={() => void review('quarantine')}
            >
              Quarantine
            </RetroButton>
          </div>
        </>
      ) : inv.securityStatus === 'APPROVED_BY_HUMAN' ? (
        <div>
          <RetroButton size="sm" icon={<Terminal size={14} />} onClick={() => onOpenTerminal(inv.id)}>
            Open in Live Terminal
          </RetroButton>
        </div>
      ) : null}

      {error ? (
        <AlertBox tone="danger" icon={AlertTriangle} title="Review not saved" role="alert">
          <p>{error}</p>
        </AlertBox>
      ) : null}
    </section>
  );
}

export function SecurityWindow({
  investigations,
  telemetry,
  investigationId,
  onSelect,
  onInvestigationChange,
  onOpenTerminal,
}: SecurityWindowProps) {
  const flagged = investigations.filter((i) => i.securityFlags.length > 0);
  const awaiting = flagged.filter((i) => i.status === 'NEEDS_REVIEW' && i.securityStatus !== 'QUARANTINED');
  const selected = investigations.find((i) => i.id === investigationId) ?? awaiting[0] ?? flagged[0];
  // A quarantined report never ran, so it left nothing to clean up.
  const cleaned = investigations.filter((i) => i.reportedRuns);
  const show = (value: string | number | undefined) => (telemetry ? value : 'Checking…');

  return (
    <div className="holiday-window-content">
      <div className="holiday-content-head">
        <div>
          <p className="retro-eyebrow">Human review</p>
          <h3 className="retro-heading retro-heading--md">Security review</h3>
        </div>
        <span className={`retro-badge${awaiting.length > 0 ? ' retro-badge--danger' : ' retro-badge--success'}`}>
          {awaiting.length} awaiting review
        </span>
      </div>

      <div className="holiday-kv-grid holiday-kv-grid--three" aria-label="Runner isolation">
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner</span>
          <span className="holiday-kv__value">{show(telemetry?.runnerOnline ? 'Online' : 'Offline')}</span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Outbound network</span>
          <span className="holiday-kv__value">
            {show(!telemetry?.runnerOnline ? 'Unknown' : telemetry.runnerNetworkBlocked ? 'Blocked' : 'Open')}
          </span>
        </div>
        <div className="holiday-kv">
          <span className="holiday-kv__label">Runner API keys</span>
          <span className="holiday-kv__value">{show(telemetry?.runnerOnline ? telemetry.runnerEnvKeysCount : 'Unknown')}</span>
        </div>
      </div>

      {selected ? (
        <ReviewPanel
          key={selected.id}
          inv={selected}
          onInvestigationChange={onInvestigationChange}
          onOpenTerminal={onOpenTerminal}
        />
      ) : (
        <div className="holiday-empty holiday-empty--compact">
          <ShieldCheck size={22} aria-hidden="true" />
          <p>Nothing flagged.</p>
          <span>Reports with suspicious content stop here for your decision before anything runs.</span>
        </div>
      )}

      {flagged.length > 1 ? (
        <section aria-label="Flagged investigations">
          <p className="retro-eyebrow">All flagged investigations</p>
          <ul className="holiday-list holiday-scroll">
            {flagged.map((i) => {
              const badge = investigationBadge(i);
              return (
                <li key={i.id}>
                  <button
                    type="button"
                    className="holiday-list__row holiday-list__row--button"
                    aria-pressed={i.id === selected?.id}
                    onClick={() => onSelect(i.id)}
                  >
                    <span className="holiday-list__main">
                      <span className="holiday-list__eyebrow">
                        {i.id} · {i.repository}#{i.issueNumber}
                      </span>
                      <span className="holiday-list__title">{i.issueTitle}</span>
                    </span>
                    <span className={`retro-badge${badge.className}`}>{badge.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-label="Cleanup history">
        <p className="retro-eyebrow">Cleanup history</p>
        {cleaned.length > 0 ? (
          <ul className="holiday-list holiday-scroll">
            {cleaned.map((i) => {
              const cleanup = cleanupBadge(i.cleanupStatus);
              return (
                <li key={i.id} className="holiday-list__row">
                  <span className="holiday-list__main">
                    <span className="holiday-list__eyebrow">
                      {i.id} · {i.repository}#{i.issueNumber}
                    </span>
                    <span className="holiday-list__title">
                      {i.cleanupCheckpointId ? `Checkpoint ${i.cleanupCheckpointId}` : 'Workspace wipe, no checkpoint'}
                    </span>
                  </span>
                  <span className={`retro-badge${cleanup.className}`}>{cleanup.text}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="retro-note">Nothing has run yet, so there is nothing to clean up.</p>
        )}
      </section>
    </div>
  );
}
