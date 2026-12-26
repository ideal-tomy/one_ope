import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from './company';
import {
  collectParts,
  decodeBase64Url,
  extractPlainText,
  fetchProfileEmail,
  getAccessToken,
  gmailGet,
  headerValue,
  isReceiptAttachment,
  looksLikeLoginLink,
  receivedOnFromMessage,
  type GmailMessage,
} from './gmailApi';
import { sha256Hex } from './hash';
import type { JobMessage } from './jobs';
import { tokenSecret } from './tokenCrypto';

const MAX_MESSAGES = 40;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

type ConnectionRow = {
  id: string;
  email: string;
  status: string;
  target_label: string;
  refresh_token_enc: string | null;
  access_token_enc: string | null;
  token_expires_at: string | null;
};

async function markJob(
  db: D1Database,
  jobId: string,
  status: string,
  result?: unknown,
  errorMessage?: string,
) {
  await db
    .prepare(
      `UPDATE jobs SET status = ?, result_json = ?, error_message = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(status, result ? JSON.stringify(result) : null, errorMessage ?? null, jobId)
    .run();
}

async function enqueueOcr(
  env: AppEnv['Bindings'],
  companyId: string,
  documentId: string,
): Promise<void> {
  const jobId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO jobs (id, company_id, kind, status, payload_json)
     VALUES (?, ?, 'ocr', 'queued', ?)`,
  )
    .bind(jobId, companyId, JSON.stringify({ documentId }))
    .run();
  const message: JobMessage = { type: 'ocr', jobId, companyId, documentId };
  await env.JOBS.send(message);
}

async function saveDocument(input: {
  env: AppEnv['Bindings'];
  companyId: string;
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}): Promise<string> {
  const documentId = crypto.randomUUID();
  const r2Key = `${input.companyId}/${documentId}/original`;
  const copy = new Uint8Array(input.bytes.byteLength);
  copy.set(input.bytes);
  const hash = await sha256Hex(copy.buffer);
  await input.env.BUCKET.put(r2Key, input.bytes, {
    httpMetadata: { contentType: input.mimeType },
  });
  await input.env.DB.prepare(
    `INSERT INTO documents (
       id, company_id, status, source, r2_key, content_sha256, mime_type, file_name
     ) VALUES (?, ?, 'processing', 'gmail', ?, ?, ?, ?)`,
  )
    .bind(documentId, input.companyId, r2Key, hash, input.mimeType, input.fileName)
    .run();
  await enqueueOcr(input.env, input.companyId, documentId);
  return documentId;
}

async function upsertMessage(
  db: D1Database,
  row: {
    companyId: string;
    connectionId: string;
    gmailMessageId: string;
    labels: string[];
    kind: string;
    status: string;
    subject: string | null;
    receivedOn: string;
    documentId?: string | null;
    skipReason?: string | null;
  },
) {
  await db
    .prepare(
      `INSERT INTO gmail_messages (
         id, company_id, connection_id, gmail_message_id, labels_json, kind, status,
         subject, received_on, document_id, skip_reason
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(connection_id, gmail_message_id) DO UPDATE SET
         labels_json = excluded.labels_json,
         kind = excluded.kind,
         status = excluded.status,
         subject = excluded.subject,
         received_on = excluded.received_on,
         document_id = excluded.document_id,
         skip_reason = excluded.skip_reason`,
    )
    .bind(
      crypto.randomUUID(),
      row.companyId,
      row.connectionId,
      row.gmailMessageId,
      JSON.stringify(row.labels),
      row.kind,
      row.status,
      row.subject,
      row.receivedOn,
      row.documentId ?? null,
      row.skipReason ?? null,
    )
    .run();
}

async function findLabelId(accessToken: string, targetLabel: string): Promise<string | null> {
  const data = await gmailGet<{ labels?: { id: string; name: string }[] }>(accessToken, '/labels');
  const found = (data.labels ?? []).find((label) => label.name === targetLabel);
  return found?.id ?? null;
}

async function listMessageIds(accessToken: string, labelId: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = '';
  while (ids.length < MAX_MESSAGES) {
    const params = new URLSearchParams({
      labelIds: labelId,
      maxResults: String(Math.min(20, MAX_MESSAGES - ids.length)),
    });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(
      accessToken,
      `/messages?${params.toString()}`,
    );
    for (const message of data.messages ?? []) {
      ids.push(message.id);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return ids;
}

async function downloadAttachment(
  accessToken: string,
  messageId: string,
  attachmentId: string,
): Promise<Uint8Array> {
  const data = await gmailGet<{ data?: string }>(
    accessToken,
    `/messages/${messageId}/attachments/${attachmentId}`,
  );
  if (!data.data) throw new Error('attachment_missing');
  return decodeBase64Url(data.data);
}

async function syncConnection(
  env: AppEnv['Bindings'],
  companyId: string,
  conn: ConnectionRow,
  secret: string,
): Promise<{ imported: number; waiting: number; skippedOutside: number; already: number }> {
  let imported = 0;
  let waiting = 0;
  let skippedOutside = 0;
  let already = 0;

  const accessToken = await getAccessToken({ db: env.DB, env, secret, conn });
  await fetchProfileEmail(accessToken);

  const labelId = await findLabelId(accessToken, conn.target_label);
  if (!labelId) {
    throw new Error(`ラベル「${conn.target_label}」がありません`);
  }

  const messageIds = await listMessageIds(accessToken, labelId);

  for (const messageId of messageIds) {
    const existing = await env.DB.prepare(
      `SELECT status FROM gmail_messages
       WHERE connection_id = ? AND gmail_message_id = ?`,
    )
      .bind(conn.id, messageId)
      .first<{ status: string }>();
    if (existing?.status === 'imported') {
      already += 1;
      continue;
    }

    const message = await gmailGet<GmailMessage>(
      accessToken,
      `/messages/${messageId}?format=full`,
    );
    const labels = message.labelIds ?? [];
    const subject = headerValue(message.payload, 'Subject');
    const receivedOn = receivedOnFromMessage(message);
    const parts = collectParts(message.payload);
    const attachments = parts.filter(isReceiptAttachment);

    if (attachments.length > 0) {
      let firstDocumentId: string | null = null;
      for (const part of attachments) {
        const attachmentId = part.body?.attachmentId;
        if (!attachmentId) continue;
        const existingAtt = await env.DB.prepare(
          `SELECT document_id FROM gmail_attachments
           WHERE connection_id = ? AND gmail_message_id = ? AND gmail_attachment_id = ?`,
        )
          .bind(conn.id, messageId, attachmentId)
          .first<{ document_id: string | null }>();
        if (existingAtt?.document_id) {
          firstDocumentId = firstDocumentId ?? existingAtt.document_id;
          continue;
        }
        const bytes = await downloadAttachment(accessToken, messageId, attachmentId);
        if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
          continue;
        }
        const mime =
          part.mimeType ||
          ((part.filename ?? '').toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'application/octet-stream');
        const documentId = await saveDocument({
          env,
          companyId,
          bytes,
          mimeType: mime,
          fileName: part.filename || `mail-${messageId}`,
        });
        await env.DB.prepare(
          `INSERT INTO gmail_attachments (
             id, company_id, connection_id, gmail_message_id, gmail_attachment_id, document_id
           ) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(connection_id, gmail_message_id, gmail_attachment_id) DO NOTHING`,
        )
          .bind(crypto.randomUUID(), companyId, conn.id, messageId, attachmentId, documentId)
          .run();
        firstDocumentId = firstDocumentId ?? documentId;
        imported += 1;
      }
      await upsertMessage(env.DB, {
        companyId,
        connectionId: conn.id,
        gmailMessageId: messageId,
        labels,
        kind: 'attachment',
        status: firstDocumentId ? 'imported' : 'skipped',
        subject,
        receivedOn,
        documentId: firstDocumentId,
        skipReason: firstDocumentId ? null : 'attachment_skipped',
      });
      continue;
    }

    const bodyText = extractPlainText(message.payload);
    if (looksLikeLoginLink(bodyText) || looksLikeLoginLink(subject ?? '')) {
      waiting += 1;
      await upsertMessage(env.DB, {
        companyId,
        connectionId: conn.id,
        gmailMessageId: messageId,
        labels,
        kind: 'link',
        status: 'waiting',
        subject,
        receivedOn,
        skipReason: 'login_required',
      });
      continue;
    }

    if (bodyText.trim()) {
      const bytes = new TextEncoder().encode(
        [subject ?? '', receivedOn, bodyText].filter(Boolean).join('\n'),
      );
      const documentId = await saveDocument({
        env,
        companyId,
        bytes,
        mimeType: 'text/plain; charset=utf-8',
        fileName: `${messageId}.txt`,
      });
      await upsertMessage(env.DB, {
        companyId,
        connectionId: conn.id,
        gmailMessageId: messageId,
        labels,
        kind: 'body',
        status: 'imported',
        subject,
        receivedOn,
        documentId,
      });
      imported += 1;
      continue;
    }

    skippedOutside += 1;
    await upsertMessage(env.DB, {
      companyId,
      connectionId: conn.id,
      gmailMessageId: messageId,
      labels,
      kind: 'body',
      status: 'skipped',
      subject,
      receivedOn,
      skipReason: 'empty',
    });
  }

  await env.DB.prepare(
    `UPDATE gmail_connections
     SET last_fetch_at = datetime('now'), last_error = NULL, status = 'connected'
     WHERE id = ?`,
  )
    .bind(conn.id)
    .run();

  return { imported, waiting, skippedOutside, already };
}

export async function processGmailSync(
  env: AppEnv['Bindings'],
  jobId: string,
  companyId: string,
  connectionId?: string,
): Promise<void> {
  await markJob(env.DB, jobId, 'running');

  const secret = tokenSecret(env);
  if (!secret || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    await markJob(env.DB, jobId, 'failed', undefined, 'Googleの設定がまだです。');
    return;
  }

  const query = connectionId
    ? env.DB.prepare(
        `SELECT id, email, status, target_label, refresh_token_enc, access_token_enc, token_expires_at
         FROM gmail_connections WHERE company_id = ? AND id = ?`,
      ).bind(companyId, connectionId)
    : env.DB.prepare(
        `SELECT id, email, status, target_label, refresh_token_enc, access_token_enc, token_expires_at
         FROM gmail_connections WHERE company_id = ? AND status = 'connected'`,
      ).bind(companyId);

  const rows = await query.all<ConnectionRow>();
  const connections = rows.results ?? [];
  if (connections.length === 0) {
    await markJob(env.DB, jobId, 'failed', undefined, 'Gmailの同意がありません。');
    return;
  }

  let imported = 0;
  let waiting = 0;
  let skippedOutside = 0;
  let already = 0;
  const errors: string[] = [];

  for (const conn of connections) {
    if (conn.status !== 'connected') {
      errors.push(
        conn.status === 'expired'
          ? `${conn.email} は再接続が必要です。`
          : `${conn.email} は未接続です。`,
      );
      continue;
    }
    try {
      const result = await syncConnection(env, companyId, conn, secret);
      imported += result.imported;
      waiting += result.waiting;
      skippedOutside += result.skippedOutside;
      already += result.already;
    } catch (err) {
      const code = err instanceof Error ? err.message : 'sync_failed';
      const expired = code === 'token_refresh_failed' || code === 'gmail_unauthorized';
      const message = expired
        ? '接続の期限が切れています。再接続してください。'
        : code.startsWith('ラベル')
          ? code
          : 'メールを取り込めませんでした。';
      await env.DB.prepare(
        `UPDATE gmail_connections SET status = ?, last_error = ? WHERE id = ?`,
      )
        .bind(expired ? 'expired' : conn.status, message, conn.id)
        .run();
      errors.push(`${conn.email}: ${message}`);
    }
  }

  const waitingCount = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM gmail_messages WHERE company_id = ? AND status = 'waiting'`,
  )
    .bind(companyId)
    .first<{ n: number }>();

  if (errors.length > 0 && imported === 0 && already === 0 && waiting === 0) {
    await markJob(env.DB, jobId, 'failed', undefined, errors[0]);
    return;
  }

  await markJob(env.DB, jobId, 'done', {
    imported,
    waiting: waitingCount?.n ?? waiting,
    skippedOutside,
    already,
    errors,
  });
}

export async function enqueueScheduledGmail(env: AppEnv['Bindings']): Promise<void> {
  const rows = await env.DB.prepare(
    `SELECT DISTINCT company_id FROM gmail_connections WHERE status = 'connected'`,
  ).all<{ company_id: string }>();

  for (const row of rows.results ?? []) {
    if (row.company_id !== DEMO_COMPANY_ID) continue;
    const jobId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO jobs (id, company_id, kind, status, payload_json)
       VALUES (?, ?, 'gmail_sync', 'queued', ?)`,
    )
      .bind(jobId, row.company_id, JSON.stringify({ scheduled: true }))
      .run();
    const message: JobMessage = {
      type: 'gmail_sync',
      jobId,
      companyId: row.company_id,
    };
    await env.JOBS.send(message);
  }
}
