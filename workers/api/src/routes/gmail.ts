import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import type { JobMessage } from '../lib/jobs';
import { requireAuth } from '../middleware/auth';

export const gmail = new Hono<AppEnv>();

gmail.use('*', requireAuth);

type ConnectionRow = {
  status: string;
  target_label: string;
  connected_at: string | null;
  expires_at: string | null;
  last_fetch_at: string | null;
  last_error: string | null;
};

async function loadConnection(db: D1Database) {
  return db
    .prepare(
      `SELECT status, target_label, connected_at, expires_at, last_fetch_at, last_error
       FROM gmail_connections WHERE company_id = ?`,
    )
    .bind(DEMO_COMPANY_ID)
    .first<ConnectionRow>();
}

async function waitingCount(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM gmail_messages WHERE company_id = ? AND status = 'waiting'`,
    )
    .bind(DEMO_COMPANY_ID)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

gmail.get('/status', async (c) => {
  const conn = await loadConnection(c.env.DB);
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
    `SELECT gmail_message_id, kind, status, subject, received_on, document_id, skip_reason
     FROM gmail_messages WHERE company_id = ? ORDER BY received_on DESC`,
  )
    .bind(DEMO_COMPANY_ID)
    .all();

  return c.json({
    connection: {
      status: conn?.status ?? 'disconnected',
      targetLabel: conn?.target_label ?? '経理',
      connectedAt: conn?.connected_at ?? null,
      expiresAt: conn?.expires_at ?? null,
      lastFetchAt: conn?.last_fetch_at ?? null,
      lastError: conn?.last_error ?? null,
      waitingCount: await waitingCount(c.env.DB),
      loginSeparated: true,
      mock: true,
    },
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

gmail.post('/connect', async (c) => {
  const body = await c.req.json<{ consent?: boolean; targetLabel?: string }>().catch(() => ({
    consent: false,
    targetLabel: undefined,
  }));

  if (!body.consent) {
    return c.json(
      { error: 'consent_required', message: 'Gmailの同意なしでは接続しません' },
      400,
    );
  }

  const label = (body.targetLabel ?? '経理').trim() || '経理';
  await c.env.DB.prepare(
    `INSERT INTO gmail_connections (company_id, status, target_label, connected_at, expires_at, last_error)
     VALUES (?, 'connected', ?, datetime('now'), datetime('now', '+30 days'), NULL)
     ON CONFLICT(company_id) DO UPDATE SET
       status = 'connected',
       target_label = excluded.target_label,
       connected_at = datetime('now'),
       expires_at = datetime('now', '+30 days'),
       last_error = NULL`,
  )
    .bind(DEMO_COMPANY_ID, label)
    .run();

  return c.json({ ok: true, status: 'connected', targetLabel: label, mock: true });
});

gmail.post('/disconnect', async (c) => {
  await c.env.DB.prepare(
    `UPDATE gmail_connections
     SET status = 'disconnected', connected_at = NULL, expires_at = NULL, last_error = NULL
     WHERE company_id = ?`,
  )
    .bind(DEMO_COMPANY_ID)
    .run();
  return c.json({ ok: true, status: 'disconnected' });
});

gmail.post('/reconnect', async (c) => {
  const conn = await loadConnection(c.env.DB);
  if (!conn || conn.status === 'disconnected') {
    return c.json(
      { error: 'not_connected', message: '先にGmailへ接続してください' },
      409,
    );
  }

  await c.env.DB.prepare(
    `UPDATE gmail_connections
     SET status = 'connected', connected_at = datetime('now'),
         expires_at = datetime('now', '+30 days'), last_error = NULL
     WHERE company_id = ?`,
  )
    .bind(DEMO_COMPANY_ID)
    .run();

  return c.json({ ok: true, status: 'connected' });
});

gmail.post('/demo-expire', async (c) => {
  if (c.env.APP_ENV !== 'demo') {
    return c.json({ error: 'forbidden' }, 403);
  }
  await c.env.DB.prepare(
    `UPDATE gmail_connections
     SET status = 'expired', expires_at = datetime('now'), last_error = '接続の期限が切れました'
     WHERE company_id = ? AND status = 'connected'`,
  )
    .bind(DEMO_COMPANY_ID)
    .run();
  return c.json({ ok: true, status: 'expired' });
});

gmail.post('/sync', async (c) => {
  const conn = await loadConnection(c.env.DB);
  if (!conn || conn.status === 'disconnected') {
    return c.json(
      { error: 'consent_required', message: 'Gmailの同意なしではメールを読みません' },
      403,
    );
  }
  if (conn.status === 'expired') {
    return c.json(
      { error: 'expired', message: '接続の期限が切れています。再接続してください。' },
      409,
    );
  }

  const jobId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, company_id, kind, status, payload_json)
     VALUES (?, ?, 'gmail_sync', 'queued', ?)`,
  )
    .bind(jobId, DEMO_COMPANY_ID, JSON.stringify({ targetLabel: conn.target_label }))
    .run();

  const message: JobMessage = {
    type: 'gmail_sync',
    jobId,
    companyId: DEMO_COMPANY_ID,
  };
  await c.env.JOBS.send(message);

  return c.json({ ok: true, jobId, status: 'queued' }, 202);
});
