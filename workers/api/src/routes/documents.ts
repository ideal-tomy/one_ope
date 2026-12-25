import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import { sha256Hex } from '../lib/hash';
import { loadOwnedDocument, readOriginalBytes } from '../lib/originals';
import { requireAuth } from '../middleware/auth';

export const documents = new Hono<AppEnv>();

documents.use('*', requireAuth);

const DEMO_OCR = {
  vendorName: 'デジタル商事',
  transactionDate: '2026-12-12',
  amountYen: 4400,
  taxYen: 400,
  registrationNumber: 'T1234567890123',
  itemSummary: 'ワイヤレスマウス',
  accountHint: 'acc-supplies',
};

async function runMockExtraction(
  db: D1Database,
  documentId: string,
): Promise<{ extractionRunId: string }> {
  const extractionRunId = crypto.randomUUID();
  const fields: { key: string; value: string }[] = [
    { key: 'vendorName', value: DEMO_OCR.vendorName },
    { key: 'transactionDate', value: DEMO_OCR.transactionDate },
    { key: 'amountYen', value: String(DEMO_OCR.amountYen) },
    { key: 'taxYen', value: String(DEMO_OCR.taxYen) },
    { key: 'registrationNumber', value: DEMO_OCR.registrationNumber },
    { key: 'itemSummary', value: DEMO_OCR.itemSummary },
    { key: 'accountId', value: DEMO_OCR.accountHint },
  ];

  const statements = [
    db.prepare(
      `INSERT INTO extraction_runs (id, document_id, status, provider, result_json)
       VALUES (?, ?, 'completed', 'mock', ?)`,
    ).bind(extractionRunId, documentId, JSON.stringify(DEMO_OCR)),
    ...fields.map((f) =>
      db.prepare(
        `INSERT INTO proposals (id, document_id, extraction_run_id, field_key, proposed_value)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), documentId, extractionRunId, f.key, f.value),
    ),
    db.prepare(
      `UPDATE documents SET status = 'needs_review',
        vendor_name = ?, transaction_date = ?, amount_yen = ?, tax_yen = ?,
        registration_number = ?, item_summary = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).bind(
      DEMO_OCR.vendorName,
      DEMO_OCR.transactionDate,
      DEMO_OCR.amountYen,
      DEMO_OCR.taxYen,
      DEMO_OCR.registrationNumber,
      DEMO_OCR.itemSummary,
      documentId,
    ),
  ];

  await db.batch(statements);
  return { extractionRunId };
}

documents.post('/', async (c) => {
  const form = await c.req.formData();
  const fileEntry = form.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return c.json({ ok: false, error: 'file が必要です' }, 400);
  }
  const file = fileEntry as Blob & { name?: string; type?: string };

  const documentId = crypto.randomUUID();
  const bytes = await file.arrayBuffer();
  const hash = await sha256Hex(bytes);
  const r2Key = `co-minato/${documentId}/original`;

  await c.env.BUCKET.put(r2Key, bytes, {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });

  await c.env.DB.prepare(
    `INSERT INTO documents (id, company_id, status, source, r2_key, content_sha256, mime_type, file_name)
     VALUES (?, 'co-minato', 'processing', 'upload', ?, ?, ?, ?)`,
  )
    .bind(documentId, r2Key, hash, file.type || null, file.name || 'receipt')
    .run();

  const { extractionRunId } = await runMockExtraction(c.env.DB, documentId);

  return c.json({
    ok: true,
    documentId,
    extractionRunId,
    status: 'needs_review',
    proposals: DEMO_OCR,
  });
});

documents.patch('/:documentId/corrections', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json<Record<string, string>>();

  const owned = await loadOwnedDocument(c.env.DB, documentId, DEMO_COMPANY_ID);
  if (owned === 'not_found') {
    return c.json({ error: 'not_found' }, 404);
  }
  if (owned === 'forbidden') {
    return c.json({ error: 'forbidden', message: '権限外の原本です' }, 403);
  }

  const amountYen = body.amountYen ? Number(body.amountYen) : null;
  const statements = [
    ...Object.entries(body).map(([fieldKey, value]) =>
      c.env.DB.prepare(
        `UPDATE proposals SET corrected_value = ? WHERE document_id = ? AND field_key = ?`,
      ).bind(value, documentId, fieldKey),
    ),
    c.env.DB.prepare(
      `UPDATE documents SET
         vendor_name = COALESCE(?, vendor_name),
         transaction_date = COALESCE(?, transaction_date),
         amount_yen = COALESCE(?, amount_yen),
         item_summary = COALESCE(?, item_summary),
         updated_at = datetime('now')
       WHERE id = ?`,
    ).bind(
      body.vendorName ?? null,
      body.transactionDate ?? null,
      amountYen !== null && Number.isFinite(amountYen) ? Math.round(amountYen) : null,
      body.itemSummary ?? null,
      documentId,
    ),
  ];

  await c.env.DB.batch(statements);
  return c.json({ ok: true });
});

documents.get('/:documentId/file', async (c) => {
  const documentId = c.req.param('documentId');
  const owned = await loadOwnedDocument(c.env.DB, documentId, DEMO_COMPANY_ID);
  if (owned === 'not_found') {
    return c.json({ error: 'not_found' }, 404);
  }
  if (owned === 'forbidden') {
    return c.json({ error: 'forbidden', message: '権限外の原本です' }, 403);
  }

  const file = await readOriginalBytes(c.env.BUCKET, owned);
  return new Response(file.bytes, {
    headers: {
      'Content-Type': file.mimeType,
      'Content-Disposition': `inline; filename="${file.fileName.replaceAll('"', '')}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});

documents.get('/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const owned = await loadOwnedDocument(c.env.DB, documentId, DEMO_COMPANY_ID);
  if (owned === 'not_found') {
    return c.json({ error: 'not_found' }, 404);
  }
  if (owned === 'forbidden') {
    return c.json({ error: 'forbidden', message: '権限外の原本です' }, 403);
  }

  const doc = await c.env.DB.prepare('SELECT * FROM documents WHERE id = ?')
    .bind(documentId)
    .first();
  if (!doc) {
    return c.json({ error: 'not_found' }, 404);
  }

  const proposals = await c.env.DB.prepare(
    `SELECT field_key, proposed_value, corrected_value FROM proposals WHERE document_id = ?`,
  )
    .bind(documentId)
    .all();

  return c.json({ document: doc, proposals: proposals.results ?? [] });
});

/** 本人が登録したときだけ仕訳を作る（工程02の中核） */
documents.post('/:documentId/register', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json<{
    idempotencyKey: string;
    periodId?: string;
    corrections?: Record<string, string>;
    paymentAccountId?: string;
  }>();

  const owned = await loadOwnedDocument(c.env.DB, documentId, DEMO_COMPANY_ID);
  if (owned === 'not_found') {
    return c.json({ error: 'not_found' }, 404);
  }
  if (owned === 'forbidden') {
    return c.json({ error: 'forbidden', message: '権限外の原本です' }, 403);
  }

  const doc = await c.env.DB.prepare(
    `SELECT id, status, amount_yen FROM documents WHERE id = ?`,
  )
    .bind(documentId)
    .first<{ id: string; status: string; amount_yen: number | null }>();

  if (!doc) {
    return c.json({ error: 'not_found' }, 404);
  }
  if (doc.status === 'registered') {
    return c.json({ ok: true, duplicate: true });
  }

  const periodId = body.periodId ?? 'per-2026-12';
  const amount = doc.amount_yen ?? DEMO_OCR.amountYen;
  const expenseAccount = body.corrections?.accountId ?? DEMO_OCR.accountHint;
  const liabilityAccount = body.paymentAccountId ?? 'acc-ap';

  const registerKey = `${body.idempotencyKey}:register`;
  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'document_register') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(registerKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const entryId = crypto.randomUUID();
  const entryDate = body.corrections?.transactionDate ?? DEMO_OCR.transactionDate;
  const actorId = c.var.userId ?? 'demo-local';

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
       VALUES (?, ?, ?, 'posted', ?)`,
    ).bind(entryId, periodId, entryDate, `領収書 ${documentId.slice(0, 8)}`),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 1, ?, ?, 0, ?)`,
    ).bind(crypto.randomUUID(), entryId, expenseAccount, amount, DEMO_OCR.itemSummary),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 2, ?, 0, ?, ?)`,
    ).bind(crypto.randomUUID(), entryId, liabilityAccount, amount, '未払金'),
    c.env.DB.prepare(
      `INSERT INTO document_links (id, document_id, entity_type, entity_id) VALUES (?, ?, 'journal_entry', ?)`,
    ).bind(crypto.randomUUID(), documentId, entryId),
    c.env.DB.prepare(
      `UPDATE documents SET status = 'registered', updated_at = datetime('now') WHERE id = ?`,
    ).bind(documentId),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'document_registered', 'document', ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      documentId,
      JSON.stringify({ journalEntryId: entryId, amountYen: amount }),
    ),
  ];

  const batchResult = await c.env.DB.batch(statements);
  if (batchResult.some((r) => !r.success)) {
    return c.json({ ok: false, error: '登録に失敗しました' }, 500);
  }

  return c.json({ ok: true, entryId, amountYen: amount });
});