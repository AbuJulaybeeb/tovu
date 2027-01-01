import { createHash } from 'node:crypto';
import type { DuplicateMatch, Investigation } from '../shared/types.js';
import { buildGatewayEndpoint, isValidGatewayUrl } from './gateway.js';

export function getPineconeConnectorMode(): 'connector' | 'api-key' | 'local-semantic' {
  if (isValidGatewayUrl(process.env.PINECONE_CONNECTOR_URL)) return 'connector';
  if (process.env.PINECONE_API_KEY?.trim() && isValidGatewayUrl(process.env.PINECONE_INDEX_HOST)) {
    return 'api-key';
  }
  return 'local-semantic';
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_.\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/**
 * Deterministic 64-dim hashed bag-of-ngrams embedding for Pinecone compatibility
 * and local cosine similarity when no external embedding model is configured.
 */
function buildSemanticVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenize(text);
  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Number(Math.max(0, Math.min(1, dot)).toFixed(3));
}

/** Marks whose memory an entry is, without sending the account id to Pinecone. */
export function ownerTag(userId: string): string {
  return createHash('sha256').update(`tovu:${userId}`).digest('hex').slice(0, 24);
}

/** Searches one person's own history, or everyone's when `owner` is null. */
export async function findPotentialDuplicates(
  current: Pick<Investigation, 'id' | 'repository' | 'issueNumber' | 'issueTitle' | 'issueBody'>,
  existingInvestigations: Investigation[],
  owner: string | null = null
): Promise<DuplicateMatch[]> {
  const queryText = `${current.repository} ${current.issueTitle} ${current.issueBody.slice(0, 1200)}`;
  const queryVec = buildSemanticVector(queryText);

  const connectorUrl = isValidGatewayUrl(process.env.PINECONE_CONNECTOR_URL)
    ? process.env.PINECONE_CONNECTOR_URL!.trim()
    : '';
  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexHost = isValidGatewayUrl(process.env.PINECONE_INDEX_HOST)
    ? process.env.PINECONE_INDEX_HOST!.trim()
    : '';

  if (connectorUrl || (apiKey && indexHost)) {
    try {
      const endpoint = connectorUrl
        ? buildGatewayEndpoint(connectorUrl, '/query')
        : buildGatewayEndpoint(indexHost!, '/query');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (!connectorUrl && apiKey) headers['Api-Key'] = apiKey;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vector: queryVec,
          topK: 5,
          includeMetadata: true,
          ...(owner ? { filter: { owner: { $eq: owner } } } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          matches?: Array<{
            id: string;
            score: number;
            metadata?: {
              repository?: string;
              issueNumber?: number;
              title?: string;
              verdict?: Investigation['verdict'];
            };
          }>;
        };

        return (data.matches || [])
          .filter((m) => m.id !== current.id && m.score >= 0.45)
          .slice(0, 3)
          .map((m) => ({
            investigationId: m.id,
            repository: m.metadata?.repository || current.repository,
            issueNumber: Number(m.metadata?.issueNumber || 0),
            title: m.metadata?.title || 'Previous investigation',
            verdict: m.metadata?.verdict || 'UNCLEAR',
            similarity: Number(m.score.toFixed(3)),
            source: 'pinecone' as const,
          }));
      }
      if (!res.ok) {
        console.warn(`[TOVU Pinecone] query returned HTTP ${res.status}; falling back to local semantic memory`);
      }
    } catch (err) {
      console.warn(
        `[TOVU Pinecone] query failed (${err instanceof Error ? err.message : 'unknown error'}); falling back to local semantic memory`
      );
    }
  }

  // Local semantic cosine search across SQLite investigation history
  const matches: DuplicateMatch[] = [];
  for (const inv of existingInvestigations) {
    if (inv.id === current.id) continue;
    const candidateText = `${inv.repository} ${inv.issueTitle} ${inv.issueBody.slice(0, 1200)}`;
    const score = cosineSimilarity(queryVec, buildSemanticVector(candidateText));
    if (score >= 0.35) {
      matches.push({
        investigationId: inv.id,
        repository: inv.repository,
        issueNumber: inv.issueNumber,
        title: inv.issueTitle,
        verdict: inv.verdict,
        similarity: score,
        source: 'local-semantic',
      });
    }
  }

  return matches.sort((a, b) => b.similarity - a.similarity).slice(0, 3);
}

export async function indexInvestigationInPinecone(inv: Investigation, owner = ''): Promise<void> {
  const connectorUrl = isValidGatewayUrl(process.env.PINECONE_CONNECTOR_URL)
    ? process.env.PINECONE_CONNECTOR_URL!.trim()
    : '';
  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexHost = isValidGatewayUrl(process.env.PINECONE_INDEX_HOST)
    ? process.env.PINECONE_INDEX_HOST!.trim()
    : '';
  if (!connectorUrl && !(apiKey && indexHost)) return;

  const text = `${inv.repository} ${inv.issueTitle} ${inv.issueBody.slice(0, 1200)}`;
  const vector = buildSemanticVector(text);

  const endpoint = connectorUrl
    ? buildGatewayEndpoint(connectorUrl, '/vectors/upsert')
    : buildGatewayEndpoint(indexHost!, '/vectors/upsert');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!connectorUrl && apiKey) headers['Api-Key'] = apiKey;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vectors: [
          {
            id: inv.id,
            values: vector,
            metadata: {
              repository: inv.repository,
              issueNumber: inv.issueNumber,
              title: inv.issueTitle,
              verdict: inv.verdict,
              owner,
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(`[TOVU Pinecone] upsert returned HTTP ${res.status} for ${inv.id}`);
    }
  } catch (err) {
    console.warn(
      `[TOVU Pinecone] upsert failed for ${inv.id} (${err instanceof Error ? err.message : 'unknown error'})`
    );
  }
}
