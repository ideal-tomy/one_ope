import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { postJournal } from '../lib/balances';
import { clampMonthsInPeriod, DEFAULT_PERIOD_ID, DEMO_COMPANY_ID } from '../lib/company';
import { assertPeriodAllowsDate } from '../lib/opening';
import { requireAuth } from '../middleware/auth';

export const assets = new Hono<AppEnv>();
assets.use('*', requireAuth);

function validationError(c: { json: (body: unknown, status?: number) => Response }, message: string) {
  return c.json({ ok: false, error: 'validation', message }, 400);
}

async function ensureSchedule(db: D1Database, assetId: string, periodId: string) {
  const period = await db
    .prepare(`SELECT start_date, end_date FROM periods WHERE id = ?`)
    .bind(periodId)
    .first<{ start_date: string; end_date: string }>();
  const asset = await db
    .prepare(`SELECT * FROM assets WHERE id = ? AND company_id = ?`)
    .bind(assetId, DEMO_COMPANY_ID)
    .first<{
      id: string;
      name: string;
      in_service_on: string;
      cost_yen: number;
      residual_yen: number;
      annual_yen: number;
      method: string;
    }>();
  if (!period || !asset) return null;

  const existing = await db
    .prepare(`SELECT * FROM depreciation_schedules WHERE asset_id = ? AND period_id = ?`)
    .bind(assetId, periodId)
    .first<{
      id: string;
      months: number;
      amount_yen: number;
      book_value_yen: number;
      status: string;
      journal_entry_id: string | null;
    }>();
  if (existing?.status === 'approved') return existing;

  const approved = await db
    .prepare(
      `SELECT COALESCE(SUM(amount_yen), 0) AS accumulated
       FROM depreciation_schedules
       WHERE asset_id = ? AND status = 'approved'`,
    )
    .bind(assetId)
    .first<{ accumulated: number }>();

  const months = clampMonthsInPeriod(asset.in_service_on, period.start_date, period.end_date);
  const remaining = Math.max(0, asset.cost_yen - asset.residual_yen - (approved?.accumulated ?? 0));
  const raw = Math.floor((asset.annual_yen * months) / 12);
  const amount = Math.min(raw, remaining);
  const bookValue = asset.cost_yen - (approved?.accumulated ?? 0) - amount;
  const id = existing?.id ?? `dep-${assetId}-${periodId}`;

  if (existing) {
    await db
      .prepare(
        `UPDATE depreciation_schedules
         SET months = ?, amount_yen = ?, book_value_yen = ?, status = 'draft'
         WHERE id = ? AND status != 'approved'`,
      )
      .bind(months, amount, bookValue, existing.id)
      .run();
    return { ...existing, months, amount_yen: amount, book_value_yen: bookValue, status: 'draft' };
  }

  await db
    .prepare(
      `INSERT INTO depreciation_schedules (id, asset_id, period_id, months, amount_yen, book_value_yen, status)
       VALUES (?, ?, ?, ?, ?, ?, 'draft')`,
    )
    .bind(id, assetId, periodId, months, amount, bookValue)
    .run();
  return {
    id,
    months,
    amount_yen: amount,
    book_value_yen: bookValue,
    status: 'draft',
    journal_entry_id: null,
  };
}

assets.get('/', async (c) => {
  const periodId = c.req.query('periodId') ?? DEFAULT_PERIOD_ID;
  const rows = await c.env.DB.prepare(
    `SELECT id, name, acquired_on, in_service_on, cost_yen, useful_life_years, method,
            residual_yen, opening_book_yen, annual_yen, evidence_note, status
     FROM assets WHERE company_id = ? ORDER BY in_service_on, name`,
  )
    .bind(DEMO_COMPANY_ID)
    .all<{
      id: string;
      name: string;
      acquired_on: string;
      in_service_on: string;
      cost_yen: number;
      useful_life_years: number;
      method: string;
      residual_yen: number;
      opening_book_yen: number;
      annual_yen: number;
      evidence_note: string | null;
      status: string;
    }>();

  const list = [];
  for (const row of rows.results ?? []) {
    const schedule = await ensureSchedule(c.env.DB, row.id, periodId);
    list.push({
      id: row.id,
      name: row.name,
      acquiredOn: row.acquired_on,
      inServiceOn: row.in_service_on,
      costYen: row.cost_yen,
      usefulLifeYears: row.useful_life_years,
      method: row.method,
      residualYen: row.residual_yen,
      openingBookYen: row.opening_book_yen,
      annualYen: row.annual_yen,
      evidenceNote: row.evidence_note,
      status: row.status,
      schedule: schedule
        ? {
            id: schedule.id,
            months: schedule.months,
            amountYen: schedule.amount_yen,
            bookValueYen: schedule.book_value_yen,
            status: schedule.status,
            journalEntryId: schedule.journal_entry_id,
          }
        : null,
    });
  }

  return c.json({ periodId, assets: list });
});

assets.post('/', async (c) => {
  const body = await c.req.json<{
    name: string;
    acquiredOn: string;
    inServiceOn: string;
    costYen: number;
    usefulLifeYears: number;
    annualYen: number;
    residualYen?: number;
    evidenceNote?: string;
    method?: string;
  }>();

  if ((body.method && body.method !== 'straight_line') || !body.name?.trim()) {
    return validationError(c, '定額法の資産名を入力してください');
  }
  try {
    await assertPeriodAllowsDate(c.env.DB, DEFAULT_PERIOD_ID, body.inServiceOn);
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '締め済みです');
  }
  const cost = Math.round(Number(body.costYen));
  const annual = Math.round(Number(body.annualYen));
  const life = Math.round(Number(body.usefulLifeYears));
  if (!Number.isInteger(cost) || cost <= 0 || !Number.isInteger(annual) || annual <= 0 || life <= 0) {
    return validationError(c, '取得額・年額・耐用年数を入力してください');
  }
  if (!body.acquiredOn || !body.inServiceOn) {
    return validationError(c, '取得日と供用日を入力してください');
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO assets (
       id, company_id, name, acquired_on, in_service_on, cost_yen, useful_life_years,
       method, residual_yen, opening_book_yen, annual_yen, evidence_note, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'straight_line', ?, ?, ?, ?, 'active')`,
  )
    .bind(
      id,
      DEMO_COMPANY_ID,
      body.name.trim(),
      body.acquiredOn,
      body.inServiceOn,
      cost,
      life,
      Math.round(Number(body.residualYen ?? 0)),
      cost,
      annual,
      body.evidenceNote ?? null,
    )
    .run();

  return c.json({ ok: true, id });
});

assets.post('/:assetId/approve', async (c) => {
  const assetId = c.req.param('assetId');
  const body = await c.req.json<{ periodId?: string }>().catch(() => ({ periodId: DEFAULT_PERIOD_ID }));
  const periodId = body.periodId ?? DEFAULT_PERIOD_ID;
  const schedule = await ensureSchedule(c.env.DB, assetId, periodId);
  if (!schedule) return c.json({ ok: false, error: 'not_found' }, 404);
  if (schedule.journal_entry_id || schedule.status === 'approved') {
    return c.json({ ok: true, duplicate: true, entryId: schedule.journal_entry_id });
  }
  if (schedule.amount_yen <= 0) {
    return validationError(c, '当期の償却額がありません');
  }

  const period = await c.env.DB.prepare(`SELECT end_date FROM periods WHERE id = ?`)
    .bind(periodId)
    .first<{ end_date: string }>();
  const entryDate = period?.end_date ?? '2026-12-31';
  try {
    await assertPeriodAllowsDate(c.env.DB, periodId, entryDate);
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '日付が不正です');
  }

  const actorId = c.var.userId ?? 'demo-local';
  const assetName =
    (
      await c.env.DB.prepare(`SELECT name FROM assets WHERE id = ? AND company_id = ?`)
        .bind(assetId, DEMO_COMPANY_ID)
        .first<{ name: string }>()
    )?.name ?? '固定資産';
  try {
    const posted = await postJournal(c.env.DB, {
      periodId,
      entryDate,
      memo: `減価償却 ${assetName}`,
      actorId,
      idempotencyKey: `dep-approve-${schedule.id}`,
      lines: [
        { accountId: 'acc-dep', debitYen: schedule.amount_yen, creditYen: 0, description: '減価償却費' },
        {
          accountId: 'acc-accum-dep',
          debitYen: 0,
          creditYen: schedule.amount_yen,
          description: '減価償却累計額',
        },
      ],
    });
    await c.env.DB.prepare(
      `UPDATE depreciation_schedules
       SET status = 'approved', journal_entry_id = ?
       WHERE id = ?`,
    )
      .bind(posted.entryId, schedule.id)
      .run();
    return c.json({
      ok: true,
      entryId: posted.entryId,
      amountYen: schedule.amount_yen,
      bookValueYen: schedule.book_value_yen,
    });
  } catch (e) {
    return validationError(c, e instanceof Error ? e.message : '承認に失敗しました');
  }
});
