import type { AppEnv } from '../env';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const TEXT_MODEL = '@cf/meta/llama-3.1-8b-instruct';

export type ReceiptProposal = {
  vendorName: string | null;
  transactionDate: string | null;
  amountYen: number | null;
  taxYen: number | null;
  registrationNumber: string | null;
  itemSummary: string | null;
  accountHint: string;
};

const EMPTY: ReceiptProposal = {
  vendorName: null,
  transactionDate: null,
  amountYen: null,
  taxYen: null,
  registrationNumber: null,
  itemSummary: null,
  accountHint: 'acc-supplies',
};

const EXTRACT_PROMPT = `日本語の領収書またはレシートです。読み取れた項目だけを JSON で返してください。無い項目は null。推測で埋めない。金額は円の整数。日付は YYYY-MM-DD。
{"vendorName":string|null,"transactionDate":string|null,"amountYen":number|null,"taxYen":number|null,"registrationNumber":string|null,"itemSummary":string|null}`;

function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asYen(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const yen = Math.round(value);
    return yen > 0 ? yen : null;
  }
  if (typeof value === 'string') {
    const digits = value.replace(/[^\d]/g, '');
    if (!digits) return null;
    const yen = Number(digits);
    return Number.isFinite(yen) && yen > 0 ? yen : null;
  }
  return null;
}

function asDate(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;
  const iso = text.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!iso) return null;
  const y = iso[1];
  const m = iso[2].padStart(2, '0');
  const d = iso[3].padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1)) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  return null;
}

function modelText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const row = result as {
      response?: unknown;
      description?: unknown;
      result?: unknown;
      choices?: { message?: { content?: unknown } }[];
    };
    if (typeof row.response === 'string') return row.response;
    if (row.response && typeof row.response === 'object') return JSON.stringify(row.response);
    if (typeof row.description === 'string') return row.description;
    if (typeof row.result === 'string') return row.result;
    const choice = row.choices?.[0]?.message?.content;
    if (typeof choice === 'string') return choice;
    try {
      return JSON.stringify(result);
    } catch {
      return '';
    }
  }
  return '';
}

function fromPlainText(text: string): ReceiptProposal {
  if (!text.trim()) return EMPTY;
  const vendor =
    text.match(/(?:店名|発行|領収書)\s*[:：]?\s*([^\n]{2,40})/)?.[1] ??
    text.split('\n').map((line) => line.trim()).find((line) => line && !/領収書|合計|税|登録/.test(line)) ??
    null;
  const amountMatch =
    text.match(/合計\s*[:：]?\s*[¥￥]?\s*([\d,]+)/) ??
    text.match(/[¥￥]\s*([\d,]+)/) ??
    text.match(/([\d,]+)\s*円/);
  const taxMatch = text.match(/(?:消費税|内税|税額)\s*(?:\([^)]+\))?\s*[:：]?\s*[¥￥]?\s*([\d,]+)/);
  const dateMatch = text.match(/(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})/);
  const item =
    text.match(/(?:品目|但し|品名)\s*[:：]?\s*([^\n]{1,40})/)?.[1] ??
    text.split('\n').map((line) => line.trim()).find((line) => /ペン|用紙|マウス|代|料/.test(line)) ??
    null;
  const registration = text.match(/T\d{13}/)?.[0] ?? null;
  const amountYen = amountMatch ? asYen(amountMatch[1]) : null;
  const vendorName = asText(vendor);
  const itemSummary = asText(item);
  return {
    vendorName,
    transactionDate: dateMatch
      ? `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`
      : null,
    amountYen,
    taxYen: taxMatch ? asYen(taxMatch[1]) : null,
    registrationNumber: registration,
    itemSummary,
    accountHint: hintAccount(itemSummary, vendorName),
  };
}

function hintAccount(item: string | null, vendor: string | null): string {
  const text = `${item ?? ''} ${vendor ?? ''}`;
  if (/消耗|マウス|文具|事務|ペン|用紙|ケーブル/.test(text)) return 'acc-supplies';
  return 'acc-supplies';
}

function fromParsed(parsed: Record<string, unknown> | null): ReceiptProposal {
  if (!parsed) return EMPTY;
  const vendorName = asText(parsed.vendorName);
  const itemSummary = asText(parsed.itemSummary);
  const registration = asText(parsed.registrationNumber);
  return {
    vendorName,
    transactionDate: asDate(parsed.transactionDate),
    amountYen: asYen(parsed.amountYen),
    taxYen: asYen(parsed.taxYen),
    registrationNumber: registration && /^T?\d{13}$/.test(registration.replace(/[-\s]/g, ''))
      ? registration.replace(/[-\s]/g, '').replace(/^(\d)/, 'T$1').replace(/^TT/, 'T')
      : registration,
    itemSummary,
    accountHint: hintAccount(itemSummary, vendorName),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function runVision(ai: Ai, bytes: Uint8Array, mimeType: string) {
  const dataUrl = `data:${mimeType || 'image/png'};base64,${bytesToBase64(bytes)}`;
  const input = {
    prompt: EXTRACT_PROMPT,
    image: dataUrl,
    max_tokens: 512,
    temperature: 0.1,
  };
  try {
    return await ai.run(VISION_MODEL, input);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/agree|license|acceptable use/i.test(message)) {
      await ai.run(VISION_MODEL, { prompt: 'agree' });
      return await ai.run(VISION_MODEL, input);
    }
    throw err;
  }
}

async function extractFromImage(ai: Ai, bytes: Uint8Array, mimeType: string): Promise<ReceiptProposal> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('image_too_large');
  }
  const result = await runVision(ai, bytes, mimeType);
  const text = modelText(result);
  const parsed = fromParsed(parseJsonObject(text));
  if (parsed.amountYen || parsed.vendorName || parsed.transactionDate) return parsed;
  return fromPlainText(text);
}

async function extractFromPdf(ai: Ai, bytes: Uint8Array, fileName: string): Promise<ReceiptProposal> {
  const converted = await ai.toMarkdown({
    name: fileName || 'receipt.pdf',
    blob: new Blob([bytes], { type: 'application/pdf' }),
  });
  const row = Array.isArray(converted) ? converted[0] : converted;
  const markdown =
    row && typeof row === 'object' && 'data' in row && typeof (row as { data?: unknown }).data === 'string'
      ? (row as { data: string }).data
      : '';
  if (!markdown.trim()) return EMPTY;

  const result = await ai.run(TEXT_MODEL, {
    messages: [
      { role: 'system', content: 'JSON だけを返す。無い項目は null。推測しない。' },
      { role: 'user', content: `${EXTRACT_PROMPT}\n\n本文:\n${markdown.slice(0, 8000)}` },
    ],
    max_tokens: 512,
    temperature: 0.1,
  });
  const text = modelText(result);
  const parsed = fromParsed(parseJsonObject(text));
  if (parsed.amountYen || parsed.vendorName || parsed.transactionDate) return parsed;
  const fromMd = fromPlainText(markdown);
  if (fromMd.amountYen || fromMd.vendorName) return fromMd;
  return fromPlainText(text);
}

async function persistProposal(
  db: D1Database,
  documentId: string,
  proposal: ReceiptProposal,
  provider: string,
  status: 'completed' | 'failed',
  resultJson: string,
): Promise<void> {
  const extractionRunId = crypto.randomUUID();
  const fields: { key: string; value: string | null }[] = [
    { key: 'vendorName', value: proposal.vendorName },
    { key: 'transactionDate', value: proposal.transactionDate },
    { key: 'amountYen', value: proposal.amountYen != null ? String(proposal.amountYen) : null },
    { key: 'taxYen', value: proposal.taxYen != null ? String(proposal.taxYen) : null },
    { key: 'registrationNumber', value: proposal.registrationNumber },
    { key: 'itemSummary', value: proposal.itemSummary },
    { key: 'accountId', value: proposal.accountHint },
  ];

  const statements = [
    db
      .prepare(
        `INSERT INTO extraction_runs (id, document_id, status, provider, result_json)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(extractionRunId, documentId, status, provider, resultJson),
    ...fields.map((field) =>
      db
        .prepare(
          `INSERT INTO proposals (id, document_id, extraction_run_id, field_key, proposed_value)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(document_id, field_key) DO UPDATE SET
             extraction_run_id = excluded.extraction_run_id,
             proposed_value = excluded.proposed_value`,
        )
        .bind(crypto.randomUUID(), documentId, extractionRunId, field.key, field.value),
    ),
    db
      .prepare(
        `UPDATE documents SET status = 'needs_review',
           vendor_name = ?, transaction_date = ?, amount_yen = ?, tax_yen = ?,
           registration_number = ?, item_summary = ?, updated_at = datetime('now')
         WHERE id = ? AND status != 'registered'`,
      )
      .bind(
        proposal.vendorName,
        proposal.transactionDate,
        proposal.amountYen,
        proposal.taxYen,
        proposal.registrationNumber,
        proposal.itemSummary,
        documentId,
      ),
  ];

  await db.batch(statements);
}

export async function processOcrJob(
  env: AppEnv['Bindings'],
  jobId: string,
  documentId: string,
): Promise<void> {
  await env.DB.prepare(
    `UPDATE jobs SET status = 'running', updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(jobId)
    .run();

  const doc = await env.DB.prepare(
    `SELECT id, status, r2_key, mime_type, file_name FROM documents WHERE id = ?`,
  )
    .bind(documentId)
    .first<{
      id: string;
      status: string;
      r2_key: string | null;
      mime_type: string | null;
      file_name: string | null;
    }>();

  if (!doc) {
    await env.DB.prepare(
      `UPDATE jobs SET status = 'failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`,
    )
      .bind('原本がありません', jobId)
      .run();
    return;
  }

  if (doc.status === 'registered') {
    await env.DB.prepare(
      `UPDATE jobs SET status = 'done', result_json = ?, updated_at = datetime('now') WHERE id = ?`,
    )
      .bind(JSON.stringify({ skipped: true, reason: 'already_registered' }), jobId)
      .run();
    return;
  }

  const existing = await env.DB.prepare(
    `SELECT id FROM extraction_runs WHERE document_id = ? AND status = 'completed' AND provider = 'workers-ai'`,
  )
    .bind(documentId)
    .first();
  if (existing && doc.status === 'needs_review') {
    await env.DB.prepare(
      `UPDATE jobs SET status = 'done', result_json = ?, updated_at = datetime('now') WHERE id = ?`,
    )
      .bind(JSON.stringify({ skipped: true, reason: 'already_extracted' }), jobId)
      .run();
    return;
  }

  let proposal = EMPTY;
  let ocrStatus: 'completed' | 'failed' = 'completed';
  let errorMessage: string | null = null;

  try {
    if (!doc.r2_key) throw new Error('missing_original');
    const obj = await env.BUCKET.get(doc.r2_key);
    if (!obj) throw new Error('missing_original');
    const bytes = new Uint8Array(await obj.arrayBuffer());
    const mime = doc.mime_type || obj.httpMetadata?.contentType || '';

    if (mime.includes('pdf') || (doc.file_name ?? '').toLowerCase().endsWith('.pdf')) {
      proposal = await extractFromPdf(env.AI, bytes, doc.file_name ?? 'receipt.pdf');
    } else if (mime.startsWith('image/') || mime === '' || mime === 'application/octet-stream') {
      const result = await runVision(env.AI, bytes, mime || 'image/png');
      const modelRaw = modelText(result);
      proposal = fromParsed(parseJsonObject(modelRaw));
      if (!proposal.amountYen && !proposal.vendorName && !proposal.transactionDate) {
        proposal = fromPlainText(modelRaw);
      }
    } else if (mime.startsWith('text/')) {
      const text = new TextDecoder().decode(bytes);
      proposal = fromParsed(parseJsonObject(text));
      if (!proposal.amountYen && !proposal.vendorName) {
        const result = await env.AI.run(TEXT_MODEL, {
          messages: [
            { role: 'system', content: 'JSON だけを返す。無い項目は null。推測しない。' },
            { role: 'user', content: `${EXTRACT_PROMPT}\n\n本文:\n${text.slice(0, 8000)}` },
          ],
          max_tokens: 512,
          temperature: 0.1,
        });
        proposal = fromParsed(parseJsonObject(modelText(result)));
      }
    } else {
      proposal = await extractFromImage(env.AI, bytes, mime);
    }
  } catch (err) {
    ocrStatus = 'failed';
    const code = err instanceof Error ? err.message : 'ocr_failed';
    errorMessage = code === 'image_too_large' ? '画像が大きいので手入力してください' : '読み取れませんでした';
    proposal = EMPTY;
  }

  await persistProposal(
    env.DB,
    documentId,
    proposal,
    'workers-ai',
    ocrStatus,
    JSON.stringify({
      vendorName: proposal.vendorName,
      transactionDate: proposal.transactionDate,
      amountYen: proposal.amountYen,
      taxYen: proposal.taxYen,
      registrationNumber: proposal.registrationNumber,
      itemSummary: proposal.itemSummary,
      accountHint: proposal.accountHint,
    }),
  );

  await env.DB.prepare(
    `UPDATE jobs SET status = ?, result_json = ?, error_message = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(
      ocrStatus === 'failed' ? 'failed' : 'done',
      JSON.stringify({ documentId, amountYen: proposal.amountYen }),
      errorMessage,
      jobId,
    )
    .run();
}

export function proposalsFromDocument(doc: {
  vendor_name?: string | null;
  transaction_date?: string | null;
  amount_yen?: number | null;
  tax_yen?: number | null;
  registration_number?: string | null;
  item_summary?: string | null;
}, accountHint = 'acc-supplies'): ReceiptProposal {
  return {
    vendorName: doc.vendor_name ?? null,
    transactionDate: doc.transaction_date ?? null,
    amountYen: doc.amount_yen ?? null,
    taxYen: doc.tax_yen ?? null,
    registrationNumber: doc.registration_number ?? null,
    itemSummary: doc.item_summary ?? null,
    accountHint,
  };
}
