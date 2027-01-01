import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  FileSearch,
  GitBranch,
  Info,
  Link2,
  LoaderCircle,
  Package,
  Play,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { authedFetch } from '../../auth.js';
import { isPullRequest, showVersion } from '../../../shared/labels.js';
import { EventStream } from '../../event-stream.js';
import type {
  CleanupStatus,
  Investigation,
  InvestigationStatus,
  SecurityStatus,
} from '../../../shared/types.js';
import { RetroButton } from './RetroButton.js';

export interface InvestigationWindowProps {
  /** Live investigations owned by App.tsx. */
  investigations: Investigation[];
  /** True while the App-level refresh is running. */
  refreshing: boolean;
  /** True until the first health/list response completes. */
  historyLoading: boolean;
  /** Re-run the existing App-level health/list fetch. Does not add polling. */
  onRefresh: () => Promise<void>;
  /** Write a created or updated investigation into the App-level shared state. */
  onInvestigationChange: (investigation: Investigation) => void;
  /** Open, restore, and focus the Security Centre for a linked investigation. */
  onOpenSecurity: (investigationId: string) => void;
  /** Notify the desktop when the selected investigation changes. */
  onSelectedInvestigationChange?: (investigationId: string | null) => void;
  /** Open the Live Terminal for a specific investigation. */
  onOpenTerminal?: (investigationId: string) => void;
}

/* --------------------------------------------------------------------------
   Validation and formatting helpers
   -------------------------------------------------------------------------- */

interface ParsedGitHubIssueUrl {
  repository: string;
  issueNumber: number;
  canonicalUrl: string;
}

// Mirrors connectors/github.ts parseGitHubIssueUrl so invalid or unsupported
// URL formats are rejected before they reach the coordinator.
const GITHUB_ISSUE_URL_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(issues|pull)\/(\d+)(?:[/?#].*)?$/i;

const ISSUE_URL_ERROR =
  'Use the link of a GitHub issue or pull request, such as https://github.com/owner/repository/issues/123 or https://github.com/owner/repository/pull/123.';

export function parseGitHubIssueUrl(raw: string): ParsedGitHubIssueUrl | null {
  const match = raw.trim().match(GITHUB_ISSUE_URL_PATTERN);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  const issueNumber = Number.parseInt(match[4], 10);
  return {
    repository: `${owner}/${repo}`,
    issueNumber,
    canonicalUrl: `https://github.com/${owner}/${repo}/${match[3].toLowerCase()}/${issueNumber}`,
  };
}

function sameIssueUrl(first: string, second: string): boolean {
  const a = parseGitHubIssueUrl(first);
  const b = parseGitHubIssueUrl(second);
  if (!a || !b) return first.trim().toLowerCase() === second.trim().toLowerCase();
  return a.canonicalUrl.toLowerCase() === b.canonicalUrl.toLowerCase();
}

function displayEnum(value: string | null | undefined, fallback = 'Not set'): string {
  if (!value) return fallback;
  return value.replace(/_/g, ' ');
}

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isInvestigation(value: unknown): value is Investigation {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.issueUrl === 'string' &&
    typeof candidate.status === 'string'
  );
}

function readJsonSafely(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function apiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as { error?: unknown; details?: unknown };
  if (typeof record.error === 'string' && record.error.trim()) return record.error;
  if (record.details && typeof record.details === 'object') {
    const fieldErrors = (record.details as { fieldErrors?: Record<string, unknown> }).fieldErrors;
    if (fieldErrors) {
      const firstKey = Object.keys(fieldErrors)[0];
      const messages = firstKey ? fieldErrors[firstKey] : null;
      if (Array.isArray(messages) && typeof messages[0] === 'string') {
        return `${firstKey}: ${messages[0]}`;
      }
    }
  }
  return fallback;
}

/* --------------------------------------------------------------------------
   Status presentation helpers
   -------------------------------------------------------------------------- */

interface BadgePresentation {
  label: string;
  className: string;
}

function statusPresentation(inv: Investigation): BadgePresentation {
  if (inv.securityStatus === 'QUARANTINED') {
    return { label: 'QUARANTINED', className: ' retro-badge--danger' };
  }
  switch (inv.status) {
    case 'COMPLETED':
      return { label: 'COMPLETED', className: ' retro-badge--success' };
    case 'NEEDS_REVIEW':
      return { label: 'NEEDS REVIEW', className: ' retro-badge--danger' };
    case 'INSUFFICIENT_INFORMATION':
    case 'UNSUPPORTED_PROJECT':
      return { label: displayEnum(inv.status), className: ' retro-badge--warning' };
    case 'EXECUTION_FAILED':
    case 'CLEANUP_FAILED':
      return { label: displayEnum(inv.status), className: ' retro-badge--danger' };
    default:
      return { label: displayEnum(inv.status), className: ' retro-badge--info' };
  }
}

function verdictPresentation(inv: Investigation): BadgePresentation | null {
  if (!inv.verdict || inv.verdict === 'PENDING') return null;
  if (inv.verdict === 'REPRODUCED') {
    return { label: 'REPRODUCED', className: ' retro-badge--success' };
  }
  if (inv.verdict === 'NOT_REPRODUCED') {
    return { label: 'NOT REPRODUCED', className: ' retro-badge--warning' };
  }
  return { label: displayEnum(inv.verdict), className: ' retro-badge--danger' };
}

function cleanupPresentation(cleanup: CleanupStatus): BadgePresentation | null {
  if (cleanup === 'CONFIRMED') return { label: 'CLEANUP CONFIRMED', className: ' retro-badge--success' };
  if (cleanup === 'FAILED') return { label: 'CLEANUP FAILED', className: ' retro-badge--danger' };
  return null;
}

function isUnresolvedSecurity(inv: Investigation): boolean {
  if (inv.securityStatus === 'FLAGGED') return true;
  return (
    inv.status === 'NEEDS_REVIEW' &&
    inv.securityStatus !== 'APPROVED_BY_HUMAN' &&
    inv.securityStatus !== 'QUARANTINED'
  );
}

interface SecurityPresentation {
  label: string;
  shortLabel: string;
  tone: 'success' | 'danger' | 'warning' | 'neutral';
  icon: LucideIcon;
}

function securityPresentation(securityStatus: SecurityStatus, status: InvestigationStatus): SecurityPresentation {
  switch (securityStatus) {
    case 'FLAGGED':
      return { label: 'Security Inspection: Flagged', shortLabel: 'Flagged', tone: 'danger', icon: ShieldAlert };
    case 'APPROVED_BY_HUMAN':
      return {
        label: 'Security Inspection: Approved by human',
        shortLabel: 'Approved',
        tone: 'warning',
        icon: ShieldCheck,
      };
    case 'QUARANTINED':
      return {
        label: 'Security Inspection: Quarantined',
        shortLabel: 'Quarantined',
        tone: 'danger',
        icon: ShieldAlert,
      };
    case 'NO_FLAGS':
      if (status === 'NEEDS_REVIEW') {
        return { label: 'Security Inspection: Needs review', shortLabel: 'Needs review', tone: 'danger', icon: ShieldAlert };
      }
      return { label: 'Security Inspection: No flags', shortLabel: 'No flags', tone: 'success', icon: ShieldCheck };
    default:
      return {
        label: `Security Inspection: ${displayEnum(securityStatus, 'Unknown')}`,
        shortLabel: displayEnum(securityStatus, 'Unknown'),
        tone: 'neutral',
        icon: ShieldCheck,
      };
  }
}

/* --------------------------------------------------------------------------
   Seven-step pipeline
   -------------------------------------------------------------------------- */

type PipelineStepKey =
  | 'QUEUED'
  | 'ANALYSING'
  | 'INSPECTING'
  | 'PREPARING'
  | 'EXECUTING'
  | 'EVALUATING'
  | 'COMPLETED';

type StepState = 'completed' | 'active' | 'pending' | 'interrupted' | 'failed';

interface PipelineStepDefinition {
  key: PipelineStepKey;
  label: string;
  description: string;
  icon: LucideIcon;
}

const PIPELINE_STEPS: PipelineStepDefinition[] = [
  {
    key: 'QUEUED',
    label: 'Queued',
    description: 'The job is accepted and waiting to start.',
    icon: Clock,
  },
  {
    key: 'ANALYSING',
    label: 'Analysing',
    description: 'Reads the report and builds a minimal test.',
    icon: FileSearch,
  },
  {
    key: 'INSPECTING',
    label: 'Inspecting',
    description: 'Checks the issue text and test code for security flags.',
    icon: ShieldCheck,
  },
  {
    key: 'PREPARING',
    label: 'Preparing',
    description: 'Downloads npm tarballs so the runner stays offline.',
    icon: Package,
  },
  {
    key: 'EXECUTING',
    label: 'Executing',
    description: 'Runs the test 3× inside the air-gapped sandbox.',
    icon: Play,
  },
  {
    key: 'EVALUATING',
    label: 'Evaluating',
    description: 'Compares reported and latest runs for a verdict.',
    icon: Scale,
  },
  {
    key: 'COMPLETED',
    label: 'Completed',
    description: 'The verdict, evidence, and cleanup are ready.',
    icon: CheckCircle2,
  },
];

const PIPELINE_KEYS = PIPELINE_STEPS.map((step) => step.key);

const STEP_STATE_LABELS: Record<StepState, string> = {
  completed: 'Done',
  active: 'In progress',
  pending: 'Waiting',
  interrupted: 'Paused',
  failed: 'Failed',
};

export interface PipelineStep extends PipelineStepDefinition {
  state: StepState;
  stateLabel: string;
}

export interface DerivedPipeline {
  steps: PipelineStep[];
  summary: string;
  stopped: boolean;
}

/**
 * Derives step states only from fields in the real Investigation object.
 * Prior steps are marked done only when the canonical coordinator flow or the
 * available fields support that conclusion. Failure states do not guess past
 * stages when the data does not show them.
 */
export function deriveInvestigationPipeline(inv: Investigation): DerivedPipeline {
  const stateMap: Record<PipelineStepKey, StepState> = {
    QUEUED: 'pending',
    ANALYSING: 'pending',
    INSPECTING: 'pending',
    PREPARING: 'pending',
    EXECUTING: 'pending',
    EVALUATING: 'pending',
    COMPLETED: 'pending',
  };

  const completeThrough = (key: PipelineStepKey) => {
    const end = PIPELINE_KEYS.indexOf(key);
    for (let index = 0; index <= end; index += 1) {
      stateMap[PIPELINE_KEYS[index]] = 'completed';
    }
  };

  if (inv.securityStatus === 'QUARANTINED') {
    // A reviewer quarantined the report during inspection; the runner never ran.
    completeThrough('ANALYSING');
    stateMap.INSPECTING = 'interrupted';
  } else {
    switch (inv.status) {
      case 'QUEUED':
        stateMap.QUEUED = 'active';
        break;
      case 'ANALYSING':
        completeThrough('QUEUED');
        stateMap.ANALYSING = 'active';
        break;
      case 'INSPECTING':
        completeThrough('ANALYSING');
        stateMap.INSPECTING = 'active';
        break;
      case 'PREPARING':
        completeThrough('INSPECTING');
        stateMap.PREPARING = 'active';
        break;
      case 'EXECUTING':
        completeThrough('PREPARING');
        stateMap.EXECUTING = 'active';
        break;
      case 'EVALUATING':
        completeThrough('EXECUTING');
        stateMap.EVALUATING = 'active';
        break;
      case 'COMPLETED':
        completeThrough('COMPLETED');
        break;
      case 'NEEDS_REVIEW':
        completeThrough('ANALYSING');
        if (inv.securityStatus === 'APPROVED_BY_HUMAN') {
          completeThrough('INSPECTING');
        } else {
          stateMap.INSPECTING = 'interrupted';
        }
        break;
      case 'INSUFFICIENT_INFORMATION':
        completeThrough('INSPECTING');
        break;
      case 'UNSUPPORTED_PROJECT':
        completeThrough('QUEUED');
        stateMap.ANALYSING = 'interrupted';
        break;
      case 'CLEANUP_FAILED':
        completeThrough('EVALUATING');
        stateMap.COMPLETED = 'failed';
        break;
      case 'EXECUTION_FAILED': {
        completeThrough('QUEUED');
        if (!inv.packageName || !inv.generatedTest) {
          stateMap.ANALYSING = 'failed';
          break;
        }
        completeThrough('ANALYSING');
        if (inv.securityStatus === 'FLAGGED' && inv.securityFlags.length > 0) {
          stateMap.INSPECTING = 'failed';
          break;
        }
        completeThrough('INSPECTING');
        if (inv.reportedRuns) {
          completeThrough('EXECUTING');
          stateMap.EVALUATING = 'failed';
        } else if (inv.cleanupCheckpointId || inv.latestVersion) {
          completeThrough('PREPARING');
          stateMap.EXECUTING = 'failed';
        } else {
          stateMap.PREPARING = 'failed';
        }
        break;
      }
      default:
        break;
    }
  }

  const steps: PipelineStep[] = PIPELINE_STEPS.map((step) => {
    const state = stateMap[step.key];
    return { ...step, state, stateLabel: STEP_STATE_LABELS[state] };
  });

  const failed = steps.find((step) => step.state === 'failed');
  const interrupted = steps.find((step) => step.state === 'interrupted');
  const activeIndex = steps.findIndex((step) => step.state === 'active');

  let summary = 'Waiting to start';
  let stopped = false;
  if (failed) {
    summary = `Failed at ${failed.label}`;
    stopped = true;
  } else if (interrupted) {
    summary = `Paused at ${interrupted.label}`;
    stopped = true;
  } else if (activeIndex >= 0) {
    summary = `Step ${activeIndex + 1} of ${steps.length} · ${steps[activeIndex].label}`;
  } else if (steps.every((step) => step.state === 'completed')) {
    summary = 'All 7 steps completed';
  }

  return { steps, summary, stopped };
}

/* --------------------------------------------------------------------------
   Small presentational pieces
   -------------------------------------------------------------------------- */

function SecurityFlagsList({ flags }: { flags: Investigation['securityFlags'] }) {
  if (flags.length === 0) return null;
  return (
    <ul className="holiday-flag-list" aria-label="Security flags">
      {flags.map((flag, index) => (
        <li key={`${flag.id}-${flag.category}-${index}`} className="holiday-flag">
          <div className="holiday-flag__head">
            <span className="retro-badge retro-badge--danger">{displayEnum(flag.severity)}</span>
            <span className="holiday-flag__category">{displayEnum(flag.category)}</span>
            {flag.id ? <span className="holiday-flag__id">{flag.id}</span> : null}
          </div>
          {flag.reason ? <p className="holiday-flag__reason">{flag.reason}</p> : null}
          {flag.snippet ? <code className="holiday-flag__snippet">{flag.snippet}</code> : null}
        </li>
      ))}
    </ul>
  );
}

export function AlertBox({
  tone,
  icon: Icon,
  title,
  role = 'status',
  children,
}: {
  tone: 'danger' | 'warning' | 'info' | 'success';
  icon: LucideIcon;
  title: string;
  role?: 'alert' | 'status';
  children: React.ReactNode;
}) {
  return (
    <div className={`holiday-alert holiday-alert--${tone}`} role={role}>
      <span className="holiday-alert__icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="holiday-alert__body">
        <p className="holiday-alert__title">{title}</p>
        <div className="holiday-alert__text">{children}</div>
      </div>
    </div>
  );
}

function ExceptionalStateAlerts({ investigation }: { investigation: Investigation }) {
  const reason = investigation.verdictReason?.trim();

  if (investigation.securityStatus === 'QUARANTINED') {
    return (
      <AlertBox tone="info" icon={ShieldAlert} title="Quarantined by a human reviewer" role="alert">
        <p>
          The security inspection flagged this report and a reviewer quarantined it. The runner was
          never invoked. This job did not reproduce the issue.
        </p>
        {reason ? <p>{reason}</p> : null}
        <SecurityFlagsList flags={investigation.securityFlags} />
      </AlertBox>
    );
  }

  switch (investigation.status) {
    case 'NEEDS_REVIEW':
      if (investigation.securityStatus === 'APPROVED_BY_HUMAN') {
        return (
          <AlertBox tone="info" icon={ShieldCheck} title="Approved by a human reviewer" role="status">
            <p>
              The security gate flagged this report, and a human reviewer approved it. Execution in
              the air-gapped runner will start shortly.
            </p>
          </AlertBox>
        );
      }
      return (
        <AlertBox tone="danger" icon={ShieldAlert} title="Human review required" role="alert">
          <p>
            The security inspection flagged this report. Execution is paused until a human reviewer
            approves or quarantines it. This investigation has not completed.
          </p>
          {investigation.securityFlags.length > 0 ? (
            <>
              <p>
                {investigation.securityFlags.length} security{' '}
                {investigation.securityFlags.length === 1 ? 'flag is' : 'flags are'} recorded. Open
                the Security Inspection badge to review the linked record in Security Centre.
              </p>
              <SecurityFlagsList flags={investigation.securityFlags} />
            </>
          ) : (
            <p>No detailed flags were included in the API response.</p>
          )}
        </AlertBox>
      );
    case 'INSUFFICIENT_INFORMATION':
      return (
        <AlertBox tone="warning" icon={Info} title="Insufficient information" role="alert">
          <p>The available issue information is not sufficient to build a deterministic test.</p>
          {reason ? <p>{reason}</p> : null}
        </AlertBox>
      );
    case 'UNSUPPORTED_PROJECT':
      return (
        <AlertBox tone="warning" icon={AlertTriangle} title="Unsupported project" role="alert">
          <p>This project cannot currently be processed by the supported reproduction workflow.</p>
          {reason ? <p>{reason}</p> : null}
        </AlertBox>
      );
    case 'EXECUTION_FAILED':
      return (
        <AlertBox tone="danger" icon={XCircle} title="Execution failed" role="alert">
          <p>
            The investigation encountered an execution failure. This is not a NOT_REPRODUCED
            verdict.
          </p>
          {reason ? <p>{reason}</p> : null}
        </AlertBox>
      );
    case 'CLEANUP_FAILED':
      return (
        <AlertBox tone="danger" icon={AlertTriangle} title="Cleanup not confirmed" role="alert">
          <p>
            The runner did not confirm cleanup. Treat this run as unresolved and do not use its
            output as trusted evidence.
          </p>
          {reason ? <p>{reason}</p> : null}
        </AlertBox>
      );
    default:
      return null;
  }
}

function SecurityBadge({
  investigation,
  onOpenSecurity,
}: {
  investigation: Investigation;
  onOpenSecurity: (investigationId: string) => void;
}) {
  const presentation = securityPresentation(investigation.securityStatus, investigation.status);
  const flagged = isUnresolvedSecurity(investigation);
  const Icon = presentation.icon;
  const className = `holiday-security-badge holiday-security-badge--${presentation.tone}${
    flagged ? ' is-action' : ''
  }`;

  if (flagged) {
    return (
      <button
        type="button"
        className={className}
        onClick={() => onOpenSecurity(investigation.id)}
        aria-label={`${presentation.label}. Open Security Centre for ${investigation.repository}#${investigation.issueNumber}`}
        title="Open Security Centre"
      >
        <Icon size={14} aria-hidden="true" />
        <span>{presentation.label}</span>
        <span className="holiday-security-badge__hint">Open Security Centre</span>
      </button>
    );
  }

  return (
    <span className={className} aria-label={presentation.label}>
      <Icon size={14} aria-hidden="true" />
      <span>{presentation.label}</span>
    </span>
  );
}

function InvestigationPipeline({ investigation }: { investigation: Investigation }) {
  const pipeline = deriveInvestigationPipeline(investigation);

  return (
    <div className="holiday-pipeline">
      <div className="holiday-pipeline__head">
        <div>
          <p className="retro-eyebrow">Live pipeline</p>
          <h4 className="holiday-pipeline__title">Investigation progress</h4>
        </div>
        <p
          className={`holiday-pipeline__summary${pipeline.stopped ? ' is-stopped' : ''}`}
          aria-live="polite"
        >
          {pipeline.summary}
        </p>
      </div>

      <ol className="holiday-stepper" aria-label="Seven-step investigation pipeline">
        {pipeline.steps.map((step) => {
          const StepIcon = step.icon;
          const StateIcon =
            step.state === 'completed'
              ? CheckCircle2
              : step.state === 'active'
                ? LoaderCircle
                : step.state === 'failed'
                  ? XCircle
                  : step.state === 'interrupted'
                    ? AlertTriangle
                    : Circle;
          return (
            <li
              key={step.key}
              className={`holiday-step is-${step.state}`}
              data-state={step.state}
              aria-current={step.state === 'active' ? 'step' : undefined}
            >
              <span className="holiday-step__icon" aria-hidden="true">
                <StepIcon size={15} />
              </span>
              <span className="holiday-step__body">
                <span className="holiday-step__label">{step.label}</span>
                <span className="holiday-step__desc">{step.description}</span>
              </span>
              <span className="holiday-step__state">
                <StateIcon
                  size={13}
                  aria-hidden="true"
                  className={step.state === 'active' ? 'holiday-step__spinner' : undefined}
                />
                <span>{step.stateLabel}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const IN_PROGRESS_STATUSES: ReadonlySet<InvestigationStatus> = new Set<InvestigationStatus>([
  'QUEUED',
  'ANALYSING',
  'INSPECTING',
  'PREPARING',
  'EXECUTING',
  'EVALUATING',
]);

const EMPTY_ISSUE_ERROR =
  'Enter the link of a public GitHub issue or pull request, for example https://github.com/owner/repository/issues/123.';

interface FormFeedback {
  kind: 'success' | 'info' | 'error';
  title: string;
  detail?: string;
}

interface FieldErrors {
  issueUrl?: string;
  packageName?: string;
  reportedVersion?: string;
}

export function InvestigationWindow({
  investigations,
  refreshing,
  historyLoading,
  onRefresh,
  onInvestigationChange,
  onOpenSecurity,
  onSelectedInvestigationChange,
  onOpenTerminal,
}: InvestigationWindowProps) {
  const baseId = useId();
  const urlId = `${baseId}-issue-url`;
  const urlHintId = `${baseId}-issue-url-hint`;
  const urlErrorId = `${baseId}-issue-url-error`;
  const advancedId = `${baseId}-advanced`;
  const packageId = `${baseId}-package`;
  const packageHintId = `${baseId}-package-hint`;
  const packageErrorId = `${baseId}-package-error`;
  const versionId = `${baseId}-version`;
  const versionHintId = `${baseId}-version-hint`;
  const versionErrorId = `${baseId}-version-error`;
  const historyHeadingId = `${baseId}-history-heading`;
  const selectedHeadingId = `${baseId}-selected-heading`;

  const [issueUrl, setIssueUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [reportedVersion, setReportedVersion] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const selected = useMemo(() => {
    if (investigations.length === 0) return null;
    if (selectedId) {
      const match = investigations.find((inv) => inv.id === selectedId);
      if (match) return match;
    }
    return investigations[0];
  }, [investigations, selectedId]);

  // Choose the newest investigation once, then keep the user's selection stable
  // while polling or SSE refreshes replace the investigation objects.
  useEffect(() => {
    if (selectedId === null && investigations.length > 0) {
      setSelectedId(investigations[0].id);
    }
  }, [investigations, selectedId]);

  // Share the current selection with the desktop so other windows (Live Terminal)
  // can inspect the same investigation without a separate store.
  useEffect(() => {
    onSelectedInvestigationChange?.(selected?.id ?? null);
  }, [selected?.id, onSelectedInvestigationChange]);

  // Reuse the existing investigation SSE endpoint for live state updates of the
  // selected job. Only `state` frames are used; the Live Terminal event stream
  // belongs to Issue #16. Malformed frames are ignored and polling stays active.
  const selectedInvestigationId = selected?.id ?? null;
  useEffect(() => {
    if (!selectedInvestigationId) return;
    const source = new EventStream(
      `/api/investigations/${encodeURIComponent(selectedInvestigationId)}/events`
    );
    const handleState = (event: Event) => {
      const message = event as MessageEvent<string>;
      try {
        const updated: unknown = JSON.parse(message.data);
        if (isInvestigation(updated)) onInvestigationChange(updated);
      } catch {
        // Ignore malformed frames; App-level polling remains the fallback.
      }
    };
    source.addEventListener('state', handleState);
    return () => {
      source.removeEventListener('state', handleState);
      source.close();
    };
  }, [selectedInvestigationId, onInvestigationChange]);

  const validate = (): ParsedGitHubIssueUrl | null => {
    const nextErrors: FieldErrors = {};
    const trimmedUrl = issueUrl.trim();
    let parsed: ParsedGitHubIssueUrl | null = null;
    if (!trimmedUrl) {
      nextErrors.issueUrl = EMPTY_ISSUE_ERROR;
    } else {
      parsed = parseGitHubIssueUrl(trimmedUrl);
      if (!parsed) nextErrors.issueUrl = ISSUE_URL_ERROR;
    }
    if (packageName.trim().length > 214) {
      nextErrors.packageName = 'Package name must be 214 characters or fewer.';
    }
    if (reportedVersion.trim().length > 64) {
      nextErrors.reportedVersion = 'Reported version must be 64 characters or fewer.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0 ? parsed : null;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) return;

    const parsed = validate();
    if (!parsed) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setFeedback(null);

    const payload: { issueUrl: string; packageName?: string; reportedVersion?: string } = {
      issueUrl: parsed.canonicalUrl,
    };
    const trimmedPackage = packageName.trim();
    const trimmedVersion = reportedVersion.trim();
    if (trimmedPackage) payload.packageName = trimmedPackage;
    if (trimmedVersion) payload.reportedVersion = trimmedVersion;

    try {
      const response = await authedFetch('/api/investigations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafely(response);

      if (response.status === 201) {
        if (!isInvestigation(data)) {
          setFeedback({
            kind: 'error',
            title: 'Unexpected coordinator response',
            detail: 'The coordinator returned success, but the investigation record was missing. Refresh the history list.',
          });
          void onRefresh();
          return;
        }
        onInvestigationChange(data);
        setSelectedId(data.id);
        setFeedback({
          kind: 'success',
          title: `Investigation ${data.id} started`,
          detail: `TOVU queued ${data.repository}#${data.issueNumber}. Pipeline updates appear below as the job progresses.`,
        });
        void onRefresh();
        return;
      }

      // The coordinator returns the existing active investigation with HTTP 200
      // when the same issue already has an active job. This is not an error.
      if (response.status === 200) {
        if (!isInvestigation(data)) {
          setFeedback({
            kind: 'error',
            title: 'Unexpected duplicate response',
            detail: 'The coordinator did not return the existing investigation record. Please refresh the history list.',
          });
          return;
        }
        onInvestigationChange(data);
        setSelectedId(data.id);
        setFeedback({
          kind: 'info',
          title: `Investigation ${data.id} already exists`,
          detail: `An active investigation for ${data.repository}#${data.issueNumber} is already running. TOVU selected the existing job and did not start a duplicate.`,
        });
        void onRefresh();
        return;
      }

      // The API contract also lists HTTP 409 for active duplicates. Handle it
      // defensively without assuming that every duplicate uses 409.
      if (response.status === 409) {
        let existing: Investigation | undefined;
        if (isInvestigation(data)) {
          existing = data;
        } else {
          existing = investigations.find(
            (inv) =>
              sameIssueUrl(inv.issueUrl, parsed.canonicalUrl) && IN_PROGRESS_STATUSES.has(inv.status)
          );
        }
        if (existing) {
          if (!investigations.some((inv) => inv.id === existing.id)) {
            onInvestigationChange(existing);
          }
          setSelectedId(existing.id);
          setFeedback({
            kind: 'info',
            title: `Investigation ${existing.id} already exists`,
            detail: `An active investigation for ${existing.repository}#${existing.issueNumber} is already running. TOVU selected the existing job and did not start a duplicate.`,
          });
        } else {
          const detail = apiErrorMessage(
            data,
            'The coordinator reports that an active investigation already exists for this issue.'
          );
          setFeedback({
            kind: 'info',
            title: 'Investigation already exists',
            detail: `${detail} Refresh the history list to locate the existing job, then select it below.`,
          });
          void onRefresh();
        }
        return;
      }

      if (response.status === 401 || response.status === 429) {
        setFeedback({
          kind: 'info',
          title: response.status === 401 ? 'Sign in to investigate' : 'Usage limit reached',
          detail: apiErrorMessage(data, 'Try again later.'),
        });
        return;
      }

      if (response.status === 400) {
        setFeedback({
          kind: 'error',
          title: 'Submission rejected',
          detail: apiErrorMessage(data, 'Check the link and optional fields, then try again.'),
        });
        return;
      }

      setFeedback({
        kind: 'error',
        title: 'Could not start investigation',
        detail: apiErrorMessage(
          data,
          `The coordinator returned HTTP ${response.status}. Please try again.`
        ),
      });
    } catch {
      setFeedback({
        kind: 'error',
        title: 'Network error',
        detail: 'TOVU could not reach the coordinator. Check that the local API is running, then try again.',
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleIssueUrlChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setIssueUrl(event.target.value);
    setFieldErrors((prev) => ({ ...prev, issueUrl: undefined }));
    if (feedback) setFeedback(null);
  };

  const handleIssueUrlBlur = () => {
    const trimmed = issueUrl.trim();
    if (!trimmed) return;
    if (!parseGitHubIssueUrl(trimmed)) {
      setFieldErrors((prev) => ({ ...prev, issueUrl: ISSUE_URL_ERROR }));
    }
  };

  const handlePackageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPackageName(event.target.value);
    setFieldErrors((prev) => ({ ...prev, packageName: undefined }));
    if (feedback) setFeedback(null);
  };

  const handleVersionChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setReportedVersion(event.target.value);
    setFieldErrors((prev) => ({ ...prev, reportedVersion: undefined }));
    if (feedback) setFeedback(null);
  };

  const handleRefreshClick = () => {
    void onRefresh().catch(() => undefined);
  };

  const selectedStatus = selected ? statusPresentation(selected) : null;
  const selectedVerdict = selected ? verdictPresentation(selected) : null;
  const selectedCleanup = selected ? cleanupPresentation(selected.cleanupStatus) : null;
  const selectedUpdatedAt = selected ? formatTimestamp(selected.updatedAt || selected.createdAt) : '';
  return (
    <div className="holiday-window-content holiday-investigation">
      <div className="holiday-investigation__intro">
        <div>
          <p className="retro-eyebrow">Investigation Centre</p>
          <h3 className="retro-heading retro-heading--md">Reproduce a GitHub bug report</h3>
        </div>
        <p className="holiday-investigation__intro-text">
          Submit a public issue. TOVU checks the report for security flags, runs it in an air-gapped
          sandbox, and explains the verdict.
        </p>
      </div>

      <form className="holiday-form" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
        <div className="holiday-form__head">
          <span className="holiday-panel-icon holiday-panel-icon--lemon" aria-hidden="true">
            <GitBranch size={18} />
          </span>
          <div>
            <h4 className="holiday-form__title">Start from a GitHub issue or pull request</h4>
            <p className="holiday-form__subtitle">
              Paste its link. Optional overrides help when the package or version is
              unclear.
            </p>
          </div>
        </div>

        <div className="holiday-field">
          <div className="holiday-field__label-row">
            <label htmlFor={urlId} className="holiday-label">
              GitHub link{' '}
              <span className="holiday-label__tag holiday-label__tag--required">Required</span>
            </label>
          </div>
          <div className={`holiday-input-wrap${fieldErrors.issueUrl ? ' has-error' : ''}`}>
            <Link2 size={15} className="holiday-input-wrap__icon" aria-hidden="true" />
            <input
              id={urlId}
              name="issueUrl"
              type="url"
              className="holiday-input"
              value={issueUrl}
              onChange={handleIssueUrlChange}
              onBlur={handleIssueUrlBlur}
              placeholder="https://github.com/owner/repository/issues/123"
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              disabled={submitting}
              aria-required="true"
              aria-invalid={fieldErrors.issueUrl ? true : undefined}
              aria-describedby={
                fieldErrors.issueUrl ? `${urlHintId} ${urlErrorId}` : urlHintId
              }
            />
          </div>
          <p id={urlHintId} className="holiday-hint">
            Public GitHub issues and pull requests, open or closed.
          </p>
          {fieldErrors.issueUrl ? (
            <p id={urlErrorId} className="holiday-field-error" role="alert">
              <AlertCircle size={13} aria-hidden="true" />
              <span>{fieldErrors.issueUrl}</span>
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="holiday-advanced-toggle"
          aria-expanded={showAdvanced}
          aria-controls={advancedId}
          onClick={() => setShowAdvanced((open) => !open)}
          disabled={submitting}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          <span>{showAdvanced ? 'Hide advanced options' : 'Advanced options'}</span>
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={`holiday-advanced-toggle__chevron${showAdvanced ? ' is-open' : ''}`}
          />
        </button>

        <div id={advancedId} className="holiday-advanced-panel" hidden={!showAdvanced}>
          <div className="holiday-field-grid">
            <div className="holiday-field">
              <div className="holiday-field__label-row">
                <label htmlFor={packageId} className="holiday-label">
                  Package name <span className="holiday-label__tag">Optional</span>
                </label>
              </div>
              <div
                className={`holiday-input-wrap${fieldErrors.packageName ? ' has-error' : ''}`}
              >
                <Package size={15} className="holiday-input-wrap__icon" aria-hidden="true" />
                <input
                  id={packageId}
                  name="packageName"
                  type="text"
                  className="holiday-input"
                  value={packageName}
                  onChange={handlePackageChange}
                  placeholder="e.g. semver"
                  maxLength={214}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={submitting}
                  aria-invalid={fieldErrors.packageName ? true : undefined}
                  aria-describedby={
                    fieldErrors.packageName ? `${packageHintId} ${packageErrorId}` : packageHintId
                  }
                />
              </div>
              <p id={packageHintId} className="holiday-hint">
                Overrides the npm package TOVU detects from the issue.
              </p>
              {fieldErrors.packageName ? (
                <p id={packageErrorId} className="holiday-field-error" role="alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{fieldErrors.packageName}</span>
                </p>
              ) : null}
            </div>

            <div className="holiday-field">
              <div className="holiday-field__label-row">
                <label htmlFor={versionId} className="holiday-label">
                  Reported version <span className="holiday-label__tag">Optional</span>
                </label>
              </div>
              <div
                className={`holiday-input-wrap${fieldErrors.reportedVersion ? ' has-error' : ''}`}
              >
                <Clock size={15} className="holiday-input-wrap__icon" aria-hidden="true" />
                <input
                  id={versionId}
                  name="reportedVersion"
                  type="text"
                  className="holiday-input"
                  value={reportedVersion}
                  onChange={handleVersionChange}
                  placeholder="e.g. 7.5.1"
                  maxLength={64}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={submitting}
                  aria-invalid={fieldErrors.reportedVersion ? true : undefined}
                  aria-describedby={
                    fieldErrors.reportedVersion
                      ? `${versionHintId} ${versionErrorId}`
                      : versionHintId
                  }
                />
              </div>
              <p id={versionHintId} className="holiday-hint">
                Overrides the version where the bug was reported.
              </p>
              {fieldErrors.reportedVersion ? (
                <p id={versionErrorId} className="holiday-field-error" role="alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{fieldErrors.reportedVersion}</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="holiday-form__submit">
          <RetroButton
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={submitting}
            icon={<Play size={15} />}
          >
            {submitting ? 'Starting Investigation…' : 'Start Investigation'}
          </RetroButton>
          <span className="holiday-form__note">
            Uses the live Coordinator API. No simulated results.
          </span>
        </div>
      </form>

      {feedback ? (
        <AlertBox
          tone={
            feedback.kind === 'success' ? 'success' : feedback.kind === 'info' ? 'info' : 'danger'
          }
          icon={
            feedback.kind === 'success' ? CheckCircle2 : feedback.kind === 'info' ? Info : AlertCircle
          }
          title={feedback.title}
          role={feedback.kind === 'error' ? 'alert' : 'status'}
        >
          {feedback.detail ? <p>{feedback.detail}</p> : null}
        </AlertBox>
      ) : null}

      {selected && selectedStatus ? (
        <section className="holiday-selected" aria-labelledby={selectedHeadingId}>
          <div className="holiday-selected__head">
            <div className="holiday-selected__title-wrap">
              <p className="retro-eyebrow">
                {selected.repository}#{selected.issueNumber}
                {selected.id ? ` · ${selected.id}` : ''}
              </p>
              <h4 id={selectedHeadingId} className="retro-heading retro-heading--md">
                {selected.issueTitle || 'Untitled issue'}
              </h4>
              <div className="holiday-selected__badges">
                <span className={`retro-badge${selectedStatus.className}`}>
                  {selectedStatus.label}
                </span>
                {selectedVerdict ? (
                  <span className={`retro-badge${selectedVerdict.className}`}>
                    {selectedVerdict.label}
                  </span>
                ) : null}
                {selectedCleanup ? (
                  <span className={`retro-badge${selectedCleanup.className}`}>
                    {selectedCleanup.label}
                  </span>
                ) : null}
              </div>
            </div>
            <SecurityBadge investigation={selected} onOpenSecurity={onOpenSecurity} />
          </div>

          <ExceptionalStateAlerts investigation={selected} />

          <div className="holiday-selected__meta">
            <span className="holiday-selected__meta-item">
              <Package size={12} aria-hidden="true" />
              {selected.packageName
                ? `${selected.packageName}${selected.reportedVersion ? `@${selected.reportedVersion}` : ''}`
                : 'Package not set'}
            </span>
            {selected.latestVersion ? (
              <span className="holiday-selected__meta-item">
                <Scale size={12} aria-hidden="true" />
                {isPullRequest(selected) ? showVersion(selected.latestVersion) : `Latest ${selected.latestVersion}`}
              </span>
            ) : null}
            {selectedUpdatedAt ? (
              <span className="holiday-selected__meta-item">
                <Clock size={12} aria-hidden="true" />
                Updated {selectedUpdatedAt}
              </span>
            ) : null}
          </div>

          <div className="holiday-selected__actions">
            {onOpenTerminal ? (
              <button
                type="button"
                className="retro-button retro-button--secondary"
                onClick={() => onOpenTerminal(selected.id)}
              >
                Open in Live Terminal
              </button>
            ) : null}
          </div>

          <InvestigationPipeline investigation={selected} />
        </section>
      ) : null}

      <section className="holiday-history" aria-labelledby={historyHeadingId}>
        <div className="holiday-section-head">
          <div className="holiday-section-title">
            <span className="holiday-panel-icon holiday-panel-icon--gold" aria-hidden="true">
              <Clock size={15} />
            </span>
            <div>
              <p className="retro-eyebrow">History</p>
              <h4 id={historyHeadingId} className="holiday-section-title__heading">
                Recent investigations
              </h4>
            </div>
          </div>
          <div className="holiday-section-actions">
            <span className="retro-badge retro-badge--dark">{investigations.length} total</span>
            <RetroButton
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={13} />}
              loading={refreshing}
              onClick={handleRefreshClick}
            >
              {refreshing ? 'Refreshing' : 'Refresh'}
            </RetroButton>
          </div>
        </div>

        {historyLoading && investigations.length === 0 ? (
          <div className="holiday-empty holiday-empty--compact" role="status">
            <LoaderCircle size={22} className="holiday-spin" aria-hidden="true" />
            <p>Loading investigation history…</p>
            <span>
              Waiting for the TOVU Coordinator. Check that the local API is running if this
              persists.
            </span>
          </div>
        ) : investigations.length === 0 ? (
          <div className="holiday-empty holiday-empty--compact">
            <FileSearch size={22} aria-hidden="true" />
            <p>No investigations yet.</p>
            <span>Submit a public GitHub issue or pull request above to start the first investigation.</span>
          </div>
        ) : (
          <div className="holiday-history__list" role="group" aria-label="Recent investigations">
            {investigations.map((inv) => {
              const status = statusPresentation(inv);
              const verdict = verdictPresentation(inv);
              const security = securityPresentation(inv.securityStatus, inv.status);
              const SecurityIcon = security.icon;
              const updated = formatTimestamp(inv.updatedAt || inv.createdAt);
              const isSelected = selected?.id === inv.id;
              return (
                <button
                  key={inv.id}
                  type="button"
                  className={`holiday-history__row${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(inv.id)}
                >
                  <span className="holiday-history__main">
                    <span className="holiday-list__eyebrow">
                      {inv.repository}#{inv.issueNumber}
                      {updated ? ` · ${updated}` : ''}
                    </span>
                    <span className="holiday-history__title">
                      {inv.issueTitle || 'Untitled issue'}
                    </span>
                  </span>
                  <span className="holiday-history__meta">
                    <span className={`retro-badge${status.className}`}>{status.label}</span>
                    {verdict ? (
                      <span className={`retro-badge${verdict.className}`}>{verdict.label}</span>
                    ) : null}
                    <span className={`holiday-history__security is-${security.tone}`}>
                      <SecurityIcon size={11} aria-hidden="true" />
                      {security.shortLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default InvestigationWindow;

