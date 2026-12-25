export type ImportPreview = {
  ok: boolean;
  fileName: string;
  contentSha256: string;
  encoding: string;
  bankAccountId: string;
  headers: string[];
  suggestedMap: Record<string, unknown>;
  columnMap: Record<string, unknown>;
  previewRows: { rowNo: number; date: string; vendor: string; amountYen: number }[];
  allRows: { rowNo: number; date: string; vendor: string; amountYen: number }[];
  excluded: { rowNo: number; reason: string }[];
  counts: { total: number; new: number; skippedDuplicate: number };
};

export type ApiStatementLine = {
  id: string;
  transaction_date: string;
  vendor_name: string;
  amount_yen: number;
  status: string;
  unmatched_reason: string | null;
  bank_label: string;
};

export async function previewImport(file: File, bankAccountId: string) {
  const form = new FormData();
  form.append('file', file);
  form.append('bankAccountId', bankAccountId);
  const res = await fetch('/api/imports/preview', { method: 'POST', credentials: 'include', body: form });
  if (!res.ok) throw new Error('プレビューに失敗しました');
  return res.json() as Promise<ImportPreview>;
}

export async function confirmImport(payload: {
  idempotencyKey: string;
  contentSha256: string;
  fileName: string;
  encoding: string;
  bankAccountId: string;
  columnMap: Record<string, unknown>;
  rows: ImportPreview['previewRows'];
  excluded: ImportPreview['excluded'];
  allRows: ImportPreview['previewRows'];
}) {
  const res = await fetch('/api/imports/confirm', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: payload.idempotencyKey,
      contentSha256: payload.contentSha256,
      fileName: payload.fileName,
      encoding: payload.encoding,
      bankAccountId: payload.bankAccountId,
      columnMap: payload.columnMap,
      rows: payload.allRows,
      excluded: payload.excluded,
    }),
  });
  if (!res.ok) throw new Error('取込に失敗しました');
  return res.json() as Promise<{ ok: boolean; importedCount: number; skippedCount: number }>;
}

export async function fetchStatementLines(status?: 'unmatched' | 'matched') {
  const q = status ? `?status=${status}` : '';
  const res = await fetch(`/api/reconcile/statement-lines${q}`, { credentials: 'include' });
  if (!res.ok) throw new Error('明細の取得に失敗しました');
  const body = await res.json();
  return (body.lines ?? []) as ApiStatementLine[];
}

export async function fetchMatchCandidates(statementLineId: string) {
  const res = await fetch(
    `/api/reconcile/candidates?statementLineId=${encodeURIComponent(statementLineId)}`,
    { credentials: 'include' },
  );
  if (!res.ok) throw new Error('候補の取得に失敗しました');
  return res.json() as Promise<{
    candidates: { id: string; entry_date: string; memo: string | null }[];
    amountYen: number;
    vendorName: string;
  }>;
}

export async function createMatch(input: {
  idempotencyKey: string;
  statementLineId: string;
  journalEntryId: string;
  allocatedYen: number;
  note?: string;
}) {
  const res = await fetch('/api/reconcile/matches', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error('紐付けに失敗しました');
  return res.json();
}

export async function recordPayment(input: {
  idempotencyKey: string;
  entryDate: string;
  amountYen: number;
  memo?: string;
  statementLineId?: string;
}) {
  const res = await fetch('/api/reconcile/record-payment', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error('支払仕訳の登録に失敗しました');
  return res.json();
}