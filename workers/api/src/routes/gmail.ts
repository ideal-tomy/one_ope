import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import {
  exchangeCode,
  fetchProfileEmail,
  googleAuthUrl,
  oauthConfigured,
  redirectUri,
} from '../lib/gmailApi';
import type { JobMessage } from '../lib/jobs';
import { decryptSecret, encryptSecret, tokenSecret } from '../lib/tokenCrypto';
import { requireAuth } from '../middleware/auth';

export const gmail = new Hono<AppEnv>();

type ConnectionRow = {
  id: string;
  email: string;
  status: string;
  target_label: string;
  connected_at: string | null;
  last_fetch_at: string | null;
  last_error: string | null;
};

function settingsPath(returnTo: string | null | undefined): string {
  return returnTo === '/pc/settings' ? '/pc/settings' : '/m/settings';
}

function oauthReady(env: AppEnv['Bindings']): boolean {
  return oauthConfigured(env) && Boolean(tokenSecret(env));
}

gmail.get('/oauth/callback', async (c) => {
  const url = new URL(c.req.url);
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code') ?? '';
  const denied = url.searchParams.get('error');

  const saved = state
    ? await c.env.DB.prepare(
        `SELECT state, company_id, target_label, connection_id, return_to, created_at
         FROM gmail_oauth_states WHERE state = ?`,
      )
        .bind(state)
        .first<{
          state: string;
          company_id: string;
          target_label: string;
          connection_id: string | null;
          return_to: string;
          created_at: string;
        }>()
    : null;

  const dest = settingsPath(saved?.return_to);
  if (saved) {
    await c.env.DB.prepare(`DELETE FROM gmail_oauth_states WHERE state = ?`).bind(state).run();
  }

  if (denied || !saved || saved.company_id !== DEMO_COMPANY_ID || !code) {
    return c.redirect(`${dest}?gmail=denied`);
  }

  const created = Date.parse(`${saved.created_at}Z`);
  if (Number.isFinite(created) && Date.now() - created > 15 * 60 * 1000) {
    return c.redirect(`${dest}?gmail=expired`);
  }

  const secret = tokenSecret(c.env);
  if (!oauthReady(c.env) || !secret || !c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    return c.redirect(`${dest}?gmail=setup`);
  }

  try {
    const tokens = await exchangeCode({
      code,
      clientId: c.env.GOOGLE_CLIENT_ID,
      clientSecret: c.env.GOOGLE_CLIENT_SECRET,
      redirectUri: redirectUri(c.env, c.req.url),
    });
    const email = await fetchProfileEmail(tokens.accessToken);
    const existing = await c.env.DB.prepare(
      `SELECT id, refresh_token_enc FROM gmail_connections WHERE company_id = ? AND email = ?`,
    )
      .bind(DEMO_COMPANY_ID, email)
      .first<{ id: string; refresh_token_enc: string | null }>();

    const refreshPlain =
      tokens.refreshToken ??
      (existing?.refresh_token_enc ? await decryptSecret(existing.refresh_token_enc, secret) : null);
    if (!refreshPlain) {
      return c.redirect(`${dest}?gmail=token`);
    }

    const connectionId = saved.connection_id || existing?.id || crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO gmail_connections (
         id, company_id, email, status, target_label, refresh_token_enc, access_token_enc,
         token_expires_at, connected_at, last_error
       ) VALUES (?, ?, ?, 'connected', ?, ?, ?, ?, datetime('now'), NULL)
       ON CONFLICT(company_id, email) DO UPDATE SET
         status = 'connected',
         target_label = excluded.target_label,
         refresh_token_enc = excluded.refresh_token_enc,
         access_token_enc = excluded.access_token_enc,
         token_expires_at = excluded.token_expires_at,
         connected_at = datetime('now'),
         last_error = NULL`,
    )
      .bind(
        connectionId,
        DEMO_COMPANY_ID,
        email,
        saved.target_label,
        await encryptSecret(refreshPlain, secret),
        await encryptSecret(tokens.accessToken, secret),
        tokens.expiresAt,
      )
      .run();

    return c.redirect(`${dest}?gmail=ok`);
  } catch {
    return c.redirect(`${dest}?gmail=error`);
  }
});

gmail.use('*', requireAuth);

gmail.get('/status', async (c) => {
  const connections = await c.env.DB.prepare(
    `SELECT id, email, status, target_label, connected_at, last_fetch_at, last_error
     FROM gmail_connections WHERE company_id = ? ORDER BY connected_at DESC, email`,
  )
    .bind(DEMO_COMPANY_ID)
    .all<ConnectionRow>();

  const lastJob = await c.env.DB.prepare(
    `SELECT id, status, result_json, error_message, updated_at
     FROM jobs WHERE company_id = ? AND kind = 'gmail_sync'
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(DEMO_COMPANY_ID)
    .first<{
      id: string;
      status: string;
      result_json: string | null;
      error_message: string | null;
      updated_at: string;
    }>();

  const messages = await c.env.DB.prepare(
    `SELECT m.gmail_message_id, m.kind, m.status, m.subject, m.received_on, m.document_id,
            m.skip_reason, c.email
     FROM gmail_messages m
     JOIN gmail_connections c ON c.id = m.connection_id
     WHERE m.company_id = ?
     ORDER BY m.received_on DESC, m.created_at DESC
     LIMIT 30`,
  )
    .bind(DEMO_COMPANY_ID)
    .all();

  const waiting = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM gmail_messages WHERE company_id = ? AND status = 'waiting'`,
  )
    .bind(DEMO_COMPANY_ID)
    .first<{ n: number }>();

  const rows = connections.results ?? [];
  return c.json({
    oauthConfigured: oauthReady(c.env),
    loginSeparated: true,
    waitingCount: waiting?.n ?? 0,
    connections: rows.map((row) => ({
      id: row.id,
      email: row.email,
      status: row.status,
      targetLabel: row.target_label,
      connectedAt: row.connected_at,
      lastFetchAt: row.last_fetch_at,
      lastError: row.last_error,
    })),
    lastJob: lastJob
      ? {
          id: lastJob.id,
          status: lastJob.status,
          result: lastJob.result_json ? JSON.parse(lastJob.result_json) : null,
          errorMessage: lastJob.error_message,
          updatedAt: lastJob.updated_at,
        }
      : null,
    messages: messages.results ?? [],
  });
});

gmail.post('/oauth/start', async (c) => {
  if (!oauthReady(c.env)) {
    return c.json(
      { error: 'oauth_not_configured', message: 'Googleの設定がまだです。' },
      503,
    );
  }

  const body = await c.req
    .json<{ targetLabel?: string; connectionId?: string; returnTo?: string }>()
    .catch(() => ({ targetLabel: undefined, connectionId: undefined, returnTo: undefined }));

  const label = (body.targetLabel ?? '経理').trim() || '経理';
  const returnTo = settingsPath(body.returnTo);
  let connectionId = body.connectionId?.trim() || null;

  if (connectionId) {
    const conn = await c.env.DB.prepare(
      `SELECT id, target_label FROM gmail_connections WHERE id = ? AND company_id = ?`,
    )
      .bind(connectionId, DEMO_COMPANY_ID)
      .first<{ id: string; target_label: string }>();
    if (!conn) {
      return c.json({ error: 'not_found', message: '接続が見つかりません。' }, 404);
    }
  }

  const state = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO gmail_oauth_states (state, company_id, target_label, connection_id, return_to)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(state, DEMO_COMPANY_ID, label, connectionId, returnTo)
    .run();

  return c.json({
    ok: true,
    url: googleAuthUrl({
      clientId: c.env.GOOGLE_CLIENT_ID!,
      redirectUri: redirectUri(c.env, c.req.url),
      state,
    }),
  });
});

gmail.post('/disconnect', async (c) => {
  const body = await c.req.json<{ connectionId?: string }>().catch(() => ({ connectionId: undefined }));
  const connectionId = body.connectionId?.trim();
  if (!connectionId) {
    return c.json({ error: 'connection_required', message: 'メールを選んでください。' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE gmail_connections
     SET status = 'disconnected', refresh_token_enc = NULL, access_token_enc = NULL,
         token_expires_at = NULL, connected_at = NULL, last_error = NULL
     WHERE id = ? AND company_id = ?`,
  )
    .bind(connectionId, DEMO_COMPANY_ID)
    .run();
  return c.json({ ok: true, status: 'disconnected' });
});

gmail.post('/label', async (c) => {
  const body = await c.req
    .json<{ connectionId?: string; targetLabel?: string }>()
    .catch(() => ({ connectionId: undefined, targetLabel: undefined }));
  const connectionId = body.connectionId?.trim();
  const label = (body.targetLabel ?? '').trim();
  if (!connectionId || !label) {
    return c.json({ error: 'label_required', message: 'ラベルを入力してください。' }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE gmail_connections SET target_label = ? WHERE id = ? AND company_id = ?`,
  )
    .bind(label, connectionId, DEMO_COMPANY_ID)
    .run();
  return c.json({ ok: true, targetLabel: label });
});

gmail.post('/demo-expire', async (c) => {
  if (c.env.APP_ENV !== 'demo') {
    return c.json({ error: 'forbidden' }, 403);
  }
  const body = await c.req.json<{ connectionId?: string }>().catch(() => ({ connectionId: undefined }));
  const connectionId = body.connectionId?.trim();
  if (!connectionId) {
    return c.json({ error: 'connection_required', message: 'メールを選んでください。' }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE gmail_connections
     SET status = 'expired', last_error = '接続の期限が切れました'
     WHERE id = ? AND company_id = ? AND status = 'connected'`,
  )
    .bind(connectionId, DEMO_COMPANY_ID)
    .run();
  return c.json({ ok: true, status: 'expired' });
});

gmail.post('/sync', async (c) => {
  const body = await c.req
    .json<{ connectionId?: string }>()
    .catch(() => ({ connectionId: undefined }));
  const connectionId = body.connectionId?.trim();

  const connected = connectionId
    ? await c.env.DB.prepare(
        `SELECT id, status FROM gmail_connections WHERE company_id = ? AND id = ?`,
      )
        .bind(DEMO_COMPANY_ID, connectionId)
        .first<{ id: string; status: string }>()
    : await c.env.DB.prepare(
        `SELECT id, status FROM gmail_connections WHERE company_id = ? AND status = 'connected' LIMIT 1`,
      )
        .bind(DEMO_COMPANY_ID)
        .first<{ id: string; status: string }>();

  if (!connected) {
    return c.json(
      { error: 'consent_required', message: 'Gmailの同意なしではメールを読みません' },
      403,
    );
  }
  if (connected.status === 'expired') {
    return c.json(
      { error: 'expired', message: '接続の期限が切れています。再接続してください。' },
      409,
    );
  }
  if (connected.status !== 'connected') {
    return c.json(
      { error: 'consent_required', message: 'Gmailの同意なしではメールを読みません' },
      403,
    );
  }

  const jobId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, company_id, kind, status, payload_json)
     VALUES (?, ?, 'gmail_sync', 'queued', ?)`,
  )
    .bind(jobId, DEMO_COMPANY_ID, JSON.stringify({ connectionId: connectionId ?? null }))
    .run();

  const message: JobMessage = {
    type: 'gmail_sync',
    jobId,
    companyId: DEMO_COMPANY_ID,
    connectionId: connectionId || undefined,
  };
  await c.env.JOBS.send(message);

  return c.json({ ok: true, jobId, status: 'queued' }, 202);
});
