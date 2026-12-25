import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { assertBalanced, assertIntegerYen } from '../lib/journal';
import { assertPeriodAllowsDate, openingBalancesBalanced } from '../lib/opening';
import {
  mergeOpeningAndPosted,
  splitStatements,
  toTrialBalance,
} from '../lib/statements';
import { requireAuth } from '../middleware/auth';

export const ledger = new Hono<AppEnv>();

ledger.use('*', requireAuth);

async function loadMergedBalances(db: D1Database, periodId: string) {
  const openings = await db
    .prepare(
      `SELECT a.id AS account_id, a.code, a.name, a.statement_section,
              ob.debit_yen, ob.credit_yen
       FROM opening_balances ob
       JOIN accounts a ON a.id = ob.account_id
       WHERE ob.period_id = ?`,
    )
    .bind(periodId)
    .all<{
      account_id: string;
      code: string;
      name: string;
      statement_section: string;
      debit_yen: number;
      credit_yen: number;
    }>();

  const posted = await db
    .prepare(
      `SELECT a.id AS account_id, a.code, a.name, a.statement_section,
            COALESCE(SUM(jl.debit_yen), 0) AS debit_yen,
            COALESCE(SUM(jl.credit_yen), 0) AS credit_yen
     FROM journal_entries je
     JOIN journal_lines jl ON jl.entry_id = je.id
     JOIN accounts a ON a.id = jl.account_id
     WHERE je.period_id = ? AND je.status = 'posted'
     GROUP BY a.id, a.code, a.name, a.statement_section`,
    )
    .bind(periodId)
    .all<{
      account_id: string;
      code: string;
      name: string;
      statement_section: string;
      debit_yen: number;
      credit_yen: number;
    }>();

  return mergeOpeningAndPosted(openings.results ?? [], posted.results ?? []);
}

function validationError(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ ok: false, error: 'validation', message }, 400);
}

ledger.get('/readiness', async (c) => {
  const periodId = c.req.query('periodId') ?? 'per-2026-12';
  const opening = await openingBalancesBalanced(c.env.DB, periodId);
  return c.json({
    periodId,
    openingBalances: opening,
    canPostJournal: opening.balanced,
  });
});

ledger.get('/trial-balance', async (c) => {
  const periodId = c.req.query('periodId') ?? 'per-2026-12';
  const merged = await loadMergedBalances(c.env.DB, periodId);
  const trial = toTrialBalance(merged);

  return c.json({
    periodId,
    ...trial,
  });
});

ledger.get('/statements', async (c) => {
  const periodId = c.req.query('periodId') ?? 'per-2026-12';
  const merged = await loadMergedBalances(c.env.DB, periodId);
  const trial = toTrialBalance(merged);
  const { balanceSheet, profitAndLoss } = splitStatements(merged);

  return c.json({
    periodId,
    trialBalanced: trial.balanced,
    balanceSheet,
    profitAndLoss,
  });
});

ledger.get('/journal-entries', async (c) => {
  const periodId = c.req.query('periodId') ?? 'per-2026-12';
  const entries = await c.env.DB.prepare(
    `SELECT id, entry_date, status, memo, reversal_of_entry_id, created_at
     FROM journal_entries
     WHERE period_id = ?
     ORDER BY entry_date, created_at`,
  )
    .bind(periodId)
    .all();

  const lines = await c.env.DB.prepare(
    `SELECT jl.entry_id, jl.line_no, jl.debit_yen, jl.credit_yen, jl.description,
            a.code, a.name
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.entry_id
     JOIN accounts a ON a.id = jl.account_id
     WHERE je.period_id = ?
     ORDER BY jl.entry_id, jl.line_no`,
  )
    .bind(periodId)
    .all();

  return c.json({
    periodId,
    entries: entries.results ?? [],
    lines: lines.results ?? [],
  });
});

ledger.post('/journal-entries', async (c) => {
  const body = await c.req.json<{
    idempotencyKey: string;
    periodId: string;
    entryDate: string;
    memo?: string;
    lines: { accountId: string; debitYen: number; creditYen: number; description?: string }[];
  }>();

  try {
    assertIntegerYen(body.lines);
    assertBalanced(body.lines);

    const opening = await openingBalancesBalanced(c.env.DB, body.periodId);
    if (!opening.balanced) {
      return validationError(
        c,
        '開始残高が貸借一致していないため、仕訳を確定できません',
      );
    }

    await assertPeriodAllowsDate(c.env.DB, body.periodId, body.entryDate);

    for (const line of body.lines) {
      const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?')
        .bind(line.accountId)
        .first();
      if (!acc) {
        return validationError(c, `科目 ${line.accountId} が見つかりません`);
      }
    }
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '入力が不正です');
  }

  const entryId = crypto.randomUUID();

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'journal_post')
     ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    const existing = await c.env.DB.prepare(
      `SELECT entity_id FROM audit_events
       WHERE action = 'journal_posted' AND after_json LIKE ?
       ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(`%"idempotencyKey":"${body.idempotencyKey}"%`)
      .first<{ entity_id: string }>();

    return c.json({ ok: true, duplicate: true, entryId: existing?.entity_id ?? null });
  }

  const actorId = c.var.userId ?? 'demo-local';

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
       VALUES (?, ?, ?, 'posted', ?)`,
    ).bind(entryId, body.periodId, body.entryDate, body.memo ?? null),
    ...body.lines.map((line, index) =>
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
        line.description ?? null,
      ),
    ),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
       VALUES (?, 'co-minato', ?, 'journal_posted', 'journal_entry', ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      entryId,
      JSON.stringify({
        periodId: body.periodId,
        idempotencyKey: body.idempotencyKey,
      }),
    ),
  ];

  const results = await c.env.DB.batch(statements);
  const failed = results.some((r) => !r.success);
  if (failed) {
    return c.json({ ok: false, error: '仕訳の確定に失敗しました' }, 500);
  }

  return c.json({ ok: true, entryId });
});

ledger.post('/journal-entries/:entryId/reverse', async (c) => {
  const entryId = c.req.param('entryId');
  const body = await c.req.json<{ idempotencyKey: string; entryDate: string; reason?: string }>();

  const original = await c.env.DB.prepare(
    `SELECT id, period_id, status FROM journal_entries WHERE id = ?`,
  )
    .bind(entryId)
    .first<{ id: string; period_id: string; status: string }>();

  if (!original) {
    return c.json({ ok: false, error: 'not_found' }, 404);
  }
  if (original.status !== 'posted') {
    return validationError(c, '確定済みの仕訳だけ訂正できます');
  }

  const already = await c.env.DB.prepare(
    `SELECT id FROM journal_entries WHERE reversal_of_entry_id = ? LIMIT 1`,
  )
    .bind(entryId)
    .first();
  if (already) {
    return c.json({ ok: true, duplicate: true, message: 'すでに訂正仕訳があります' });
  }

  try {
    await assertPeriodAllowsDate(c.env.DB, original.period_id, body.entryDate);
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '日付が不正です');
  }

  const lines = await c.env.DB.prepare(
    `SELECT account_id, debit_yen, credit_yen, description
     FROM journal_lines WHERE entry_id = ? ORDER BY line_no`,
  )
    .bind(entryId)
    .all<{
      account_id: string;
      debit_yen: number;
      credit_yen: number;
      description: string | null;
    }>();

  const reversedLines = (lines.results ?? []).map((line) => ({
    accountId: line.account_id,
    debitYen: line.credit_yen,
    creditYen: line.debit_yen,
    description: line.description ? `訂正: ${line.description}` : '訂正',
  }));

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'journal_reverse')
     ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const reversalId = crypto.randomUUID();
  const actorId = c.var.userId ?? 'demo-local';

  const statements = [
    c.env.DB.prepare(
      `UPDATE journal_entries SET status = 'reversed' WHERE id = ?`,
    ).bind(entryId),
    c.env.DB.prepare(
      `INSERT INTO journal_entries (id, period_id, entry_date, status, memo, reversal_of_entry_id)
       VALUES (?, ?, ?, 'posted', ?, ?)`,
    ).bind(
      reversalId,
      original.period_id,
      body.entryDate,
      body.reason ?? '仕訳訂正',
      entryId,
    ),
    ...reversedLines.map((line, index) =>
      c.env.DB.prepare(
        `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        reversalId,
        index + 1,
        line.accountId,
        line.debitYen,
        line.creditYen,
        line.description ?? null,
      ),
    ),
    c.env.DB.prepare(
      `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, before_json, after_json, reason)
       VALUES (?, 'co-minato', ?, 'journal_reversed', 'journal_entry', ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actorId,
      reversalId,
      JSON.stringify({ originalEntryId: entryId }),
      JSON.stringify({ reversalEntryId: reversalId }),
      body.reason ?? null,
    ),
  ];

  const results = await c.env.DB.batch(statements);
  if (results.some((r) => !r.success)) {
    return c.json({ ok: false, error: '訂正仕訳の確定に失敗しました' }, 500);
  }

  return c.json({ ok: true, reversalEntryId: reversalId });
});