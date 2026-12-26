import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { buildInvoiceSnapshotText } from '../lib/invoiceSnapshot';
import { assertBalanced, assertIntegerYen } from '../lib/journal';
import { assertPeriodAllowsDate, openingBalancesBalanced } from '../lib/opening';
import { requireAuth } from '../middleware/auth';

export const invoices = new Hono<AppEnv>();

invoices.use('*', requireAuth);

async function invoiceTotal(db: D1Database, invoiceId: string) {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(amount_yen), 0) AS total FROM invoice_lines WHERE invoice_id = ?`,
    )
    .bind(invoiceId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

async function receivedTotal(db: D1Database, invoiceId: string) {
  const row = await db
    .prepare(`SELECT COALESCE(SUM(amount_yen), 0) AS total FROM receipts WHERE invoice_id = ?`)
    .bind(invoiceId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

invoices.get('/', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT i.id, i.customer_name, i.sales_date, i.invoice_date, i.due_date, i.status,
            i.issue_version, i.sales_journal_entry_id,
            (SELECT COALESCE(SUM(amount_yen), 0) FROM invoice_lines il WHERE il.invoice_id = i.id) AS total_yen
     FROM invoices i
     WHERE i.company_id = 'co-minato'
     ORDER BY i.created_at DESC`,
  ).all();
  return c.json({ invoices: rows.results ?? [] });
});

invoices.get('/:invoiceId', async (c) => {
  const invoiceId = c.req.param('invoiceId');
  const invoice = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`)
    .bind(invoiceId)
    .first();
  if (!invoice) return c.json({ error: 'not_found' }, 404);

  const lines = await c.env.DB.prepare(
    `SELECT line_no, description, amount_yen, tax_yen FROM invoice_lines WHERE invoice_id = ? ORDER BY line_no`,
  )
    .bind(invoiceId)
    .all();

  const payments = await c.env.DB.prepare(
    `SELECT id, received_date, amount_yen, fee_yen, journal_entry_id FROM receipts WHERE invoice_id = ?`,
  )
    .bind(invoiceId)
    .all();

  return c.json({
    invoice,
    lines: lines.results ?? [],
    receipts: payments.results ?? [],
    totalYen: await invoiceTotal(c.env.DB, invoiceId),
    receivedYen: await receivedTotal(c.env.DB, invoiceId),
  });
});

invoices.get('/:invoiceId/issue-file', async (c) => {
  const invoiceId = c.req.param('invoiceId');
  const invoice = await c.env.DB.prepare(
    `SELECT r2_issue_key FROM invoices WHERE id = ? AND r2_issue_key IS NOT NULL`,
  )
    .bind(invoiceId)
    .first<{ r2_issue_key: string }>();
  if (!invoice?.r2_issue_key) {
    return c.json({ error: 'not_issued' }, 404);
  }
  const obj = await c.env.BUCKET.get(invoice.r2_issue_key);
  if (!obj) return c.json({ error: 'file_missing' }, 404);
  const text = await obj.text();
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="invoice-${invoiceId.slice(0, 8)}.txt"`,
    },
  });
});

invoices.post('/', async (c) => {
  const body = await c.req.json<{
    customerName: string;
    salesDate?: string;
    invoiceDate?: string;
    dueDate?: string;
    bankAccountId?: string;
    memo?: string;
    lines: { description: string; amountYen: number; taxYen?: number }[];
  }>();

  if (!body.lines?.length) {
    return c.json({ ok: false, error: 'lines_required' }, 400);
  }

  const invoiceId = crypto.randomUUID();
  const statements = [
    c.env.DB.prepare(
      `INSERT INTO invoices
       (id, company_id, customer_name, sales_date, invoice_date, due_date, bank_account_id, status, memo)
       VALUES (?, 'co-minato', ?, ?, ?, ?, ?, 'draft', ?)`,
    ).bind(
      invoiceId,
      body.customerName,
      body.salesDate ?? null,
      body.invoiceDate ?? null,
      body.dueDate ?? null,
      body.bankAccountId ?? 'bank-main',
      body.memo ?? null,
    ),
    ...body.lines.map((line, index) =>
      c.env.DB.prepare(
        `INSERT INTO invoice_lines (id, invoice_id, line_no, description, amount_yen, tax_yen)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        invoiceId,
        index + 1,
        line.description,
        line.amountYen,
        line.taxYen ?? 0,
      ),
    ),
  ];

  await c.env.DB.batch(statements);
  return c.json({ ok: true, invoiceId });
});

/** 発行のみ。売上仕訳は作らない。 */
invoices.post('/:invoiceId/issue', async (c) => {
  const invoiceId = c.req.param('invoiceId');
  const body = await c.req.json<{ idempotencyKey: string }>();

  const inv = await c.env.DB.prepare(
    `SELECT i.*, ba.label AS bank_label FROM invoices i
     LEFT JOIN bank_accounts ba ON ba.id = i.bank_account_id
     WHERE i.id = ?`,
  )
    .bind(invoiceId)
    .first<{
      id: string;
      customer_name: string;
      invoice_date: string | null;
      due_date: string | null;
      issue_version: number;
      status: string;
      bank_label: string | null;
    }>();

  if (!inv) return c.json({ error: 'not_found' }, 404);

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'invoice_issue') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const lines = await c.env.DB.prepare(
    `SELECT description, amount_yen, tax_yen FROM invoice_lines WHERE invoice_id = ? ORDER BY line_no`,
  )
    .bind(invoiceId)
    .all<{ description: string; amount_yen: number; tax_yen: number }>();

  const nextVersion = inv.issue_version + 1;
  const company = await c.env.DB.prepare(`SELECT name FROM companies WHERE id = 'co-minato'`).first<{
    name: string;
  }>();

  const snapshot = buildInvoiceSnapshotText({
    companyName: company?.name ?? 'ideal',
    customerName: inv.customer_name,
    invoiceDate: inv.invoice_date ?? '',
    dueDate: inv.due_date ?? '',
    bankLabel: inv.bank_label ?? '普通預金',
    lines: (lines.results ?? []).map((l) => ({
      description: l.description,
      amountYen: l.amount_yen,
      taxYen: l.tax_yen,
    })),
    version: nextVersion,
  });

  const r2Key = `co-minato/invoices/${invoiceId}/issue-v${nextVersion}.txt`;
  await c.env.BUCKET.put(r2Key, snapshot, {
    httpMetadata: { contentType: 'text/plain; charset=utf-8' },
  });

  await c.env.DB.prepare(
    `UPDATE invoices SET status = 'issued', issue_version = ?, r2_issue_key = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(nextVersion, r2Key, invoiceId)
    .run();

  return c.json({ ok: true, issueVersion: nextVersion, r2Key });
});

/** 売上計上（借:売掛 / 貸:売上）。発行とは独立。 */
invoices.post('/:invoiceId/recognize-sales', async (c) => {
  const invoiceId = c.req.param('invoiceId');
  const body = await c.req.json<{ idempotencyKey: string; periodId?: string; entryDate?: string }>();

  const inv = await c.env.DB.prepare(
    `SELECT id, customer_name, sales_date, sales_journal_entry_id, status FROM invoices WHERE id = ?`,
  )
    .bind(invoiceId)
    .first<{
      id: string;
      customer_name: string;
      sales_date: string | null;
      sales_journal_entry_id: string | null;
      status: string;
    }>();

  if (!inv) return c.json({ error: 'not_found' }, 404);
  if (inv.sales_journal_entry_id) {
    return c.json({ ok: true, duplicate: true, entryId: inv.sales_journal_entry_id });
  }

  const periodId = body.periodId ?? 'per-2026-12';
  const total = await invoiceTotal(c.env.DB, invoiceId);
  const entryDate = body.entryDate ?? inv.sales_date ?? '2026-12-10';

  const journalLines = [
    { accountId: 'acc-ar', debitYen: total, creditYen: 0 },
    { accountId: 'acc-sales', debitYen: 0, creditYen: total },
  ];

  try {
    assertIntegerYen(journalLines);
    assertBalanced(journalLines);
    const opening = await openingBalancesBalanced(c.env.DB, periodId);
    if (!opening.balanced) throw new Error('開始残高不一致');
    await assertPeriodAllowsDate(c.env.DB, periodId, entryDate);
  } catch (e) {
    return c.json({ ok: false, message: e instanceof Error ? e.message : 'invalid' }, 400);
  }

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'invoice_sales') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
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
    ).bind(entryId, periodId, entryDate, inv.customer_name),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 1, 'acc-ar', ?, 0, '売掛金')`,
    ).bind(crypto.randomUUID(), entryId, total),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 2, 'acc-sales', 0, ?, '売上高')`,
    ).bind(crypto.randomUUID(), entryId, total),
    c.env.DB.prepare(
      `UPDATE invoices SET sales_journal_entry_id = ?, status = 'sales_recognized', updated_at = datetime('now') WHERE id = ?`,
    ).bind(entryId, invoiceId),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'invoice_sales_recognized', 'invoice', ?, ?)`,
    ).bind(crypto.randomUUID(), actorId, invoiceId, JSON.stringify({ entryId, totalYen: total })),
  ];

  const results = await c.env.DB.batch(statements);
  if (results.some((r) => !r.success)) {
    return c.json({ ok: false, error: 'sales_journal_failed' }, 500);
  }

  return c.json({ ok: true, entryId, totalYen: total });
});

/** 入金消込（借:預金 / 貸:売掛）。再登録は冪等キーで拒否。 */
invoices.post('/:invoiceId/receive-payment', async (c) => {
  const invoiceId = c.req.param('invoiceId');
  const body = await c.req.json<{
    idempotencyKey: string;
    periodId?: string;
    receivedDate: string;
    amountYen: number;
    feeYen?: number;
  }>();

  const inv = await c.env.DB.prepare(
    `SELECT sales_journal_entry_id, status, customer_name FROM invoices WHERE id = ?`,
  )
    .bind(invoiceId)
    .first<{ sales_journal_entry_id: string | null; status: string; customer_name: string }>();

  if (!inv?.sales_journal_entry_id) {
    return c.json({ ok: false, error: 'sales_not_recognized' }, 400);
  }

  const totalYen = await invoiceTotal(c.env.DB, invoiceId);
  const already = await receivedTotal(c.env.DB, invoiceId);
  if (already + body.amountYen > totalYen) {
    return c.json({ ok: false, error: 'over_payment' }, 400);
  }

  const periodId = body.periodId ?? 'per-2026-12';
  const fee = body.feeYen ?? 0;
  const netCash = body.amountYen - fee;
  if (netCash < 0) {
    return c.json({ ok: false, error: 'invalid_fee' }, 400);
  }

  const journalLines = [
    { accountId: 'acc-cash', debitYen: netCash, creditYen: 0 },
    ...(fee > 0
      ? [{ accountId: 'acc-bank-fee', debitYen: fee, creditYen: 0 }]
      : []),
    { accountId: 'acc-ar', debitYen: 0, creditYen: body.amountYen },
  ];

  try {
    assertIntegerYen(journalLines);
    assertBalanced(journalLines);
    const opening = await openingBalancesBalanced(c.env.DB, periodId);
    if (!opening.balanced) throw new Error('開始残高不一致');
    await assertPeriodAllowsDate(c.env.DB, periodId, body.receivedDate);
  } catch (e) {
    return c.json({ ok: false, message: e instanceof Error ? e.message : 'invalid' }, 400);
  }

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'invoice_receipt') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const entryId = crypto.randomUUID();
  const receiptId = crypto.randomUUID();
  const actorId = c.var.userId ?? 'demo-local';
  const newReceived = already + body.amountYen;
  const newStatus = newReceived >= totalYen ? 'paid' : 'partially_paid';

  const lineStatements = journalLines.map((line, index) =>
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      entryId,
      index + 1,
      line.accountId,
      line.debitYen,
      line.creditYen,
      line.accountId === 'acc-cash' ? '入金' : line.accountId === 'acc-ar' ? '売掛金消込' : '振込手数料',
    ),
  );

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
       VALUES (?, ?, ?, 'posted', ?)`,
    ).bind(entryId, periodId, body.receivedDate, `入金 ${inv.customer_name}`),
    ...lineStatements,
    c.env.DB.prepare(
      `INSERT INTO receipts (id, invoice_id, received_date, amount_yen, fee_yen, journal_entry_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(receiptId, invoiceId, body.receivedDate, body.amountYen, fee, entryId),
    c.env.DB.prepare(
      `UPDATE invoices SET status = ?, updated_at = datetime('now') WHERE id = ?`,
    ).bind(newStatus, invoiceId),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'invoice_payment_received', 'receipt', ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      receiptId,
      JSON.stringify({ entryId, amountYen: body.amountYen }),
    ),
  ];

  const results = await c.env.DB.batch(statements);
  if (results.some((r) => !r.success)) {
    return c.json({ ok: false, error: 'payment_failed' }, 500);
  }

  return c.json({ ok: true, entryId, receiptId, status: newStatus });
});