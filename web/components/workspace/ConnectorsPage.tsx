import React, { useState } from 'react';
import {
  ArrowRight,
  Brain,
  Database,
  FolderArchive,
  FolderGit2,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { SandboxTelemetry } from '../../../shared/types.js';

interface ConnectorsPageProps {
  telemetry: SandboxTelemetry | null;
  onRefresh: () => Promise<void>;
  darkMode: boolean;
}

export const ConnectorsPage: React.FC<ConnectorsPageProps> = ({
  telemetry,
  onRefresh,
  darkMode,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const cardBg = darkMode ? 'bg-[#121614] border-white/10' : 'bg-white border-black/8';
  const mutedText = darkMode ? 'text-[#98A39D]' : 'text-[#5C6661]';

  const connectors = telemetry?.connectors ?? null;
  const diagnosticCards = [
    {
      name: 'GitHub Connector',
      mode: connectors ? connectors.github : null,
      icon: FolderGit2,
      detail: 'Read-only public repository issue ingestion (private repositories refused).',
      modesHelp: 'connector (Fly.io Sprites) · token · public-api',
    },
    {
      name: 'AI Model Connector',
      mode: connectors ? connectors.ai : null,
      icon: Brain,
      detail: 'Extracts bug summary, versions, and minimal JS reproduction test.',
      modesHelp: 'connector (Fly.io Sprites) · api-key · deterministic-parser',
    },
    {
      name: 'Box Evidence Vault',
      mode: connectors ? connectors.box : null,
      icon: FolderArchive,
      detail: 'Archives evidence bundles to Tovu/Investigations or Tovu/Quarantine.',
      modesHelp: 'connector (Fly.io Sprites) · token · local-vault',
    },
    {
      name: 'Pinecone Duplicate Memory',
      mode: connectors ? connectors.pinecone : null,
      icon: Database,
      detail: 'Semantic vector similarity search across past bug investigations.',
      modesHelp: 'connector (Fly.io Sprites) · api-key · local-semantic',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#65A30D] dark:text-[#C4F135] font-bold">
            Fly.io Sprites Connectors &amp; Isolation
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Split-Trust Boundary &amp; Connector Diagnostics
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Live telemetry from <code className="font-mono">GET /api/health</code> showing the
            zero-key Runner boundary and active connector modes.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${cardBg}`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh diagnostics
        </button>
      </div>

      {!telemetry && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-500 font-medium">
          Coordinator telemetry is currently unavailable (offline or unreachable). Live connector
          modes and Runner isolation status cannot be verified until <code className="font-mono">GET /api/health</code> responds.
        </div>
      )}

      {/* Split-Trust Boundary Visualization */}
      <section className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-extrabold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
            Split-Trust Sprite Architecture
          </h2>
          <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-[#C4F135]/20 text-[#3F6212] dark:text-[#C4F135] font-bold">
            Zero raw secrets inside Runner
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-center">
          {/* Coordinator Sprite */}
          <div
            className={`lg:col-span-5 rounded-xl border p-4 space-y-2 ${
              darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold flex items-center gap-2">
                <Server className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                tovu-coordinator
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  telemetry?.coordinatorOnline
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {telemetry?.coordinatorOnline ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            <ul className={`text-xs space-y-1 ${mutedText}`}>
              <li>• Holds org-level Fly.io Sprites Connector Gateway access</li>
              <li>• Zero raw provider secrets written to disk</li>
              <li>• Runs Security Gate + downloads npm tarballs before handoff</li>
            </ul>
          </div>

          {/* Boundary Arrow */}
          <div className="lg:col-span-1 flex flex-col items-center justify-center gap-1 py-2">
            <ArrowRight className="w-5 h-5 text-[#65A30D] dark:text-[#C4F135] rotate-90 lg:rotate-0" />
            <span className="text-[10px] font-mono uppercase tracking-wider opacity-60 text-center">
              Tarball Only
            </span>
          </div>

          {/* Runner Sprite */}
          <div
            className={`lg:col-span-5 rounded-xl border p-4 space-y-2 ${
              darkMode ? 'bg-[#0B0E0C] border-white/10' : 'bg-[#F6F7F8] border-black/8'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#65A30D] dark:text-[#C4F135]" />
                tovu-runner-base
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  telemetry?.runnerOnline
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {telemetry?.runnerOnline ? 'ISOLATED' : 'OFFLINE'}
              </span>
            </div>
            <ul className={`text-xs space-y-1 ${mutedText}`}>
              <li>
                •{' '}
                <strong className="font-mono">
                  {telemetry ? telemetry.runnerEnvKeysCount : 'Unavailable'}
                </strong>{' '}
                env keys · <strong>0</strong> connectors attached
              </li>
              <li className="flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#C4F135]" />
                Outbound network:{' '}
                <strong>
                  {telemetry
                    ? telemetry.runnerNetworkBlocked
                      ? 'Blocked'
                      : 'Unverified'
                    : 'Unavailable'}
                </strong>
              </li>
              <li>
                • Restored to clean checkpoint{' '}
                <code className="font-mono">
                  {telemetry ? telemetry.lastCheckpointId || 'v1' : 'unavailable'}
                </code>{' '}
                after every run
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 4 Integration Diagnostic Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {diagnosticCards.map((card) => {
          const Icon = card.icon;
          const isLiveConnector = card.mode === 'connector';
          return (
            <div key={card.name} className={`rounded-2xl border p-5 space-y-3 ${cardBg}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#C4F135]/15 flex items-center justify-center text-[#65A30D] dark:text-[#C4F135]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">{card.name}</h3>
                    <p className={`text-[11px] font-mono ${mutedText}`}>{card.modesHelp}</p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase shrink-0 ${
                    isLiveConnector
                      ? 'bg-[#C4F135] text-[#0A0D0B]'
                      : darkMode
                        ? 'bg-white/10 text-white/80'
                        : 'bg-black/8 text-black/75'
                  }`}
                >
                  {card.mode === null
                    ? 'Unavailable'
                    : isLiveConnector
                      ? 'Sprites Connector'
                      : `Fallback: ${card.mode}`}
                </span>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>{card.detail}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
};
