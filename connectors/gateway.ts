/**
 * Helpers for Fly.io Sprites Connector Gateway URLs.
 *
 * Sprites Connectors hold third-party API keys outside the Sprite and proxy requests via:
 *   http://sprite.internal/v1/gateway/<provider>/<connection_id>/...
 *   https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/...
 *
 * When a connector URL is active, callers must NEVER attach raw API keys or Bearer tokens.
 */

export function normalizeGatewayBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported connector URL protocol: ${parsed.protocol}`);
  }
  return trimmed;
}

export function isSpritesGatewayUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl?.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const isSpritesHost =
      parsed.hostname === 'sprite.internal' || parsed.hostname === 'api.sprites.dev';
    return isSpritesHost && parsed.pathname.includes('/v1/gateway/');
  } catch {
    return false;
  }
}

/**
 * Joins a gateway base URL and relative API path without duplicating overlapping suffixes
 * (e.g. if AI_CONNECTOR_URL already ends in /v1 and path starts with /v1/chat/completions).
 */
export function buildGatewayEndpoint(baseUrl: string, apiPath: string): string {
  const cleanBase = normalizeGatewayBaseUrl(baseUrl);
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;

  if (cleanBase.endsWith('/v1') && cleanPath.startsWith('/v1/')) {
    return `${cleanBase}${cleanPath.slice(3)}`;
  }
  if (cleanBase.endsWith('/api/2.0') && cleanPath.startsWith('/api/2.0/')) {
    return `${cleanBase}${cleanPath.slice(8)}`;
  }
  return `${cleanBase}${cleanPath}`;
}
