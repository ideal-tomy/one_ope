import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID, ownsR2Key } from './company';
import { MOCK_MAILBOX } from './gmailMailbox';
import { sha256Hex } from './hash';
import { processOcrJob } from './ocr';
import { buildStoreZip } from './zip';

export type JobMessage =
  | { type: 'gmail_sync'; jobId: string; companyId: string }
  | { type: 'zip_export'; jobId: string; companyId: string; exportId: string }
  | { type: 'ocr'; jobId: string; companyId: string; documentId: string };

type GmailConnection = {
  status: string;
  target_label: string;
};

function receiptText(input: {
  vendorName: string;
  receivedOn: string;
  itemSummary: string;
  amountYen: number;
  extra?: string;
}): string {
  return [
    input.vendorName,
    input.receivedOn,
    input.itemSummary,
    `合計 ${input.amountYen}円`,
    input.extra ?? '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function putOriginal(
  bucket: R2Bucket,
  key: string,
  text: string,
  contentType: string,
): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  await bucket.put(key, bytes, { httpMetadata: { contentType } });
  return sha256Hex(bytes.buffer);
}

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

export async function processGmailSync(
  env: AppEnv['Bindings'],
  jobId: string,
  companyId: string,
): Promise<void> {
  await markJob(env.DB, jobId, 'running');

  const conn = await env.DB.prepare(
    `SELECT status, target_label FROM gmail_connections WHERE company_id = ?`,
  )
    .bind(companyId)
    .first<GmailConnection>();

  if (!conn || conn.status !== 'connected') {
    await markJob(
      env.DB,
      jobId,
      'failed',
      undefined,
      conn?.status === 'expired'
        ? '接続の期限が切れています。再接続してください。'
        : 'Gmailの同意がありません。',
    );
    return;
  }

  let imported = 0;
  let waiting = 0;
  let skippedOutside = 0;
  let already = 0;

  for (const mail of MOCK_MAILBOX) {
    const inLabel = mail.labels.includes(conn.target_label);
    if (!inLabel) {
      skippedOutside += 1;
      await env.DB.prepare(
        `INSERT INTO gmail_messages (
           id, company_id, gmail_message_id, labels_json, kind, status, subject, received_on, skip_reason
         ) VALUES (?, ?, ?, ?, ?, 'skipped', ?, ?, 'label_mismatch')
         ON CONFLICT(company_id, gmail_message_id) DO UPDATE SET
           status = 'skipped', skip_reason = 'label_mismatch', document_id = NULL`,
      )
        .bind(
          crypto.randomUUID(),
          companyId,
          mail.id,
          JSON.stringify(mail.labels),
          mail.kind,
          mail.subject,
          mail.receivedOn,
        )
        .run();
      continue;
    }

    const existing = await env.DB.prepare(
      `SELECT id, status, document_id FROM gmail_messages
       WHERE company_id = ? AND gmail_message_id = ?`,
    )
      .bind(companyId, mail.id)
      .first<{ id: string; status: string; document_id: string | null }>();

    if (existing && existing.status === 'imported') {
      already += 1;
      continue;
    }

    if (mail.kind === 'link' && mail.requiresLogin) {
      waiting += 1;
      await env.DB.prepare(
        `INSERT INTO gmail_messages (
           id, company_id, gmail_message_id, labels_json, kind, status, subject, received_on, skip_reason
         ) VALUES (?, ?, ?, ?, 'link', 'waiting', ?, ?, 'login_required')
         ON CONFLICT(company_id, gmail_message_id) DO UPDATE SET
           status = 'waiting', skip_reason = 'login_required'`,
      )
        .bind(
          crypto.randomUUID(),
          companyId,
          mail.id,
          JSON.stringify(mail.labels),
          mail.subject,
          mail.receivedOn,
        )
        .run();
      continue;
    }

    if (mail.kind === 'attachment' && mail.attachmentId) {
      const existingAtt = await env.DB.prepare(
        `SELECT document_id FROM gmail_attachments
         WHERE company_id = ? AND gmail_message_id = ? AND gmail_attachment_id = ?`,
      )
        .bind(companyId, mail.id, mail.attachmentId)
        .first<{ document_id: string | null }>();

      if (existingAtt?.document_id) {
        already += 1;
        continue;
      }

      const documentId = crypto.randomUUID();
      const r2Key = `${companyId}/${documentId}/original`;
      const text = receiptText({
        vendorName: mail.vendorName ?? '取引先',
        receivedOn: mail.receivedOn,
        itemSummary: mail.itemSummary ?? mail.subject,
        amountYen: mail.amountYen ?? 0,
        extra: 'メール添付から取り込み',
      });
      const hash = await putOriginal(
        env.BUCKET,
        r2Key,
        text,
        'text/plain; charset=utf-8',
      );

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO documents (
             id, company_id, status, source, r2_key, content_sha256, mime_type, file_name,
             vendor_name, transaction_date, amount_yen, registration_number, item_summary
           ) VALUES (?, ?, 'needs_review', 'gmail', ?, ?, 'text/plain; charset=utf-8', ?, ?, ?, ?, ?, ?)`,
        ).bind(
          documentId,
          companyId,
          r2Key,
          hash,
          mail.attachmentName ?? 'attachment.txt',
          mail.vendorName ?? null,
          mail.receivedOn,
          mail.amountYen ?? null,
          mail.registrationNumber ?? null,
          mail.itemSummary ?? null,
        ),
        env.DB.prepare(
          `INSERT INTO gmail_attachments (
             id, company_id, gmail_message_id, gmail_attachment_id, document_id
           ) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(company_id, gmail_message_id, gmail_attachment_id) DO NOTHING`,
        ).bind(crypto.randomUUID(), companyId, mail.id, mail.attachmentId, documentId),
        env.DB.prepare(
          `INSERT INTO gmail_messages (
             id, company_id, gmail_message_id, labels_json, kind, status, subject, received_on, document_id
           ) VALUES (?, ?, ?, ?, 'attachment', 'imported', ?, ?, ?)
           ON CONFLICT(company_id, gmail_message_id) DO UPDATE SET
             status = 'imported', document_id = excluded.document_id, skip_reason = NULL`,
        ).bind(
          crypto.randomUUID(),
          companyId,
          mail.id,
          JSON.stringify(mail.labels),
          mail.subject,
          mail.receivedOn,
          documentId,
        ),
      ]);
      imported += 1;
      continue;
    }

    if (mail.kind === 'body') {
      const documentId = crypto.randomUUID();
      const r2Key = `${companyId}/${documentId}/original`;
      const text = mail.bodyText ?? receiptText({
        vendorName: mail.vendorName ?? '取引先',
        receivedOn: mail.receivedOn,
        itemSummary: mail.itemSummary ?? mail.subject,
        amountYen: mail.amountYen ?? 0,
      });
      const hash = await putOriginal(
        env.BUCKET,
        r2Key,
        text,
        'text/plain; charset=utf-8',
      );

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO documents (
             id, company_id, status, source, r2_key, content_sha256, mime_type, file_name,
             vendor_name, transaction_date, amount_yen, registration_number, item_summary
           ) VALUES (?, ?, 'needs_review', 'gmail', ?, ?, 'text/plain; charset=utf-8', ?, ?, ?, ?, ?, ?)`,
        ).bind(
          documentId,
          companyId,
          r2Key,
          hash,
          `${mail.id}.txt`,
          mail.vendorName ?? null,
          mail.receivedOn,
          mail.amountYen ?? null,
          mail.registrationNumber ?? null,
          mail.itemSummary ?? null,
        ),
        env.DB.prepare(
          `INSERT INTO gmail_messages (
             id, company_id, gmail_message_id, labels_json, kind, status, subject, received_on, document_id
           ) VALUES (?, ?, ?, ?, 'body', 'imported', ?, ?, ?)
           ON CONFLICT(company_id, gmail_message_id) DO UPDATE SET
             status = 'imported', document_id = excluded.document_id, skip_reason = NULL`,
        ).bind(
          crypto.randomUUID(),
          companyId,
          mail.id,
          JSON.stringify(mail.labels),
          mail.subject,
          mail.receivedOn,
          documentId,
        ),
      ]);
      imported += 1;
    }
  }

  await env.DB.prepare(
    `UPDATE gmail_connections SET last_fetch_at = datetime('now'), last_error = NULL
     WHERE company_id = ?`,
  )
    .bind(companyId)
    .run();

  const waitingCount = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM gmail_messages WHERE company_id = ? AND status = 'waiting'`,
  )
    .bind(companyId)
    .first<{ n: number }>();

  await markJob(env.DB, jobId, 'done', {
    imported,
    waiting: waitingCount?.n ?? waiting,
    skippedOutside,
    already,
  });
}

export async function processZipExport(
  env: AppEnv['Bindings'],
  jobId: string,
  companyId: string,
  exportId: string,
): Promise<void> {
  await markJob(env.DB, jobId, 'running');
  await env.DB.prepare(`UPDATE export_runs SET status = 'running' WHERE id = ?`)
    .bind(exportId)
    .run();

  const run = await env.DB.prepare(
    `SELECT document_ids_json, company_id FROM export_runs WHERE id = ?`,
  )
    .bind(exportId)
    .first<{ document_ids_json: string; company_id: string }>();

  if (!run || run.company_id !== companyId) {
    await markJob(env.DB, jobId, 'failed', undefined, '出力対象がありません');
    return;
  }

  const ids = JSON.parse(run.document_ids_json) as string[];
  const files: { name: string; data: Uint8Array }[] = [];

  for (const documentId of ids) {
    const doc = await env.DB.prepare(
      `SELECT id, company_id, r2_key, file_name, vendor_name, transaction_date, amount_yen, item_summary
       FROM documents WHERE id = ?`,
    )
      .bind(documentId)
      .first<{
        id: string;
        company_id: string;
        r2_key: string | null;
        file_name: string | null;
        vendor_name: string | null;
        transaction_date: string | null;
        amount_yen: number | null;
        item_summary: string | null;
      }>();

    if (!doc || doc.company_id !== companyId || !ownsR2Key(companyId, doc.r2_key)) {
      continue;
    }

    let bytes: Uint8Array | null = null;
    if (doc.r2_key) {
      const obj = await env.BUCKET.get(doc.r2_key);
      if (obj) {
        bytes = new Uint8Array(await obj.arrayBuffer());
      }
    }
    if (!bytes) {
      const text = receiptText({
        vendorName: doc.vendor_name ?? '取引先',
        receivedOn: doc.transaction_date ?? '',
        itemSummary: doc.item_summary ?? '',
        amountYen: doc.amount_yen ?? 0,
      });
      bytes = new TextEncoder().encode(text);
    }
    const safeName = (doc.file_name ?? `${doc.id}.txt`).replaceAll('/', '_');
    files.push({ name: `${doc.id.slice(0, 8)}_${safeName}`, data: bytes });
  }

  const zip = buildStoreZip(files);
  const r2Key = `${companyId}/exports/${exportId}.zip`;
  await env.BUCKET.put(r2Key, zip, {
    httpMetadata: { contentType: 'application/zip' },
  });

  await env.DB.prepare(
    `UPDATE export_runs SET status = 'done', r2_key = ?, finished_at = datetime('now') WHERE id = ?`,
  )
    .bind(r2Key, exportId)
    .run();

  await markJob(env.DB, jobId, 'done', { exportId, fileCount: files.length, r2Key });
}

export async function handleJobMessage(
  env: AppEnv['Bindings'],
  message: JobMessage,
): Promise<void> {
  if (message.companyId !== DEMO_COMPANY_ID) {
    await markJob(env.DB, message.jobId, 'failed', undefined, '権限がありません');
    return;
  }
  if (message.type === 'gmail_sync') {
    await processGmailSync(env, message.jobId, message.companyId);
    return;
  }
  if (message.type === 'ocr') {
    await processOcrJob(env, message.jobId, message.documentId);
    return;
  }
  await processZipExport(env, message.jobId, message.companyId, message.exportId);
}
