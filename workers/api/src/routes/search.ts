import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import { requireAuth } from '../middleware/auth';

export const search = new Hono<AppEnv>();

search.use('*', requireAuth);

const STATUS_LABEL: Record<string, string> = {
  processing: '読取中',
  needs_review: '要確認',
  registered: '登録済み',
};

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

search.get('/documents.csv', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT d.created_at, d.status, d.transaction_date, d.vendor_name, d.amount_yen, d.tax_yen,
            d.item_summary, d.id,
            dl.entity_id AS journal_entry_id,
            COALESCE(
              (SELECT a.name FROM journal_lines jl
               JOIN accounts a ON a.id = jl.account_id
               WHERE jl.entry_id = dl.entity_id AND jl.debit_yen > 0
               LIMIT 1),
              (SELECT a.name FROM proposals p
               JOIN accounts a ON a.id = COALESCE(p.corrected_value, p.proposed_value)
               WHERE p.document_id = d.id AND p.field_key = 'accountId'
               LIMIT 1)
            ) AS account_name
     FROM documents d
     LEFT JOIN document_links dl
       ON dl.document_id = d.id AND dl.entity_type = 'journal_entry'
     WHERE d.company_id = ?
       AND d.status IN ('needs_review', 'registered')
     ORDER BY d.created_at DESC`,
  )
    .bind(DEMO_COMPANY_ID)
    .all<{
      created_at: string;
      status: string;
      transaction_date: string | null;
      vendor_name: string | null;
      amount_yen: number | null;
      tax_yen: number | null;
      item_summary: string | null;
      id: string;
      journal_entry_id: string | null;
      account_name: string | null;
    }>();

  const header = ['登録日時', '状態', '取引日', '取引先', '金額円', '税額円', '品目', '科目', '原本ID', '仕訳ID'];
  const lines = [header.join(',')];
  for (const row of rows.results ?? []) {
    lines.push(
      [
        csvCell(row.created_at),
        csvCell(STATUS_LABEL[row.status] ?? row.status),
        csvCell(row.transaction_date),
        csvCell(row.vendor_name),
        csvCell(row.amount_yen),
        csvCell(row.tax_yen),
        csvCell(row.item_summary),
        csvCell(row.account_name),
        csvCell(row.id),
        csvCell(row.journal_entry_id),
      ].join(','),
    );
  }

  const body = `\uFEFF${lines.join('\r\n')}\r\n`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="registered-documents.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
});

search.get('/documents', async (c) => {
  const dateFrom = c.req.query('dateFrom')?.trim() || null;
  const dateTo = c.req.query('dateTo')?.trim() || null;
  const amountMinRaw = c.req.query('amountMin');
  const amountMaxRaw = c.req.query('amountMax');
  const vendor = c.req.query('vendor')?.trim() || null;
  const status = c.req.query('status')?.trim() || null;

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
       AND (? IS NULL OR status = ?)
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
      status,
      status,
    )
    .all();

  return c.json({
    documents: (rows.results ?? []).map((row) => ({
      ...(row as Record<string, unknown>),
      fileUrl: `/api/documents/${(row as { id: string }).id}/file`,
    })),
  });
});
