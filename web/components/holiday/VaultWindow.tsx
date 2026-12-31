import React, { useState } from 'react';
import { AlertTriangle, Archive, Copy, Download, FileText, UploadCloud } from 'lucide-react';
import type { Investigation } from '../../../shared/types.js';
import { downloadReport, exportToBox } from '../../actions.js';
import { AlertBox } from './InvestigationWindow.js';
import { RetroButton } from './RetroButton.js';
import { investigationBadge } from './investigationBadges.js';
import { isSafeHttpUrl } from '../workspace/helpers.js';

const FILTERS = {
  all: { label: 'All', test: () => true },
  reproduced: { label: 'Reproduced', test: (i: Investigation) => i.verdict === 'REPRODUCED' },
  'not-reproduced': { label: 'Not reproduced', test: (i: Investigation) => i.verdict === 'NOT_REPRODUCED' },
  unclear: { label: 'Unclear', test: (i: Investigation) => i.verdict === 'UNCLEAR' },
  flagged: { label: 'Flagged', test: (i: Investigation) => i.securityFlags.length > 0 },
} as const;

type FilterId = keyof typeof FILTERS;

interface VaultWindowProps {
  investigations: Investigation[];
  onInvestigationChange: (investigation: Investigation) => void;
  onOpenEvidence: (investigationId: string) => void;
}

function VaultRecord({
  inv,
  onInvestigationChange,
  onOpenEvidence,
}: Omit<VaultWindowProps, 'investigations'> & { inv: Investigation }) {
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const badge = investigationBadge(inv);

  const attempt = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    }
  };

  const copyReply = () =>
    attempt(async () => {
      await navigator.clipboard.writeText(inv.suggestedReply);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });

  const sendToBox = async () => {
    setExporting(true);
    await attempt(async () => onInvestigationChange(await exportToBox(inv.id)));
    setExporting(false);
  };

  return (
    <details className="holiday-run">
      <summary className="holiday-run__summary">
        <span className="holiday-list__main">
          <span className="holiday-list__eyebrow">
            {inv.id} · {inv.repository}#{inv.issueNumber}
          </span>
          <span className="holiday-list__title">{inv.issueTitle || 'Untitled issue'}</span>
        </span>
        <span className={`retro-badge${badge.className}`}>{badge.text}</span>
      </summary>

      <div className="holiday-window-content holiday-run__body">
        {inv.suggestedReply ? (
          <div>
            <p className="retro-eyebrow">Suggested reply</p>
            <pre className="holiday-output">{inv.suggestedReply}</pre>
            <p className="retro-note">TOVU never posts to GitHub. Copy this and post it yourself if you agree with it.</p>
          </div>
        ) : null}

        <div className="retro-row">
          <RetroButton size="sm" variant="primary" icon={<FileText size={14} />} onClick={() => onOpenEvidence(inv.id)}>
            View evidence
          </RetroButton>
          {inv.suggestedReply ? (
            <RetroButton size="sm" icon={<Copy size={14} />} onClick={() => void copyReply()}>
              {copied ? 'Copied' : 'Copy reply'}
            </RetroButton>
          ) : null}
          <RetroButton size="sm" icon={<Download size={14} />} onClick={() => void attempt(() => downloadReport(inv.id))}>
            Download .md
          </RetroButton>
          {inv.boxExport?.mode === 'box-api' ? null : (
            <RetroButton size="sm" icon={<UploadCloud size={14} />} loading={exporting} onClick={() => void sendToBox()}>
              Export to Box
            </RetroButton>
          )}
        </div>

        {inv.boxExport ? (
          <p className="retro-note">
            {inv.boxExport.mode === 'box-api' ? 'Saved to Box in ' : 'Box is not connected, so this was saved on the server as '}
            {inv.boxExport.mode === 'box-api' ? inv.boxExport.folder : inv.boxExport.fileName}.{' '}
            {isSafeHttpUrl(inv.boxExport.webUrl) ? (
              <a href={inv.boxExport.webUrl} target="_blank" rel="noreferrer">
                Open in Box
              </a>
            ) : null}
          </p>
        ) : null}

        {error ? (
          <AlertBox tone="danger" icon={AlertTriangle} title="That did not work" role="alert">
            <p>{error}</p>
          </AlertBox>
        ) : null}
      </div>
    </details>
  );
}

export function VaultWindow({ investigations, onInvestigationChange, onOpenEvidence }: VaultWindowProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');

  const needle = query.trim().toLowerCase();
  const matches = investigations.filter(
    (i) =>
      FILTERS[filter].test(i) &&
      `${i.id} ${i.repository}#${i.issueNumber} ${i.issueTitle} ${i.packageName ?? ''}`.toLowerCase().includes(needle)
  );

  return (
    <div className="holiday-window-content">
      <div className="holiday-vault-search">
        <input
          type="search"
          className="holiday-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by repository, title or package"
          aria-label="Search investigations"
        />
        <select
          className="holiday-input holiday-select"
          value={filter}
          onChange={(e) => setFilter(e.target.value as FilterId)}
          aria-label="Filter investigations"
        >
          {(Object.keys(FILTERS) as FilterId[]).map((id) => (
            <option key={id} value={id}>
              {FILTERS[id].label}
            </option>
          ))}
        </select>
      </div>

      {matches.length > 0 ? (
        <div className="holiday-list holiday-list--full" role="group" aria-label="Past investigations">
          {matches.map((inv) => (
            <VaultRecord
              key={inv.id}
              inv={inv}
              onInvestigationChange={onInvestigationChange}
              onOpenEvidence={onOpenEvidence}
            />
          ))}
        </div>
      ) : (
        <div className="holiday-empty holiday-empty--compact">
          <Archive size={22} aria-hidden="true" />
          <p>{investigations.length === 0 ? 'The vault is empty.' : 'No matches.'}</p>
          <span>
            {investigations.length === 0
              ? 'Every investigation is kept here once it starts.'
              : 'Try a different search or filter.'}
          </span>
        </div>
      )}
    </div>
  );
}
