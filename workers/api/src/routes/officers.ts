import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { postJournal } from '../lib/balances';
import { DEFAULT_PERIOD_ID, DEMO_COMPANY_ID } from '../lib/company';
import { assertPeriodAllowsDate } from '../lib/opening';
import { requireAuth } from '../middleware/auth';

export const officers = new Hono<AppEnv>();
officers.use('*', requireAuth);

function validationError(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ ok: false, error: 'validation', message }, 400);
}

officers.get('/', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const rows = await c.env.DB.prepare(
    `SELECT id, target_month, gross_yen, deduction_yen, net_yen, paid_on, transfer_yen,
            status, journal_entry_id, note
     FROM officer_payments
     WHERE company_id = ? AND period_id = ?
     ORDER BY target_month`,
  )
    .bind(DEMO_COMPANY_ID, periodId)
    .all<{
      id: string;
      target_month: string;
      gross_yen: number;
      deduction_yen: number;
      net_yen: number;
      paid_on: string | null;
      transfer_yen: number | null;
      status: string;
      journal_entry_id: string | null;
      note: string | null;
    }>();

  return c.json({
    periodId,
    payments: (rows.results ?? []).map((row) => ({
      id: row.id,
      targetMonth: row.target_month,
      grossYen: row.gross_yen,
      deductionYen: row.deduction_yen,
      netYen: row.net_yen,
      paidOn: row.paid_on,
      transferYen: row.transfer_yen,
      differenceYen:
        row.transfer_yen === null || row.transfer_yen === undefined
          ? null
          : row.net_yen - row.transfer_yen,
      status: row.status,
      journalEntryId: row.journal_entry_id,
      note: row.note,
    })),
  });
});

officers.post('/', async (c) => {
  const body = await c.req.json<{
    periodId?: string;
    targetMonth: string;
    grossYen: number;
    deductionYen: number;
    paidOn?: string;
    transferYen?: number | null;
    note?: string;
  }>();

  const periodId = body.periodId ?? DEFAULT_PERIOD_ID;
  const gross = Math.round(Number(body.grossYen));
  const deduction = Math.round(Number(body.deductionYen));
  if (!body.targetMonth || !/^\d{4}-\d{2}$/.test(body.targetMonth)) {
    return validationError(c, '対象月を入力してください');
  }
  if (!Number.isInteger(gross) || gross <= 0) {
    return validationError(c, '総額を入力してください');
  }
  if (!Number.isInteger(deduction) || deduction < 0 || deduction > gross) {
    return validationError(c, '控除は0円以上、総額以下にしてください');
  }

  try {
    await assertPeriodAllowsDate(c.env.DB, periodId, `${body.targetMonth}-01`);
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '締め済みです');
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, status FROM officer_payments WHERE company_id = ? AND target_month = ?`,
  )
    .bind(DEMO_COMPANY_ID, body.targetMonth)
    .first<{ id: string; status: string }>();

  if (existing?.status === 'approved') {
    return validationError(c, '承認済みの月は直せません');
  }

  const net = gross - deduction;
  const transfer = body.transferYen === undefined || body.transferYen === null
    ? null
    : Math.round(Number(body.transferYen));
  const id = existing?.id ?? crypto.randomUUID();

  if (existing) {
    await c.env.DB.prepare(
      `UPDATE officer_payments
       SET gross_yen = ?, deduction_yen = ?, net_yen = ?, paid_on = ?, transfer_yen = ?,
           note = ?, status = 'draft', updated_at = datetime('now')
       WHERE id = ?`,
    )
      .bind(gross, deduction, net, body.paidOn ?? null, transfer, body.note ?? null, id)
      .run();
  } else {
    await c.env.DB.prepare(
      `INSERT INTO officer_payments (
         id, company_id, period_id, target_month, gross_yen, deduction_yen, net_yen,
         paid_on, transfer_yen, status, note
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    )
      .bind(
        id,
        DEMO_COMPANY_ID,
        periodId,
        body.targetMonth,
        gross,
        deduction,
        net,
        body.paidOn ?? null,
        transfer,
        body.note ?? null,
      )
      .run();
  }

  return c.json({ ok: true, id, netYen: net });
});

officers.post('/:paymentId/approve', async (c) => {
  const paymentId = c.req.param('paymentId');
  const row = await c.env.DB.prepare(
    `SELECT * FROM officer_payments WHERE id = ? AND company_id = ?`,
  )
    .bind(paymentId, DEMO_COMPANY_ID)
    .first<{
      id: string;
      period_id: string;
      target_month: string;
      gross_yen: number;
      deduction_yen: number;
      net_yen: number;
      paid_on: string | null;
      status: string;
      journal_entry_id: string | null;
    }>();

  if (!row) return c.json({ ok: false, error: 'not_found' }, 404);
  if (row.journal_entry_id) {
    return c.json({ ok: true, duplicate: true, entryId: row.journal_entry_id });
  }

  const entryDate = row.paid_on || `${row.target_month}-25`;
  try {
    await assertPeriodAllowsDate(c.env.DB, row.period_id, entryDate);
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '日付が不正です');
  }

  const cashAccount = row.paid_on ? 'acc-cash' : 'acc-ap';
  const lines = [
    { accountId: 'acc-officer', debitYen: row.gross_yen, creditYen: 0, description: '役員報酬' },
  ];
  if (row.deduction_yen > 0) {
    lines.push({
      accountId: 'acc-withholding',
      debitYen: 0,
      creditYen: row.deduction_yen,
      description: '預り金',
    });
  }
  lines.push({
    accountId: cashAccount,
    debitYen: 0,
    creditYen: row.net_yen,
    description: row.paid_on ? '預金' : '未払金',
  });

  const actorId = c.var.userId ?? 'demo-local';
  try {
    const posted = await postJournal(c.env.DB, {
      periodId: row.period_id,
      entryDate,
      memo: `役員報酬 ${row.target_month}`,
      actorId,
      idempotencyKey: `officer-approve-${row.id}`,
      lines,
    });
    await c.env.DB.prepare(
      `UPDATE officer_payments
       SET status = 'approved', journal_entry_id = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
      .bind(posted.entryId, row.id)
      .run();
    return c.json({ ok: true, entryId: posted.entryId, duplicate: posted.duplicate });
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '承認に失敗しました');
  }
});
