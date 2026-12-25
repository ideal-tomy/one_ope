import { Hono } from 'hono';
import type { AppEnv } from '../env';
import {
  decodeCsvBytes,
  guessColumnMap,
  mapRows,
  parseCsv,
  type CsvColumnMap,
} from '../lib/csv';
import { sha256Hex } from '../lib/hash';
import { requireAuth } from '../middleware/auth';

export const imports = new Hono<AppEnv>();

imports.use('*', requireAuth);

imports.post('/preview', async (c) => {
  const form = await c.req.formData();
  const fileEntry = form.get('file');
  const bankAccountId = String(form.get('bankAccountId') ?? 'bank-card-corp');

  if (!fileEntry || typeof fileEntry === 'string') {
    return c.json({ ok: false, error: 'file が必要です' }, 400);
  }
  const file = fileEntry as Blob & { name?: string };
  const bytes = await file.arrayBuffer();
  const hash = await sha256Hex(bytes);
  const { text, encoding } = decodeCsvBytes(bytes);
  const matrix = parseCsv(text);
  const suggestedMap = guessColumnMap(matrix[0] ?? []);
  const columnMapRaw = form.get('columnMapJson');
  let columnMap: CsvColumnMap | null = suggestedMap;
  if (typeof columnMapRaw === 'string' && columnMapRaw.trim()) {
    columnMap = JSON.parse(columnMapRaw) as CsvColumnMap;
  }
  if (!columnMap) {
    return c.json({ ok: false, error: '列の対応を特定できません' }, 400);
  }

  const { headers, rows, excluded } = mapRows(matrix, columnMap);

  let duplicateRows = 0;
  for (const row of rows) {
    const existing = await c.env.DB.prepare(
      `SELECT id FROM statement_lines
       WHERE company_id = 'co-minato' AND source_file_sha256 = ? AND source_row_no = ?`,
    )
      .bind(hash, row.rowNo)
      .first();
    if (existing) duplicateRows += 1;
  }

  return c.json({
    ok: true,
    fileName: file.name ?? 'import.csv',
    contentSha256: hash,
    encoding,
    bankAccountId,
    headers,
    suggestedMap,
    columnMap,
    previewRows: rows.slice(0, 8),
    allRows: rows,
    excluded,
    counts: {
      total: rows.length,
      new: rows.length - duplicateRows,
      skippedDuplicate: duplicateRows,
    },
  });
});

imports.post('/confirm', async (c) => {
  const body = await c.req.json<{
    idempotencyKey: string;
    contentSha256: string;
    fileName: string;
    encoding: string;
    bankAccountId: string;
    columnMap: CsvColumnMap;
    rows: { rowNo: number; date: string; vendor: string; amountYen: number }[];
    excluded: { rowNo: number; reason: string }[];
  }>();

  const keyResult = await c.env.DB.prepare(
    `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'import_confirm') ON CONFLICT(key) DO NOTHING`,
  )
    .bind(body.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    return c.json({ ok: true, duplicate: true });
  }

  const batchId = crypto.randomUUID();
  let imported = 0;
  let skipped = 0;

  await c.env.DB.prepare(
    `INSERT INTO import_batches
     (id, company_id, bank_account_id, file_name, content_sha256, encoding, column_map_json, excluded_json)
     VALUES (?, 'co-minato', ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      batchId,
      body.bankAccountId,
      body.fileName,
      body.contentSha256,
      body.encoding,
      JSON.stringify(body.columnMap),
      JSON.stringify(body.excluded ?? []),
    )
    .run();

  for (const row of body.rows) {
    const lineId = crypto.randomUUID();
    const result = await c.env.DB.prepare(
      `INSERT INTO statement_lines
       (id, company_id, import_batch_id, source_file_sha256, source_row_no, bank_account_id,
        transaction_date, vendor_name, amount_yen, status)
       VALUES (?, 'co-minato', ?, ?, ?, ?, ?, ?, ?, 'unmatched')
       ON CONFLICT(company_id, source_file_sha256, source_row_no) DO NOTHING`,
    )
      .bind(
        lineId,
        batchId,
        body.contentSha256,
        row.rowNo,
        body.bankAccountId,
        row.date,
        row.vendor,
        row.amountYen,
      )
      .run();
    if (result.meta.changes > 0) imported += 1;
    else skipped += 1;
  }

  await c.env.DB.prepare(
    `UPDATE import_batches SET imported_count = ?, skipped_count = ? WHERE id = ?`,
  )
    .bind(imported, skipped, batchId)
    .run();

  return c.json({
    ok: true,
    batchId,
    importedCount: imported,
    skippedCount: skipped,
  });
});