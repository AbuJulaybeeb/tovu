import fs from 'node:fs';
import path from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Investigation, RunAttempt, SandboxTelemetry, VersionRunSummary } from '../shared/types.js';
import { EvidenceWindow } from '../web/components/holiday/EvidenceWindow.js';
import { InvestigationWindow } from '../web/components/holiday/InvestigationWindow.js';
import { SecurityWindow } from '../web/components/holiday/SecurityWindow.js';
import { VaultWindow } from '../web/components/holiday/VaultWindow.js';
import { EvidenceRoomPage } from '../web/components/workspace/EvidenceRoomPage.js';
import { ReportsPage } from '../web/components/workspace/ReportsPage.js';

const hostile = (field: string) => `${field}<script>alert(1)</script><img src=x onerror=alert(1)>`;
const escaped = (field: string) =>
  `${field}&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;`;
const noop = () => undefined;

const attempt = (overrides: Partial<RunAttempt> = {}): RunAttempt => ({
  attempt: 1, version: '1.0.0', exitCode: 42, timedOut: false, durationMs: 17, stdout: hostile('stdout'),
  stderr: hostile('stderr'), matchedBugSignature: true, networkBlockedAttempts: 0, ...overrides,
});
const runs = (label: 'reported' | 'latest', version: string, attempts: RunAttempt[]): VersionRunSummary => ({
  version, label, totalRuns: attempts.length, attempts, errorCount: 0,
  bugReproducedCount: attempts.filter((a) => a.matchedBugSignature).length,
  passedWithoutBugCount: attempts.filter((a) => !a.matchedBugSignature).length,
});

const make = (overrides: Partial<Investigation> = {}): Investigation => ({
  id: 'TOVU-001', issueUrl: 'https://github.com/o/r/issues/1', repository: 'o/r', issueNumber: 1,
  issueTitle: hostile('title'), issueAuthor: 'someone', issueState: 'open', issueBody: hostile('body'),
  packageName: hostile('package'), reportedVersion: '1.0.0', latestVersion: '1.1.0', status: 'COMPLETED',
  verdict: 'REPRODUCED', verdictReason: hostile('reason'), securityStatus: 'FLAGGED',
  securityFlags: [{
    id: 'PI-001', severity: 'HIGH', category: 'PROMPT_INJECTION', pattern: hostile('pattern'),
    snippet: hostile('snippet'), reason: hostile('flag'),
  }],
  analysisMode: 'deterministic', extractedSummary: '', expectedBehavior: '', actualBehavior: '',
  generatedTest: hostile('test'),
  reportedRuns: runs('reported', '1.0.0', [1, 2, 3].map((n) => attempt({ attempt: n }))),
  latestRuns: runs('latest', '1.1.0', [1, 2, 3].map((n) =>
    attempt({ attempt: n, exitCode: 0, matchedBugSignature: false, networkBlockedAttempts: 2 }))),
  potentialDuplicates: [{
    investigationId: 'TOVU-000', repository: 'o/other', issueNumber: 9, title: hostile('duplicate'),
    verdict: 'UNCLEAR', similarity: 0.82, source: 'pinecone',
  }],
  suggestedReply: hostile('reply'), cleanupStatus: 'CONFIRMED', cleanupCheckpointId: 'v7', boxExport: null,
  createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z', durationMs: 900, ...overrides,
});

const telemetry = { runnerOnline: true, runnerNetworkBlocked: true, runnerEnvKeysCount: 0 } as SandboxTelemetry;
const evidence = (inv: Investigation) =>
  renderToStaticMarkup(<EvidenceWindow investigations={[inv]} investigationId={inv.id} onSelect={noop} />);
const security = (list: Investigation[]) =>
  renderToStaticMarkup(
    <SecurityWindow investigations={list} telemetry={telemetry} investigationId={list[0]?.id ?? null}
      onSelect={noop} onInvestigationChange={noop} onOpenTerminal={noop} />
  );
const vault = (inv: Investigation) =>
  renderToStaticMarkup(<VaultWindow investigations={[inv]} onInvestigationChange={noop} onOpenEvidence={noop} />);

describe('Untrusted text (#22)', () => {
  it('uses no raw HTML sink anywhere in web/', () => {
    const files = fs.readdirSync('web', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    const sinks = /dangerouslySetInnerHTML\s*[=:]|\.(inner|outer)HTML\b|insertAdjacentHTML|document\.write|srcDoc/;
    expect(files.filter((f) => sinks.test(fs.readFileSync(path.join('web', f), 'utf8')))).toEqual([]);
  });

  const list = [make()];
  const cases: Array<[string, ReactElement, string[]]> = [
    ['EvidenceWindow', <EvidenceWindow investigations={list} investigationId={null} onSelect={noop} />,
      ['title', 'reason', 'package', 'stdout', 'stderr', 'test', 'duplicate']],
    ['SecurityWindow', <SecurityWindow investigations={list} telemetry={telemetry} investigationId={null}
      onSelect={noop} onInvestigationChange={noop} onOpenTerminal={noop} />, ['title', 'snippet', 'flag']],
    ['VaultWindow', <VaultWindow investigations={list} onInvestigationChange={noop} onOpenEvidence={noop} />,
      ['title', 'reply']],
    ['InvestigationWindow', <InvestigationWindow investigations={list} refreshing={false} historyLoading={false}
      onRefresh={async () => undefined} onInvestigationChange={noop} onOpenSecurity={noop}
      onSelectedInvestigationChange={noop} onOpenTerminal={noop} />, ['title']],
    ['EvidenceRoomPage', <EvidenceRoomPage investigations={list} setInvestigations={noop} darkMode />,
      ['title', 'reason', 'stdout', 'stderr', 'test']],
    ['ReportsPage', <ReportsPage investigations={list} setInvestigations={noop} darkMode />, ['title']],
  ];
  it.each(cases)('%s shows scripts and event handlers as text', (_name, element, fields) => {
    const html = renderToStaticMarkup(element);
    expect(html).not.toMatch(/<script|<img src=x/i);
    for (const field of fields) expect(html).toContain(escaped(field));
  });
});

describe('EvidenceWindow (#19)', () => {
  it('shows exit code, duration and blocked network attempts for all six runs', () => {
    const html = evidence(make());
    expect(html.match(/exit 42 · 17ms · 0 network blocked/g)).toHaveLength(3);
    expect(html.match(/exit 0 · 17ms · 2 network blocked/g)).toHaveLength(3);
    expect(html).toContain('v1.0.0 · 3/3 reproduced');
    expect(html).toContain('v1.1.0 · 0/3 reproduced');
  });

  it('says that NOT_REPRODUCED does not mean invalid, and only then', () => {
    expect(evidence(make({ verdict: 'NOT_REPRODUCED' }))).toContain('does not mean the report is fake or invalid');
    expect(evidence(make())).not.toContain('fake or invalid');
    expect(evidence(make({ verdict: 'UNCLEAR' }))).toContain('Unclear');
  });

  it('names Pinecone as the source of a duplicate', () => {
    expect(evidence(make())).toMatch(/o\/other#9 · Pinecone[\s\S]*82% SIMILAR/);
  });
});

describe('SecurityWindow (#20)', () => {
  it('offers approve and quarantine only while a review is pending', () => {
    const pending = security([make({ status: 'NEEDS_REVIEW', reportedRuns: null, latestRuns: null })]);
    expect(pending).toContain('Approve run');
    expect(pending).toMatch(/>\s*Quarantine\s*</);
    expect(security([make({ securityStatus: 'APPROVED_BY_HUMAN' })])).not.toContain('Approve run');
  });

  it('shows isolation status and a cleanup history of the jobs that ran', () => {
    const html = security([
      make(),
      make({ id: 'TOVU-002', cleanupStatus: 'FAILED', cleanupCheckpointId: null }),
      make({ id: 'TOVU-003', securityStatus: 'QUARANTINED', reportedRuns: null, latestRuns: null }),
    ]);
    expect(html).toMatch(/Outbound network[\s\S]*?Blocked/);
    expect(html).toMatch(/Runner API keys<\/span><span[^>]*>0</);
    const history = html.slice(html.indexOf('aria-label="Cleanup history"'));
    expect(history).toMatch(/TOVU-001[\s\S]*Checkpoint v7[\s\S]*CLEANUP CONFIRMED[\s\S]*TOVU-002[\s\S]*no checkpoint[\s\S]*CLEANUP FAILED/);
    expect(history).not.toContain('TOVU-003');
  });
});

describe('VaultWindow (#21)', () => {
  const saved = { exportedAt: '', folder: 'Tovu/Investigations' as const, fileName: 'r.md' };

  it('says that replies are never posted automatically', () => {
    expect(vault(make())).toContain('TOVU never posts to GitHub');
  });

  it('confirms a Box export, and still offers one after a copy was only saved locally', () => {
    const box = vault(make({ boxExport: { ...saved, mode: 'box-api', webUrl: 'https://app.box.com/file/1' } }));
    expect(box).toContain('Saved to Box in Tovu/Investigations');
    expect(box).toContain('href="https://app.box.com/file/1"');
    expect(box).not.toContain('Export to Box');
    const local = vault(make({ boxExport: { ...saved, mode: 'local-vault' } }));
    expect(local).toContain('Box is not connected');
    expect(local).toContain('Export to Box');
  });

  it('never links to an address that is not http', () => {
    expect(vault(make({ boxExport: { ...saved, mode: 'box-api', webUrl: 'javascript:alert(1)' } }))).not.toContain('javascript:');
  });
});
