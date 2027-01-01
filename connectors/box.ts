import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BoxExportRecord, Investigation } from '../shared/types.js';
import { isPullRequest, showVersion, sidesOf } from '../shared/labels.js';
import { buildGatewayEndpoint, isValidGatewayUrl } from './gateway.js';

export function getBoxConnectorMode(): 'connector' | 'token' | 'local-vault' {
  if (isValidGatewayUrl(process.env.BOX_CONNECTOR_URL)) return 'connector';
  if (process.env.BOX_ACCESS_TOKEN?.trim()) return 'token';
  return 'local-vault';
}

export function buildInvestigationMarkdownReport(inv: Investigation): string {
  const lines = [
    `# TOVU Investigation Report — ${inv.id}`,
    '',
    `**Repository:** ${inv.repository}#${inv.issueNumber}`,
    `**${isPullRequest(inv) ? 'Pull request' : 'Issue'}:** ${inv.issueTitle}`,
    `**URL:** ${inv.issueUrl}`,
    `**Package:** ${inv.packageName ?? 'N/A'}`,
    `**Compared:** ${sidesOf(inv).before} \`${inv.reportedVersion ?? 'N/A'}\`, ${sidesOf(inv).after} \`${inv.latestVersion ?? 'N/A'}\``,
    `**Verdict:** \`${inv.verdict}\``,
    `**Security Status:** \`${inv.securityStatus}\``,
    `**Cleanup Confirmed:** \`${inv.cleanupStatus}\` (${inv.cleanupCheckpointId ?? 'N/A'})`,
    '',
    `## Deterministic Verdict Reasoning`,
    inv.verdictReason,
    '',
    `## Security Inspection`,
    inv.securityFlags.length === 0
      ? 'No suspicious patterns or prompt-injection attempts detected.'
      : inv.securityFlags
          .map((f) => `- **[${f.severity}] ${f.category} (${f.id})**: ${f.reason} — \`${f.snippet}\``)
          .join('\n'),
    '',
    `## Generated Minimal Reproduction Test`,
    '```javascript',
    inv.generatedTest || '// No test generated',
    '```',
    '',
    `## Execution Evidence`,
  ];

  if (inv.reportedRuns) {
    lines.push(
      `### ${sidesOf(inv).before} (\`${showVersion(inv.reportedRuns.version)}\`) — ${inv.reportedRuns.bugReproducedCount}/${inv.reportedRuns.totalRuns} reproduced`
    );
    for (const a of inv.reportedRuns.attempts) {
      lines.push(
        `- Run #${a.attempt}: exit=${a.exitCode}, duration=${a.durationMs}ms, bugMatched=${a.matchedBugSignature}, netBlocked=${a.networkBlockedAttempts}`
      );
      if (a.stdout) lines.push(`  - stdout: \`${a.stdout.slice(0, 300).replace(/\n/g, ' ')}\``);
      if (a.stderr) lines.push(`  - stderr: \`${a.stderr.slice(0, 300).replace(/\n/g, ' ')}\``);
    }
  }

  if (inv.latestRuns) {
    lines.push(
      '',
      `### ${sidesOf(inv).after} (\`${showVersion(inv.latestRuns.version)}\`) — ${inv.latestRuns.bugReproducedCount}/${inv.latestRuns.totalRuns} reproduced`
    );
    for (const a of inv.latestRuns.attempts) {
      lines.push(
        `- Run #${a.attempt}: exit=${a.exitCode}, duration=${a.durationMs}ms, bugMatched=${a.matchedBugSignature}, netBlocked=${a.networkBlockedAttempts}`
      );
    }
  }

  lines.push('', '## Suggested Maintainer Reply', inv.suggestedReply || '_None_', '');
  return lines.join('\n');
}

export async function exportInvestigationToBox(inv: Investigation): Promise<BoxExportRecord> {
  const isQuarantine = inv.securityStatus === 'QUARANTINED' || inv.securityStatus === 'FLAGGED';
  const folder: BoxExportRecord['folder'] = isQuarantine
    ? 'Tovu/Quarantine'
    : 'Tovu/Investigations';
  const fileName = `${inv.id}-${inv.repository.replace('/', '-')}-${isPullRequest(inv) ? 'pr' : 'issue'}-${inv.issueNumber}.md`;
  const markdown = buildInvestigationMarkdownReport(inv);

  const connectorUrl = isValidGatewayUrl(process.env.BOX_CONNECTOR_URL)
    ? process.env.BOX_CONNECTOR_URL!.trim()
    : '';
  const accessToken = process.env.BOX_ACCESS_TOKEN?.trim();
  const parentFolderId =
    (isQuarantine ? process.env.BOX_QUARANTINE_FOLDER_ID : process.env.BOX_FOLDER_ID) || '0';

  if (connectorUrl || accessToken) {
    const uploadEndpoint = connectorUrl
      ? // Fly's gateway maps this to upload.box.com; it rejects Box's own /api/2.0 upload path.
        buildGatewayEndpoint(connectorUrl, '/upload/files/content')
      : 'https://upload.box.com/api/2.0/files/content';

    const form = new FormData();
    form.append('attributes', JSON.stringify({ name: fileName, parent: { id: parentFolderId } }));
    form.append('file', new Blob([markdown], { type: 'text/markdown' }), fileName);

    const headers: Record<string, string> = {};
    if (!connectorUrl && accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await fetch(uploadEndpoint, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Box upload failed (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as { entries?: Array<{ id?: string }> };
    const fileId = data.entries?.[0]?.id;

    return {
      exportedAt: new Date().toISOString(),
      folder,
      fileName,
      fileId,
      webUrl: fileId ? `https://app.box.com/file/${fileId}` : undefined,
      mode: 'box-api',
    };
  }

  // Persistent local Evidence Vault fallback (writes real file on disk)
  const vaultRoot = process.env.VERCEL
    ? path.join(os.tmpdir(), 'tovu-vault')
    : path.resolve(process.cwd(), 'data', 'vault');
  const vaultDir = path.join(vaultRoot, isQuarantine ? 'Quarantine' : 'Investigations');
  await fs.mkdir(vaultDir, { recursive: true });
  const filePath = path.join(vaultDir, fileName);
  await fs.writeFile(filePath, markdown, 'utf8');

  return {
    exportedAt: new Date().toISOString(),
    folder,
    fileName,
    mode: 'local-vault',
  };
}
