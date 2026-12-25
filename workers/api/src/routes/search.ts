import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import { requireAuth } from '../middleware/auth';

export const search = new Hono<AppEnv>();

search.use('*', requireAuth);

search.get('/documents', async (c) => {
  const dateFrom = c.req.query('dateFrom')?.trim() || null;
  const dateTo = c.req.query('dateTo')?.trim() || null;
  const amountMinRaw = c.req.query('amountMin');
  const amountMaxRaw = c.req.query('amountMax');
  const vendor = c.req.query('vendor')?.trim() || null;

  const amountMin =
    amountMinRaw && Number.isFinite(Number(amountMinRaw)) ? Math.round(Number(amountMinRaw)) : null;
  const amountMax =
    amountMaxRaw && Number.isFinite(Number(amountMaxRaw)) ? Math.round(Number(amountMaxRaw)) : null;

  const rows = await c.env.DB.prepare(
    `SELECT id, status, source, vendor_name, transaction_date, amount_yen, item_summary,
            registration_number, file_name, mime_type
     FROM documents
     WHERE company_id = ?
       AND (? IS NULL OR transaction_date >= ?)
       AND (? IS NULL OR transaction_date <= ?)
       AND (? IS NULL OR amount_yen >= ?)
       AND (? IS NULL OR amount_yen <= ?)
       AND (? IS NULL OR vendor_name LIKE ?)
     ORDER BY transaction_date DESC, amount_yen DESC`,
  )
    .bind(
      DEMO_COMPANY_ID,
      dateFrom,
      dateFrom,
      dateTo,
      dateTo,
      amountMin,
      amountMin,
      amountMax,
      amountMax,
      vendor,
      vendor ? `%${vendor}%` : null,
    )
    .all();

  return c.json({
    documents: (rows.results ?? []).map((row) => ({
      ...(row as Record<string, unknown>),
      fileUrl: `/api/documents/${(row as { id: string }).id}/file`,
    })),
  });
});
