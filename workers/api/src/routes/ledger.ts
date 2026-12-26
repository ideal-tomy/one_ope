import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { loadMergedBalances } from '../lib/balances';
import { DEFAULT_PERIOD_ID, DEMO_COMPANY_ID } from '../lib/company';
import { assertBalanced, assertIntegerYen } from '../lib/journal';
import { assertPeriodAllowsDate, openingBalancesBalanced } from '../lib/opening';
import { splitStatements, toTrialBalance } from '../lib/statements';
import { requireAuth } from '../middleware/auth';

export const ledger = new Hono<AppEnv>();

ledger.use('*', requireAuth);

function validationError(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ ok: false, error: 'validation', message }, 400);
}

ledger.get('/readiness', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const opening = await openingBalancesBalanced(c.env.DB, periodId);
  return c.json({
    periodId,
    openingBalances: opening,
    canPostJournal: opening.balanced,
  });
});

ledger.get('/trial-balance', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const merged = await loadMergedBalances(c.env.DB, periodId);
  const trial = toTrialBalance(merged);

  return c.json({
    periodId,
    ...trial,
  });
});

ledger.get('/statements', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const merged = await loadMergedBalances(c.env.DB, periodId);
  const trial = toTrialBalance(merged);
  const { balanceSheet, profitAndLoss } = splitStatements(merged);
  const revenueYen = merged
    .filter((row) => row.statementSection === 'revenue')
    .reduce((sum, row) => sum + (row.creditYen - row.debitYen), 0);
  const expenseYen = merged
    .filter((row) => row.statementSection === 'expense')
    .reduce((sum, row) => sum + (row.debitYen - row.creditYen), 0);
  const pretaxProfitYen = revenueYen - expenseYen;

  return c.json({
    periodId,
    trialBalanced: trial.balanced,
    pretaxProfitYen,
    revenueYen,
    expenseYen,
    balanceSheet,
    profitAndLoss,
  });
});

ledger.get('/expenses', async (c) => {
  const status = c.req.query('status')?.trim() || 'registered';
  const rows = await c.env.DB.prepare(
    `SELECT d.id, d.status, d.source, d.vendor_name, d.transaction_date, d.amount_yen,
            d.item_summary, d.file_name, d.mime_type, d.r2_key,
            dl.entity_id AS journal_entry_id,
            COALESCE(
              (SELECT a.name FROM journal_lines jl
               JOIN accounts a ON a.id = jl.account_id
               WHERE jl.entry_id = dl.entity_id AND jl.debit_yen > 0
               LIMIT 1),
              '消耗品費'
            ) AS account_name
     FROM documents d
     LEFT JOIN document_links dl
       ON dl.document_id = d.id AND dl.entity_type = 'journal_entry'
     WHERE d.company_id = ?
       AND d.status = ?
     ORDER BY d.transaction_date DESC, d.created_at DESC`,
  )
    .bind(DEMO_COMPANY_ID, status)
    .all<{
      id: string;
      status: string;
      source: string;
      vendor_name: string | null;
      transaction_date: string | null;
      amount_yen: number | null;
      item_summary: string | null;
      file_name: string | null;
      mime_type: string | null;
      r2_key: string | null;
      journal_entry_id: string | null;
      account_name: string | null;
    }>();

  return c.json({
    expenses: (rows.results ?? []).map((row) => ({
      id: row.id,
      status: row.status,
      source: row.source,
      vendorName: row.vendor_name,
      transactionDate: row.transaction_date,
      amountYen: row.amount_yen ?? 0,
      itemSummary: row.item_summary,
      fileName: row.file_name,
      mimeType: row.mime_type,
      hasOriginal: Boolean(row.r2_key),
      journalEntryId: row.journal_entry_id,
      accountName: row.account_name,
      fileUrl: `/api/documents/${row.id}/file`,
    })),
  });
});

ledger.get('/accounts', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT id, code, name, statement_section
     FROM accounts
     WHERE company_id = ?
     ORDER BY code`,
  )
    .bind(DEMO_COMPANY_ID)
    .all<{ id: string; code: string; name: string; statement_section: string }>();

  return c.json({
    accounts: (rows.results ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      statementSection: row.statement_section,
    })),
  });
});

ledger.get('/general-ledger', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const accountId = c.req.query('accountId');
  if (!accountId) {
    return validationError(c, 'accountId が必要です');
  }

  const account = await c.env.DB.prepare(
    `SELECT id, code, name, statement_section FROM accounts WHERE id = ? AND company_id = ?`,
  )
    .bind(accountId, DEMO_COMPANY_ID)
    .first<{ id: string; code: string; name: string; statement_section: string }>();
  if (!account) {
    return c.json({ ok: false, error: 'not_found' }, 404);
  }

  const opening = await c.env.DB.prepare(
    `SELECT debit_yen, credit_yen FROM opening_balances WHERE period_id = ? AND account_id = ?`,
  )
    .bind(periodId, accountId)
    .first<{ debit_yen: number; credit_yen: number }>();

  const rows = await c.env.DB.prepare(
    `SELECT je.id AS entry_id, je.entry_date, je.memo, je.status,
            jl.debit_yen, jl.credit_yen, jl.description,
            dl.document_id
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.entry_id
     LEFT JOIN document_links dl
       ON dl.entity_type = 'journal_entry' AND dl.entity_id = je.id
     WHERE je.period_id = ? AND jl.account_id = ? AND je.status IN ('posted', 'reversed')
     ORDER BY je.entry_date, je.created_at, jl.line_no`,
  )
    .bind(periodId, accountId)
    .all<{
      entry_id: string;
      entry_date: string;
      memo: string | null;
      status: string;
      debit_yen: number;
      credit_yen: number;
      description: string | null;
      document_id: string | null;
    }>();

  const openingDebit = opening?.debit_yen ?? 0;
  const openingCredit = opening?.credit_yen ?? 0;
  let running = openingDebit - openingCredit;
  const lines = (rows.results ?? []).map((row) => {
    if (row.status === 'posted') {
      running += row.debit_yen - row.credit_yen;
    }
    return {
      entryId: row.entry_id,
      entryDate: row.entry_date,
      memo: row.memo,
      status: row.status,
      debitYen: row.debit_yen,
      creditYen: row.credit_yen,
      description: row.description,
      documentId: row.document_id,
      balanceYen: running,
    };
  });

  const posted = (rows.results ?? []).filter((row) => row.status === 'posted');
  const periodDebit = posted.reduce((sum, row) => sum + row.debit_yen, 0);
  const periodCredit = posted.reduce((sum, row) => sum + row.credit_yen, 0);

  return c.json({
    periodId,
    account: {
      id: account.id,
      code: account.code,
      name: account.name,
      statementSection: account.statement_section,
    },
    openingDebitYen: openingDebit,
    openingCreditYen: openingCredit,
    periodDebitYen: periodDebit,
    periodCreditYen: periodCredit,
    closingBalanceYen: running,
    lines,
  });
});

ledger.get('/subsidiary', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const merged = await loadMergedBalances(c.env.DB, periodId);
  const byId = new Map(merged.map((row) => [row.accountId, row]));
  const wanted = [
    { id: 'acc-cash', code: '101', name: '普通預金' },
    { id: 'acc-ar', code: '108', name: '売掛金' },
    { id: 'acc-ap', code: '201', name: '未払金' },
  ];
  return c.json({
    periodId,
    accounts: wanted.map((item) => {
      const row = byId.get(item.id);
      const debitYen = row?.debitYen ?? 0;
      const creditYen = row?.creditYen ?? 0;
      return {
        accountId: item.id,
        code: item.code,
        name: item.name,
        debitYen,
        creditYen,
        balanceYen: debitYen - creditYen,
      };
    }),
  });
});

ledger.get('/journal-entries', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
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
            a.id AS account_id, a.code, a.name,
            dl.document_id
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.entry_id
     JOIN accounts a ON a.id = jl.account_id
     LEFT JOIN document_links dl
       ON dl.entity_type = 'journal_entry' AND dl.entity_id = je.id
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