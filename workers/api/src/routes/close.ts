import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { loadMergedBalances } from '../lib/balances';
import { DEFAULT_PERIOD_ID, DEMO_COMPANY_ID, NEXT_PERIOD_ID } from '../lib/company';
import { toTrialBalance } from '../lib/statements';
import { requireAuth } from '../middleware/auth';

export const close = new Hono<AppEnv>();
close.use('*', requireAuth);

function validationError(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ ok: false, error: 'validation', message }, 400);
}

async function loadCloseStatus(db: D1Database, periodId: string) {
  const period = await db
    .prepare(`SELECT id, label, start_date, end_date, is_closed FROM periods WHERE id = ?`)
    .bind(periodId)
    .first<{
      id: string;
      label: string;
      start_date: string;
      end_date: string;
      is_closed: number;
    }>();

  const pending = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM documents
       WHERE company_id = ? AND status IN ('needs_review', 'processing')`,
    )
    .bind(DEMO_COMPANY_ID)
    .first<{ n: number }>();

  const unmatched = await db
    .prepare(
      `SELECT COALESCE(SUM(ABS(amount_yen)), 0) AS yen, COUNT(*) AS n
       FROM statement_lines WHERE company_id = ? AND status = 'unmatched'`,
    )
    .bind(DEMO_COMPANY_ID)
    .first<{ yen: number; n: number }>();

  const officers = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM officer_payments
       WHERE company_id = ? AND period_id = ? AND status != 'approved'`,
    )
    .bind(DEMO_COMPANY_ID, periodId)
    .first<{ n: number }>();

  const deps = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM depreciation_schedules ds
       JOIN assets a ON a.id = ds.asset_id
       WHERE a.company_id = ? AND ds.period_id = ? AND ds.status != 'approved'`,
    )
    .bind(DEMO_COMPANY_ID, periodId)
    .first<{ n: number }>();

  const merged = await loadMergedBalances(db, periodId);
  const trial = toTrialBalance(merged);
  const unmapped = merged.filter(
    (row) => !['asset', 'liability', 'equity', 'revenue', 'expense'].includes(row.statementSection),
  );

  const needsReviewCount = pending?.n ?? 0;
  const unmatchedYen = unmatched?.yen ?? 0;
  const unmatchedCount = unmatched?.n ?? 0;
  const unapprovedOfficers = officers?.n ?? 0;
  const unapprovedDepreciation = deps?.n ?? 0;
  const canClose =
    Boolean(period) &&
    period!.is_closed === 0 &&
    needsReviewCount === 0 &&
    unmatchedCount === 0 &&
    unapprovedOfficers === 0 &&
    unapprovedDepreciation === 0 &&
    trial.balanced &&
    unmapped.length === 0;

  return {
    periodId,
    label: period?.label ?? periodId,
    isClosed: period?.is_closed === 1,
    needsReviewCount,
    unmatchedYen,
    unmatchedCount,
    unapprovedOfficers,
    unapprovedDepreciation,
    trialBalanced: trial.balanced,
    unmappedCount: unmapped.length,
    canClose,
    canDraft: true,
  };
}

close.get('/status', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  return c.json(await loadCloseStatus(c.env.DB, periodId));
});

async function carryForward(db: D1Database, periodId: string) {
  const merged = await loadMergedBalances(db, periodId);
  await db
    .prepare(
      `INSERT OR IGNORE INTO periods (id, company_id, label, start_date, end_date, is_closed)
       VALUES (?, ?, '2027年', '2027-01-01', '2027-12-31', 0)`,
    )
    .bind(NEXT_PERIOD_ID, DEMO_COMPANY_ID)
    .run();

  const existing = await db
    .prepare(`SELECT COUNT(*) AS n FROM opening_balances WHERE period_id = ?`)
    .bind(NEXT_PERIOD_ID)
    .first<{ n: number }>();
  if ((existing?.n ?? 0) > 0) return;

  const profit =
    merged
      .filter((row) => row.statementSection === 'revenue')
      .reduce((sum, row) => sum + (row.creditYen - row.debitYen), 0) -
    merged
      .filter((row) => row.statementSection === 'expense')
      .reduce((sum, row) => sum + (row.debitYen - row.creditYen), 0);

  const statements = [];
  for (const row of merged) {
    if (row.statementSection === 'revenue' || row.statementSection === 'expense') continue;
    let debit = row.debitYen;
    let credit = row.creditYen;
    if (row.accountId === 'acc-retained') {
      if (profit >= 0) credit += profit;
      else debit += -profit;
    }
    const net = debit - credit;
    const openDebit = net > 0 ? net : 0;
    const openCredit = net < 0 ? -net : 0;
    if (openDebit === 0 && openCredit === 0) continue;
    statements.push(
      db
        .prepare(
          `INSERT INTO opening_balances (id, period_id, account_id, debit_yen, credit_yen)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), NEXT_PERIOD_ID, row.accountId, openDebit, openCredit),
    );
  }

  const hasRetained = merged.some((row) => row.accountId === 'acc-retained');
  if (!hasRetained && profit !== 0) {
    statements.push(
      db
        .prepare(
          `INSERT INTO opening_balances (id, period_id, account_id, debit_yen, credit_yen)
           VALUES (?, ?, 'acc-retained', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          NEXT_PERIOD_ID,
          profit >= 0 ? 0 : -profit,
          profit >= 0 ? profit : 0,
        ),
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }
}

close.post('/', async (c) => {
  const body = await c.req.json<{ periodId?: string }>().catch(() => ({ periodId: DEFAULT_PERIOD_ID }));
  const periodId = body.periodId ?? DEFAULT_PERIOD_ID;
  const status = await loadCloseStatus(c.env.DB, periodId);
  if (status.isClosed) {
    return c.json({ ok: true, duplicate: true, status });
  }
  if (!status.canClose) {
    return c.json(
      {
        ok: false,
        error: 'blocked',
        message: '未処理が残っているため締められません',
        status,
      },
      400,
    );
  }

  const latest = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(version_no), 0) AS n FROM closing_versions WHERE period_id = ?`,
  )
    .bind(periodId)
    .first<{ n: number }>();
  const versionNo = (latest?.n ?? 0) + 1;

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE periods SET is_closed = 1 WHERE id = ?`).bind(periodId),
    c.env.DB.prepare(
      `INSERT INTO closing_versions (id, company_id, period_id, version_no, status, closed_at)
       VALUES (?, ?, ?, ?, 'closed', datetime('now'))`,
    ).bind(crypto.randomUUID(), DEMO_COMPANY_ID, periodId, versionNo),
  ]);

  await carryForward(c.env.DB, periodId);
  return c.json({ ok: true, versionNo, status: await loadCloseStatus(c.env.DB, periodId) });
});

close.post('/reopen', async (c) => {
  const body = await c.req.json<{ periodId?: string; reason?: string }>();
  const periodId = body.periodId ?? DEFAULT_PERIOD_ID;
  const reason = body.reason?.trim();
  if (!reason) {
    return validationError(c, '再開の理由を入力してください');
  }

  const period = await c.env.DB.prepare(`SELECT is_closed FROM periods WHERE id = ?`)
    .bind(periodId)
    .first<{ is_closed: number }>();
  if (!period) return c.json({ ok: false, error: 'not_found' }, 404);
  if (period.is_closed !== 1) {
    return validationError(c, '締めていない期間です');
  }

  const latest = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(version_no), 0) AS n FROM closing_versions WHERE period_id = ?`,
  )
    .bind(periodId)
    .first<{ n: number }>();
  const versionNo = (latest?.n ?? 0) + 1;

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE periods SET is_closed = 0 WHERE id = ?`).bind(periodId),
    c.env.DB.prepare(
      `INSERT INTO closing_versions (id, company_id, period_id, version_no, status, reason, reopened_at)
       VALUES (?, ?, ?, ?, 'reopened', ?, datetime('now'))`,
    ).bind(crypto.randomUUID(), DEMO_COMPANY_ID, periodId, versionNo, reason),
  ]);

  return c.json({ ok: true, versionNo, status: await loadCloseStatus(c.env.DB, periodId) });
});
