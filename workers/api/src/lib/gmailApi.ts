import { decryptSecret, encryptSecret } from './tokenCrypto';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type GmailEnv = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
};

export type GmailConnectionTokens = {
  id: string;
  email: string;
  refresh_token_enc: string | null;
  access_token_enc: string | null;
  token_expires_at: string | null;
};

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  body?: { attachmentId?: string; data?: string; size?: number };
  parts?: GmailPart[];
  headers?: { name: string; value: string }[];
};

export type GmailMessage = {
  id: string;
  labelIds?: string[];
  internalDate?: string;
  payload?: GmailPart;
};

export function oauthConfigured(env: GmailEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

export function redirectUri(env: GmailEnv, requestUrl: string): string {
  const fixed = env.GOOGLE_REDIRECT_URI?.trim();
  if (fixed) return fixed;
  return `${new URL(requestUrl).origin}/api/gmail/oauth/callback`;
}

export function googleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'false',
    state: input.state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
};

async function postToken(body: URLSearchParams): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  return (await res.json()) as TokenResponse;
}

export async function exchangeCode(input: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: string }> {
  const json = await postToken(
    new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: 'authorization_code',
    }),
  );
  if (!json.access_token) {
    throw new Error('token_exchange_failed');
  }
  const expiresAt = new Date(Date.now() + (json.expires_in ?? 3600) * 1000).toISOString();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresAt,
  };
}

async function refreshAccessToken(input: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ accessToken: string; expiresAt: string }> {
  const json = await postToken(
    new URLSearchParams({
      refresh_token: input.refreshToken,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      grant_type: 'refresh_token',
    }),
  );
  if (!json.access_token) {
    throw new Error('token_refresh_failed');
  }
  return {
    accessToken: json.access_token,
    expiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000).toISOString(),
  };
}

export async function gmailGet<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${GMAIL_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new Error('gmail_unauthorized');
  }
  if (!res.ok) {
    throw new Error('gmail_request_failed');
  }
  return (await res.json()) as T;
}

export async function getAccessToken(input: {
  db: D1Database;
  env: GmailEnv;
  secret: string;
  conn: GmailConnectionTokens;
}): Promise<string> {
  const now = Date.now();
  const expires = input.conn.token_expires_at ? Date.parse(input.conn.token_expires_at) : 0;
  if (input.conn.access_token_enc && expires - 60_000 > now) {
    return decryptSecret(input.conn.access_token_enc, input.secret);
  }
  if (!input.conn.refresh_token_enc || !input.env.GOOGLE_CLIENT_ID || !input.env.GOOGLE_CLIENT_SECRET) {
    throw new Error('token_refresh_failed');
  }
  const refreshToken = await decryptSecret(input.conn.refresh_token_enc, input.secret);
  const refreshed = await refreshAccessToken({
    refreshToken,
    clientId: input.env.GOOGLE_CLIENT_ID,
    clientSecret: input.env.GOOGLE_CLIENT_SECRET,
  });
  await input.db
    .prepare(
      `UPDATE gmail_connections
       SET access_token_enc = ?, token_expires_at = ?, last_error = NULL
       WHERE id = ?`,
    )
    .bind(await encryptSecret(refreshed.accessToken, input.secret), refreshed.expiresAt, input.conn.id)
    .run();
  return refreshed.accessToken;
}

export async function fetchProfileEmail(accessToken: string): Promise<string> {
  const profile = await gmailGet<{ emailAddress?: string }>(accessToken, '/profile');
  const email = profile.emailAddress?.trim().toLowerCase();
  if (!email) throw new Error('profile_missing');
  return email;
}

export function headerValue(part: GmailPart | undefined, name: string): string | null {
  const found = part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return found?.value?.trim() || null;
}

export function decodeBase64Url(data: string): Uint8Array {
  const padded = data.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function collectParts(part: GmailPart | undefined, into: GmailPart[] = []): GmailPart[] {
  if (!part) return into;
  into.push(part);
  for (const child of part.parts ?? []) {
    collectParts(child, into);
  }
  return into;
}

export function isReceiptAttachment(part: GmailPart): boolean {
  const name = (part.filename ?? '').toLowerCase();
  const mime = (part.mimeType ?? '').toLowerCase();
  if (!part.body?.attachmentId) return false;
  if (mime.startsWith('image/') || mime === 'application/pdf') return true;
  return /\.(pdf|png|jpe?g|webp|gif)$/.test(name);
}

export function extractPlainText(part: GmailPart | undefined): string {
  const parts = collectParts(part);
  const plain = parts.find((p) => p.mimeType === 'text/plain' && p.body?.data);
  if (plain?.body?.data) {
    return new TextDecoder().decode(decodeBase64Url(plain.body.data));
  }
  const html = parts.find((p) => p.mimeType === 'text/html' && p.body?.data);
  if (html?.body?.data) {
    return new TextDecoder()
      .decode(decodeBase64Url(html.body.data))
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return '';
}

export function receivedOnFromMessage(message: GmailMessage): string {
  const header = headerValue(message.payload, 'Date');
  if (header) {
    const parsed = Date.parse(header);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString().slice(0, 10);
    }
  }
  if (message.internalDate) {
    const ms = Number(message.internalDate);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function looksLikeLoginLink(text: string): boolean {
  const hasUrl = /https?:\/\//i.test(text);
  if (!hasUrl) return false;
  return /ログイン|サインイン|sign[\s-]?in|login|マイページ|請求書.*ダウンロード|download/i.test(text);
}
