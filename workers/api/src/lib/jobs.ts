import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID, ownsR2Key } from './company';
import { processGmailSync } from './gmailSync';
import { processOcrJob } from './ocr';
import { buildStoreZip } from './zip';

export type JobMessage =
  | { type: 'gmail_sync'; jobId: string; companyId: string; connectionId?: string }
  | { type: 'zip_export'; jobId: string; companyId: string; exportId: string }
  | { type: 'ocr'; jobId: string; companyId: string; documentId: string };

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

export { processGmailSync };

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
    await processGmailSync(env, message.jobId, message.companyId, message.connectionId);
    return;
  }
  if (message.type === 'ocr') {
    await processOcrJob(env, message.jobId, message.documentId);
    return;
  }
  await processZipExport(env, message.jobId, message.companyId, message.exportId);
}
