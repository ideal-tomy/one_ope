import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { assertBalanced, assertIntegerYen } from '../lib/journal';
import { assertPeriodAllowsDate, openingBalancesBalanced } from '../lib/opening';
import { requireAuth } from '../middleware/auth';

export const reconcile = new Hono<AppEnv>();

reconcile.use('*', requireAuth);

reconcile.get('/statement-lines', async (c) => {
  const status = c.req.query('status');
  let sql = `SELECT sl.id, sl.transaction_date, sl.vendor_name, sl.amount_yen, sl.status,
                    sl.unmatched_reason, ba.label AS bank_label
             FROM statement_lines sl
             JOIN bank_accounts ba ON ba.id = sl.bank_account_id
             WHERE sl.company_id = 'co-minato'`;
  if (status === 'unmatched') sql += ` AND sl.status = 'unmatched'`;
  if (status === 'matched') sql += ` AND sl.status = 'matched'`;
  sql += ` ORDER BY sl.transaction_date DESC, sl.created_at DESC`;

  const result = await c.env.DB.prepare(sql).all();
  return c.json({ lines: result.results ?? [] });
});

reconcile.get('/candidates', async (c) => {
  const statementLineId = c.req.query('statementLineId');
  if (!statementLineId) {
    return c.json({ error: 'statementLineId required' }, 400);
  }

  const line = await c.env.DB.prepare(
    `SELECT amount_yen, vendor_name FROM statement_lines WHERE id = ?`,
  )
    .bind(statementLineId)
    .first<{ amount_yen: number; vendor_name: string }>();

  if (!line) return c.json({ error: 'not_found' }, 404);

  const target = Math.abs(line.amount_yen);
  const entries = await c.env.DB.prepare(
    `SELECT je.id, je.entry_date, je.memo,
            SUM(jl.debit_yen) AS debit_yen,
            SUM(jl.credit_yen) AS credit_yen
     FROM journal_entries je
     JOIN journal_lines jl ON jl.entry_id = je.id
     WHERE je.status = 'posted'
     GROUP BY je.id
     HAVING SUM(jl.debit_yen) = ? OR SUM(jl.credit_yen) = ?
     ORDER BY je.entry_date DESC
     LIMIT 20`,
  )
    .bind(target, target)
    .all();

  return c.json({
    statementLineId,
    amountYen: line.amount_yen,
    vendorName: line.vendor_name,
    candidates: entries.results ?? [],
  });
});

reconcile.post('/matches', async (c) => {
  const body = await c.req.json<{
    idempotencyKey: string;
    statementLineId: string;
    journalEntryId: string;
    allocatedYen: number;
    note?: string;
  }>();

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'match_create') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const line = await c.env.DB.prepare(
    `SELECT id, amount_yen, status FROM statement_lines WHERE id = ?`,
  )
    .bind(body.statementLineId)
    .first<{ id: string; amount_yen: number; status: string }>();

  if (!line) return c.json({ error: 'statement_not_found' }, 404);

  const entry = await c.env.DB.prepare(
    `SELECT id FROM journal_entries WHERE id = ? AND status = 'posted'`,
  )
    .bind(body.journalEntryId)
    .first();

  if (!entry) return c.json({ error: 'journal_not_found' }, 404);

  if (body.allocatedYen <= 0 || body.allocatedYen > Math.abs(line.amount_yen)) {
    return c.json({ ok: false, error: 'allocated_exceeds_line' }, 400);
  }

  const allocated = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(allocated_yen), 0) AS total FROM matches WHERE statement_line_id = ?`,
  )
    .bind(body.statementLineId)
    .first<{ total: number }>();

  const nextTotal = (allocated?.total ?? 0) + body.allocatedYen;
  if (nextTotal > Math.abs(line.amount_yen)) {
    return c.json({ ok: false, error: 'allocated_exceeds_line' }, 400);
  }

  const matchId = crypto.randomUUID();
  const actorId = c.var.userId ?? 'demo-local';

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO matches (id, statement_line_id, journal_entry_id, allocated_yen, note)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(matchId, body.statementLineId, body.journalEntryId, body.allocatedYen, body.note ?? null),
    c.env.DB.prepare(
      `UPDATE statement_lines SET status = 'matched', unmatched_reason = NULL WHERE id = ?`,
    ).bind(body.statementLineId),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'statement_matched', 'match', ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      matchId,
      JSON.stringify(body),
    ),
  ];

  const results = await c.env.DB.batch(statements);
  if (results.some((r) => !r.success)) {
    return c.json({ ok: false, error: 'match_failed' }, 500);
  }

  return c.json({ ok: true, matchId });
});

reconcile.patch('/statement-lines/:id/reason', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ reason: string }>();
  await c.env.DB.prepare(
    `UPDATE statement_lines SET unmatched_reason = ?, status = 'unmatched' WHERE id = ?`,
  )
    .bind(body.reason, id)
    .run();
  return c.json({ ok: true });
});

/** 銀行引落など：本人が明示したときだけ支払仕訳を作る（取込とは分離） */
reconcile.post('/record-payment', async (c) => {
  const body = await c.req.json<{
    idempotencyKey: string;
    periodId?: string;
    entryDate: string;
    amountYen: number;
    memo?: string;
    statementLineId?: string;
  }>();

  const periodId = body.periodId ?? 'per-2026-12';
  const lines = [
    { accountId: 'acc-ap', debitYen: body.amountYen, creditYen: 0 },
    { accountId: 'acc-cash', debitYen: 0, creditYen: body.amountYen },
  ];

  try {
    assertIntegerYen(lines);
    assertBalanced(lines);
    const opening = await openingBalancesBalanced(c.env.DB, periodId);
    if (!opening.balanced) throw new Error('開始残高不一致');
    await assertPeriodAllowsDate(c.env.DB, periodId, body.entryDate);
  } catch (e) {
    return c.json({ ok: false, message: e instanceof Error ? e.message : 'invalid' }, 400);
  }

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'payment_post') ON CONFLICT(key) DO NOTHING`,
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
    ).bind(entryId, periodId, body.entryDate, body.memo ?? '口座引落'),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 1, 'acc-ap', ?, 0, '未払金消込')`,
    ).bind(crypto.randomUUID(), entryId, body.amountYen),
    c.env.DB.prepare(
      `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
       VALUES (?, ?, 2, 'acc-cash', 0, ?, '普通預金')`,
    ).bind(crypto.randomUUID(), entryId, body.amountYen),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'payment_posted', 'journal_entry', ?, ?)`,
    ).bind(crypto.randomUUID(), actorId, entryId, JSON.stringify({ amountYen: body.amountYen })),
  ];

  if (body.statementLineId) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO matches (id, statement_line_id, journal_entry_id, allocated_yen, note)
         VALUES (?, ?, ?, ?, '引落と支払仕訳')`,
      ).bind(crypto.randomUUID(), body.statementLineId, entryId, body.amountYen),
      c.env.DB.prepare(
        `UPDATE statement_lines SET status = 'matched' WHERE id = ?`,
      ).bind(body.statementLineId),
    );
  }

  const results = await c.env.DB.batch(statements);
  if (results.some((r) => !r.success)) {
    return c.json({ ok: false, error: 'payment_failed' }, 500);
  }

  return c.json({ ok: true, entryId });
});