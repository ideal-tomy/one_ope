import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEFAULT_PERIOD_ID, DEMO_COMPANY_ID } from '../lib/company';
import { sha256Hex } from '../lib/hash';
import type { JobMessage } from '../lib/jobs';
import { proposalsFromDocument } from '../lib/ocr';
import { assertPeriodAllowsDate } from '../lib/opening';
import { loadOwnedDocument, readOriginalBytes } from '../lib/originals';
import { requireAuth } from '../middleware/auth';

async function requireExpenseAccount(db: D1Database, accountId: string) {
  const row = await db
    .prepare(`SELECT id, statement_section FROM accounts WHERE id = ? AND company_id = 'co-minato'`)
    .bind(accountId)
    .first<{ id: string; statement_section: string }>();
  if (!row || row.statement_section !== 'expense') {
    throw new Error('費用科目を選んでください');
  }
}

async function findSameOriginal(db: D1Database, hash: string, exceptId?: string) {
  return db
    .prepare(
      `SELECT id, status FROM documents
       WHERE company_id = ? AND content_sha256 = ? AND id != ? AND status != 'excluded'
       ORDER BY CASE status WHEN 'registered' THEN 0 ELSE 1 END, created_at
       LIMIT 1`,
    )
    .bind(DEMO_COMPANY_ID, hash, exceptId ?? '')
    .first<{ id: string; status: string }>();
}

export const documents = new Hono<AppEnv>();

documents.use('*', requireAuth);

documents.post('/', async (c) => {
  const form = await c.req.formData();
  const fileEntry = form.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return c.json({ ok: false, error: 'file が必要です' }, 400);
  }
  const file = fileEntry as Blob & { name?: string; type?: string };

  const bytes = await file.arrayBuffer();
  const hash = await sha256Hex(bytes);
  const same = await findSameOriginal(c.env.DB, hash);
  if (same) {
    return c.json({
      ok: true,
      duplicate: true,
      documentId: same.id,
      status: same.status,
      proposals: proposalsFromDocument({}),
    });
  }

  const documentId = crypto.randomUUID();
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

  const jobId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, company_id, kind, status, payload_json)
     VALUES (?, ?, 'ocr', 'queued', ?)`,
  )
    .bind(jobId, DEMO_COMPANY_ID, JSON.stringify({ documentId }))
    .run();

  const message: JobMessage = {
    type: 'ocr',
    jobId,
    companyId: DEMO_COMPANY_ID,
    documentId,
  };
  await c.env.JOBS.send(message);

  return c.json({
    ok: true,
    documentId,
    jobId,
    status: 'processing',
    proposals: proposalsFromDocument({}),
  });
});

documents.post('/manual', async (c) => {
  const body = await c.req.json<{
    transactionDate?: string;
    vendorName?: string;
    amountYen?: number;
    accountId?: string;
    itemSummary?: string;
    paymentAccountId?: string;
    idempotencyKey?: string;
  }>();

  const amount = Math.round(Number(body.amountYen));
  const entryDate = body.transactionDate?.trim() || '';
  if (!entryDate) {
    return c.json({ ok: false, error: 'date_required', message: '日付を入力してください' }, 400);
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return c.json({ ok: false, error: 'amount_required', message: '金額を入力してください' }, 400);
  }

  const vendorName = body.vendorName?.trim() || '取引先未入力';
  const itemSummary = body.itemSummary?.trim() || '経費';
  const expenseAccount = body.accountId || 'acc-supplies';
  const liabilityAccount = body.paymentAccountId ?? 'acc-ap';
  const periodId = DEFAULT_PERIOD_ID;
  try {
    await requireExpenseAccount(c.env.DB, expenseAccount);
    await assertPeriodAllowsDate(c.env.DB, periodId, entryDate);
  } catch (e) {
    return c.json(
      {
        ok: false,
        error: 'validation',
        message: e instanceof Error ? e.message : '入力が不正です',
      },
      400,
    );
  }
  const documentId = crypto.randomUUID();
  const entryId = crypto.randomUUID();
  const registerKey = `${body.idempotencyKey || `manual-${documentId}`}:register`;

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'document_register') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(registerKey)
    .run();
  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const actorId = c.var.userId ?? 'demo-local';
  const statements = [
    c.env.DB.prepare(
      `INSERT INTO documents (
         id, company_id, status, source, vendor_name, transaction_date, amount_yen, item_summary, file_name
       ) VALUES (?, 'co-minato', 'registered', 'manual', ?, ?, ?, ?, ?)`,
    ).bind(documentId, vendorName, entryDate, amount, itemSummary, '手入力'),
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
       VALUES (?, ?, ?, 'posted', ?)`,
    ).bind(entryId, periodId, entryDate, vendorName),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 1, ?, ?, 0, ?)`,
    ).bind(crypto.randomUUID(), entryId, expenseAccount, amount, itemSummary),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 2, ?, 0, ?, ?)`,
    ).bind(crypto.randomUUID(), entryId, liabilityAccount, amount, '未払金'),
    c.env.DB.prepare(
      `INSERT INTO document_links (id, document_id, entity_type, entity_id) VALUES (?, ?, 'journal_entry', ?)`,
    ).bind(crypto.randomUUID(), documentId, entryId),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'document_registered', 'document', ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      documentId,
      JSON.stringify({ journalEntryId: entryId, amountYen: amount, source: 'manual' }),
    ),
  ];

  const batchResult = await c.env.DB.batch(statements);
  if (batchResult.some((r) => !r.success)) {
    return c.json({ ok: false, error: '登録に失敗しました' }, 500);
  }

  return c.json({ ok: true, documentId, entryId, amountYen: amount });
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
  const taxYen = body.taxYen ? Number(body.taxYen) : null;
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
         tax_yen = COALESCE(?, tax_yen),
         item_summary = COALESCE(?, item_summary),
         registration_number = COALESCE(?, registration_number),
         updated_at = datetime('now')
       WHERE id = ?`,
    ).bind(
      body.vendorName ?? null,
      body.transactionDate ?? null,
      amountYen !== null && Number.isFinite(amountYen) ? Math.round(amountYen) : null,
      taxYen !== null && Number.isFinite(taxYen) ? Math.round(taxYen) : null,
      body.itemSummary ?? null,
      body.registrationNumber ?? null,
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
    .first<{
      id: string;
      status: string;
      vendor_name: string | null;
      transaction_date: string | null;
      amount_yen: number | null;
      tax_yen: number | null;
      registration_number: string | null;
      item_summary: string | null;
    }>();
  if (!doc) {
    return c.json({ error: 'not_found' }, 404);
  }

  const proposals = await c.env.DB.prepare(
    `SELECT field_key, proposed_value, corrected_value FROM proposals WHERE document_id = ?`,
  )
    .bind(documentId)
    .all<{ field_key: string; proposed_value: string | null; corrected_value: string | null }>();

  const map = new Map(
    (proposals.results ?? []).map((row) => [row.field_key, row.corrected_value ?? row.proposed_value]),
  );
  const accountHint = map.get('accountId') || 'acc-supplies';

  return c.json({
    document: doc,
    status: doc.status,
    proposals: proposalsFromDocument(
      {
        vendor_name: map.get('vendorName') ?? doc.vendor_name,
        transaction_date: map.get('transactionDate') ?? doc.transaction_date,
        amount_yen: map.get('amountYen') ? Number(map.get('amountYen')) : doc.amount_yen,
        tax_yen: map.get('taxYen') ? Number(map.get('taxYen')) : doc.tax_yen,
        registration_number: map.get('registrationNumber') ?? doc.registration_number,
        item_summary: map.get('itemSummary') ?? doc.item_summary,
      },
      accountHint,
    ),
    proposalRows: proposals.results ?? [],
  });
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
    `SELECT id, status, amount_yen, transaction_date, item_summary, vendor_name, content_sha256
     FROM documents WHERE id = ?`,
  )
    .bind(documentId)
    .first<{
      id: string;
      status: string;
      amount_yen: number | null;
      transaction_date: string | null;
      item_summary: string | null;
      vendor_name: string | null;
      content_sha256: string | null;
    }>();

  if (!doc) {
    return c.json({ error: 'not_found' }, 404);
  }
  if (doc.status === 'registered') {
    return c.json({ ok: true, duplicate: true });
  }
  if (doc.content_sha256) {
    const same = await findSameOriginal(c.env.DB, doc.content_sha256, documentId);
    if (same?.status === 'registered') {
      return c.json(
        {
          ok: false,
          error: 'same_original',
          documentId: same.id,
          message: '同じ領収書は登録済みです',
        },
        409,
      );
    }
  }

  const periodId = body.periodId ?? DEFAULT_PERIOD_ID;
  const amountFromCorrection = body.corrections?.amountYen
    ? Math.round(Number(body.corrections.amountYen))
    : null;
  const amount =
    amountFromCorrection && Number.isFinite(amountFromCorrection) && amountFromCorrection > 0
      ? amountFromCorrection
      : doc.amount_yen;
  if (!amount || amount <= 0) {
    return c.json({ ok: false, error: 'amount_required', message: '金額を入力してください' }, 400);
  }

  const accountProposal = await c.env.DB.prepare(
    `SELECT corrected_value, proposed_value FROM proposals
     WHERE document_id = ? AND field_key = 'accountId'`,
  )
    .bind(documentId)
    .first<{ corrected_value: string | null; proposed_value: string | null }>();

  const expenseAccount =
    body.corrections?.accountId ||
    accountProposal?.corrected_value ||
    accountProposal?.proposed_value ||
    'acc-supplies';
  const liabilityAccount = body.paymentAccountId ?? 'acc-ap';
  const entryDate = body.corrections?.transactionDate || doc.transaction_date;
  if (!entryDate) {
    return c.json({ ok: false, error: 'date_required', message: '日付を入力してください' }, 400);
  }
  try {
    await requireExpenseAccount(c.env.DB, expenseAccount);
    await assertPeriodAllowsDate(c.env.DB, periodId, entryDate);
  } catch (e) {
    return c.json(
      {
        ok: false,
        error: 'validation',
        message: e instanceof Error ? e.message : '入力が不正です',
      },
      400,
    );
  }
  const vendorName =
    (body.corrections?.vendorName || doc.vendor_name || '').trim() || '取引先未入力';
  const summary =
    body.corrections?.itemSummary || doc.item_summary || vendorName;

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
  const actorId = c.var.userId ?? 'demo-local';

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
       VALUES (?, ?, ?, 'posted', ?)`,
    ).bind(entryId, periodId, entryDate, vendorName),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 1, ?, ?, 0, ?)`,
    ).bind(crypto.randomUUID(), entryId, expenseAccount, amount, summary),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 2, ?, 0, ?, ?)`,
    ).bind(crypto.randomUUID(), entryId, liabilityAccount, amount, '未払金'),
    c.env.DB.prepare(
      `INSERT INTO document_links (id, document_id, entity_type, entity_id) VALUES (?, ?, 'journal_entry', ?)`,
    ).bind(crypto.randomUUID(), documentId, entryId),
    c.env.DB.prepare(
      `UPDATE documents SET status = 'registered', amount_yen = ?, vendor_name = ?, transaction_date = ?, updated_at = datetime('now') WHERE id = ?`,
    ).bind(amount, vendorName, entryDate, documentId),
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
