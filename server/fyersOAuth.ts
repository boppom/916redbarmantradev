import crypto from 'node:crypto';
import { ProxyAgent, fetch as undiciFetch } from 'undici';

export interface OAuthStateRecord {
  nonceHash: string;
  expiresAt: number;
}

export interface FyersSessionProfile {
  fyId: string;
  name: string;
  emailMasked?: string;
}

export interface FyersSessionRecord {
  accessToken: string;
  profile: FyersSessionProfile;
  createdAt: number;
  expiresAt: number;
}

export interface CachedOrderResult {
  ok: boolean;
  orderId?: string;
  message: string;
  status: number;
  timestamp: number;
}

interface FyersGlobalStores {
  oauthStates: Map<string, OAuthStateRecord>;
  sessions: Map<string, FyersSessionRecord>;
  idempotency: Map<string, CachedOrderResult>;
  proxyAgentCache?: { url: string; agent: ProxyAgent };
}

const GLOBAL_KEY = '__nifty916_fyers_stores__';
const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STATES = 500;
const MAX_SESSIONS = 200;
const MAX_IDEMPOTENCY = 1000;

export const OAUTH_NONCE_COOKIE = 'fyers_oauth_nonce';
export const FYERS_SESSION_COOKIE = 'fyers_session';
export const OAUTH_CALLBACK_PATH = '/auth/callback';

function getStores(): FyersGlobalStores {
  const g = globalThis as unknown as Record<string, FyersGlobalStores | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = {
      oauthStates: new Map(),
      sessions: new Map(),
      idempotency: new Map(),
    };
  }
  return g[GLOBAL_KEY]!;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function getAppUrl(): string {
  const raw = process.env.APP_URL?.trim() ?? '';
  if (!raw || raw === 'MY_APP_URL') return '';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  const appUrl = getAppUrl();
  if (!appUrl) return '';
  try {
    const parsed = new URL(appUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getFyersRedirectUri(): string {
  const appUrl = getAppUrl();
  if (appUrl) {
    return `${appUrl}${OAUTH_CALLBACK_PATH}`;
  }
  return '';
}

export function getFyersClientId(): string {
  const raw = process.env.FYERS_CLIENT_ID?.trim() ?? '';
  if (!raw || raw.includes('PASTE_YOUR')) return '';
  return raw;
}

export function getFyersSecretId(): string {
  const raw = process.env.FYERS_SECRET_ID?.trim() ?? '';
  if (!raw || raw.includes('PASTE_YOUR')) return '';
  return raw;
}

export function getEnvAccessToken(): string {
  const raw = process.env.FYERS_ACCESS_TOKEN?.trim() ?? '';
  if (!raw || raw.includes('PASTE_YOUR')) return '';
  return raw;
}

export function getValidatedProxyUrl(): string | null {
  const raw = process.env.FYERS_PROXY_URL?.trim() ?? '';
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return raw;
  } catch {
    return null;
  }
}

export function isFyersConfigured(): boolean {
  return Boolean(getFyersClientId() && getFyersSecretId() && getFyersRedirectUri());
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  const expected = getExpectedOrigin();
  if (expected) {
    return originHeader === expected;
  }
  // Strict fallback for local dev when APP_URL is unset/placeholder
  return originHeader === 'http://localhost:3000' || originHeader === 'http://127.0.0.1:3000';
}

function pruneExpired<T extends { expiresAt?: number; timestamp?: number }>(
  map: Map<string, T>,
  maxSize: number,
  ttlMs: number
) {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    const exp = v.expiresAt ?? (v.timestamp ? v.timestamp + ttlMs : 0);
    if (exp <= now) {
      map.delete(k);
    }
  }
  while (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function createOAuthState(): { state: string; nonce: string } {
  const { oauthStates } = getStores();
  pruneExpired(oauthStates, MAX_STATES, STATE_TTL_MS);

  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  oauthStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: Date.now() + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(state: string, nonce: string): boolean {
  if (!state || !nonce) return false;
  const { oauthStates } = getStores();
  const record = oauthStates.get(state);
  oauthStates.delete(state); // Always single-use
  if (!record || record.expiresAt <= Date.now()) {
    return false;
  }
  const actualBuf = Buffer.from(sha256Hex(nonce), 'hex');
  const expectedBuf = Buffer.from(record.nonceHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function createSession(accessToken: string, profile: FyersSessionProfile): string {
  const { sessions } = getStores();
  pruneExpired(sessions, MAX_SESSIONS, SESSION_TTL_MS);

  const sessionId = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  sessions.set(sessionId, {
    accessToken,
    profile,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return sessionId;
}

export function getSession(sessionId: string | undefined): FyersSessionRecord | null {
  if (!sessionId) return null;
  const { sessions } = getStores();
  const record = sessions.get(sessionId);
  if (!record) return null;
  if (record.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return record;
}

export function deleteSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  const { sessions } = getStores();
  sessions.delete(sessionId);
}

export function getActiveAccessToken(sessionId: string | undefined): {
  token: string;
  source: 'SESSION' | 'ENV';
  profile: FyersSessionProfile | null;
} | null {
  const session = getSession(sessionId);
  if (session) {
    return {
      token: session.accessToken,
      source: 'SESSION',
      profile: session.profile,
    };
  }
  const envToken = getEnvAccessToken();
  if (envToken) {
    return {
      token: envToken,
      source: 'ENV',
      profile: null,
    };
  }
  return null;
}

export function getCachedOrderResult(clientOrderKey: string): CachedOrderResult | null {
  const { idempotency } = getStores();
  const entry = idempotency.get(clientOrderKey);
  if (!entry) return null;
  if (entry.timestamp + IDEMPOTENCY_TTL_MS <= Date.now()) {
    idempotency.delete(clientOrderKey);
    return null;
  }
  return entry;
}

export function saveCachedOrderResult(clientOrderKey: string, result: CachedOrderResult): void {
  const { idempotency } = getStores();
  pruneExpired(idempotency, MAX_IDEMPOTENCY, IDEMPOTENCY_TTL_MS);
  idempotency.set(clientOrderKey, result);
}

export function buildFyersAuthorizeUrl(state: string): string {
  const clientId = getFyersClientId();
  const redirectUri = getFyersRedirectUri();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
  });
  return `https://api-t1.fyers.in/api/v3/generate-authcode?${params.toString()}`;
}

export function buildCookieOptions(path: string, maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path,
    maxAge: maxAgeMs,
  };
}

export function renderOAuthCallbackHtml(
  outcome: { type: 'OAUTH_AUTH_SUCCESS' } | { type: 'OAUTH_AUTH_ERROR'; error: string }
): string {
  const targetOrigin = getExpectedOrigin();
  const payloadJson = JSON.stringify(outcome).replace(/</g, '\\u003c');
  const originJson = JSON.stringify(targetOrigin).replace(/</g, '\\u003c');
  const statusTitle =
    outcome.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Fyers connected successfully.'
      : 'Fyers authentication could not be completed.';
  const statusSub =
    outcome.type === 'OAUTH_AUTH_SUCCESS'
      ? 'You can close this window and return to the scanner.'
      : 'Please close this window and try connecting again.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Fyers Authentication</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0b0f17; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
    .box { max-width: 360px; padding: 24px; border: 1px solid #1e293b; border-radius: 10px; background: #111827; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 13px; color: #94a3b8; margin: 0; }
  </style>
</head>
<body>
  <div class="box">
    <h1>${statusTitle}</h1>
    <p>${statusSub}</p>
  </div>
  <script>
    (function () {
      var payload = ${payloadJson};
      var origin = ${originJson} || window.location.origin;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, origin);
        }
      } catch (e) {}
      setTimeout(function () {
        try { window.close(); } catch (e) {}
      }, 300);
    })();
  </script>
</body>
</html>`;
}

export async function fyersFetch(
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<{ ok: boolean; status: number; text: string; json: () => unknown }> {
  const stores = getStores();
  const proxyUrl = getValidatedProxyUrl();
  let dispatcher: ProxyAgent | undefined;

  if (proxyUrl) {
    if (!stores.proxyAgentCache || stores.proxyAgentCache.url !== proxyUrl) {
      stores.proxyAgentCache = {
        url: proxyUrl,
        agent: new ProxyAgent(proxyUrl),
      };
    }
    dispatcher = stores.proxyAgentCache.agent;
  }

  const resp = await undiciFetch(url, {
    method: init.method ?? 'GET',
    headers: init.headers,
    body: init.body,
    dispatcher,
    signal: AbortSignal.timeout(init.timeoutMs ?? 12_000),
  });

  const text = await resp.text();
  return {
    ok: resp.status >= 200 && resp.status < 300,
    status: resp.status,
    text,
    json: () => JSON.parse(text),
  };
}
