import { showVersion, sidesOf } from '../../../shared/labels.js';
import React from 'react';
import { CheckCircle2, CircleHelp, FileText, Info, ShieldAlert, XCircle, type LucideIcon } from 'lucide-react';
import type { Investigation, RunAttempt, VersionRunSummary } from '../../../shared/types.js';
import { AlertBox } from './InvestigationWindow.js';
import { cleanupBadge, investigationBadge } from './investigationBadges.js';

interface EvidenceWindowProps {
  investigations: Investigation[];
  investigationId: string | null;
  onSelect: (investigationId: string) => void;
}

function verdictBanner(inv: Investigation): {
  tone: 'success' | 'warning' | 'danger' | 'info';
  icon: LucideIcon;
  title: string;
  note?: string;
} {
  if (inv.securityStatus === 'QUARANTINED') {
    return { tone: 'info', icon: ShieldAlert, title: 'Quarantined: this code never ran' };
  }
  switch (inv.verdict) {
    case 'REPRODUCED':
      return { tone: 'success', icon: CheckCircle2, title: 'Reproduced' };
    case 'NOT_REPRODUCED':
      return {
        tone: 'warning',
        icon: XCircle,
        title: 'Not reproduced',
        note: 'This does not mean the report is fake or invalid. The bug may need a different environment, version or steps.',
      };
    case 'UNCLEAR':
      return { tone: 'danger', icon: CircleHelp, title: 'Unclear: the runs do not support a verdict' };
    default:
      return { tone: 'info', icon: Info, title: 'No verdict yet' };
  }
}

function AttemptRow({ attempt }: { attempt: RunAttempt }) {
  const output = [attempt.stdout, attempt.stderr].filter(Boolean).join('\n');
  return (
    <details className="holiday-run">
      <summary className="holiday-run__summary">
        <span>Run {attempt.attempt}</span>
        <span className={`retro-badge${attempt.matchedBugSignature ? ' retro-badge--success' : ''}`}>
          {attempt.timedOut ? 'TIMED OUT' : attempt.matchedBugSignature ? 'BUG SEEN' : attempt.exitCode === 0 ? 'NO BUG' : 'ERROR'}
        </span>
        <span className="holiday-run__meta">
          exit {attempt.exitCode ?? '—'} · {attempt.durationMs}ms · {attempt.networkBlockedAttempts} network blocked
        </span>
      </summary>
      <pre className="holiday-output">{output || 'No output.'}</pre>
    </details>
  );
}

function VersionRuns({ label, runs }: { label: string; runs: VersionRunSummary | null }) {
  return (
    <section className="holiday-evidence-card" aria-label={`${label} version runs`}>
      <span className="holiday-list__eyebrow">{label}</span>
      {runs ? (
        <>
          <p className="holiday-evidence-card__title">
            {showVersion(runs.version)} · {runs.bugReproducedCount}/{runs.totalRuns} reproduced
          </p>
          {runs.attempts.map((attempt) => (
            <AttemptRow key={attempt.attempt} attempt={attempt} />
          ))}
        </>
      ) : (
        <p className="retro-note">Not run.</p>
      )}
    </section>
  );
}

/** Everything behind one verdict. All report content is untrusted and rendered as plain text. */
export function EvidenceWindow({ investigations, investigationId, onSelect }: EvidenceWindowProps) {
  const inv = investigations.find((i) => i.id === investigationId) ?? investigations[0];

  if (!inv) {
    return (
      <div className="holiday-empty">
        <FileText size={24} aria-hidden="true" />
        <p>No evidence yet.</p>
        <span>Start an investigation and its evidence appears here.</span>
      </div>
    );
  }

  const banner = verdictBanner(inv);
  const badge = investigationBadge(inv);
  const cleanup = cleanupBadge(inv.cleanupStatus);

  return (
    <div className="holiday-window-content">
      <label className="holiday-field">
        <span className="retro-eyebrow">Investigation</span>
        <select className="holiday-input holiday-select" value={inv.id} onChange={(e) => onSelect(e.target.value)}>
          {investigations.map((i) => (
            <option key={i.id} value={i.id}>
              {i.id} · {i.repository}#{i.issueNumber}
            </option>
          ))}
        </select>
      </label>

      <AlertBox tone={banner.tone} icon={banner.icon} title={banner.title}>
        <p>{inv.verdictReason || 'The verdict appears when the runs finish.'}</p>
        {banner.note ? <p>{banner.note}</p> : null}
      </AlertBox>

      <div>
        <p className="holiday-evidence-card__title">{inv.issueTitle || 'Untitled issue'}</p>
        <div className="retro-row holiday-row-gap">
          <span className={`retro-badge${badge.className}`}>{badge.text}</span>
          {inv.reportedRuns ? (
            <span className={`retro-badge${cleanup.className}`}>
              {cleanup.text}
              {inv.cleanupCheckpointId ? ` · ${inv.cleanupCheckpointId}` : ''}
            </span>
          ) : null}
          {inv.packageName ? <span className="retro-badge">{inv.packageName}</span> : null}
          <span className="retro-badge">{inv.analysisMode === 'llm' ? 'AI ANALYSIS' : 'RULE-BASED ANALYSIS'}</span>
        </div>
      </div>

      {inv.reportedRuns || inv.latestRuns ? (
        <div className="holiday-run-grid">
          <VersionRuns label={sidesOf(inv).before} runs={inv.reportedRuns} />
          <VersionRuns label={sidesOf(inv).after} runs={inv.latestRuns} />
        </div>
      ) : null}

      {inv.potentialDuplicates.length > 0 ? (
        <section aria-label="Similar investigations">
          <p className="retro-eyebrow">Similar investigations</p>
          <ul className="holiday-list">
            {inv.potentialDuplicates.map((match) => (
              <li key={match.investigationId} className="holiday-list__row">
                <div className="holiday-list__main">
                  <span className="holiday-list__eyebrow">
                    {match.repository}#{match.issueNumber} · {match.source === 'pinecone' ? 'Pinecone' : 'Local memory'}
                  </span>
                  <span className="holiday-list__title">{match.title}</span>
                </div>
                <span className="retro-badge">{Math.round(match.similarity * 100)}% SIMILAR</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {inv.generatedTest ? (
        <details className="holiday-run">
          <summary className="holiday-run__summary">Reproduction test</summary>
          <pre className="holiday-output holiday-output--tall">{inv.generatedTest}</pre>
        </details>
      ) : null}
    </div>
  );
}
