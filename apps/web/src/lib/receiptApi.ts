export type ReceiptProposal = {
  vendorName: string | null;
  transactionDate: string | null;
  amountYen: number | null;
  taxYen: number | null;
  registrationNumber: string | null;
  itemSummary: string | null;
  accountHint: string;
};

export type DocumentUploadResponse = {
  ok: boolean;
  duplicate?: boolean;
  documentId: string;
  jobId?: string;
  status: string;
  proposals: ReceiptProposal;
};

export type DocumentDetailResponse = {
  document: {
    id: string;
    status: string;
    vendor_name: string | null;
    transaction_date: string | null;
    amount_yen: number | null;
    item_summary: string | null;
    registration_number: string | null;
  };
  status: string;
  proposals: ReceiptProposal;
};

const ACCOUNT_IDS: Record<string, string> = {
  消耗品費: 'acc-supplies',
  支払手数料: 'acc-bank-fee',
  役員報酬: 'acc-officer',
  法定福利費: 'acc-welfare',
  旅費交通費: 'acc-travel',
  通信費: 'acc-comm',
  地代家賃: 'acc-rent',
  接待交際費: 'acc-entertain',
  水道光熱費: 'acc-utility',
  減価償却費: 'acc-dep',
  租税公課: 'acc-tax',
  雑費: 'acc-misc',
};

const ACCOUNT_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(ACCOUNT_IDS).map(([name, id]) => [id, name]),
);

export function accountNameToId(name: string) {
  return ACCOUNT_IDS[name] ?? 'acc-supplies';
}

export function accountIdToName(id: string | null | undefined) {
  if (!id) return '消耗品費';
  return ACCOUNT_NAMES[id] ?? '消耗品費';
}

export async function uploadReceipt(file: File): Promise<DocumentUploadResponse> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/documents', {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (!res.ok) {
    throw new Error('領収書の送信に失敗しました');
  }
  return res.json() as Promise<DocumentUploadResponse>;
}

export async function fetchReceiptDocument(documentId: string): Promise<DocumentDetailResponse> {
  const res = await fetch(`/api/documents/${documentId}`, { credentials: 'include' });
  if (!res.ok) {
    throw new Error('読取結果を取得できません');
  }
  return res.json() as Promise<DocumentDetailResponse>;
}

export async function waitForReceiptOcr(documentId: string, tries = 40): Promise<DocumentDetailResponse> {
  for (let i = 0; i < tries; i += 1) {
    const detail = await fetchReceiptDocument(documentId);
    if (detail.status !== 'processing') {
      return detail;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return fetchReceiptDocument(documentId);
}

export async function patchReceiptCorrections(
  documentId: string,
  corrections: Record<string, string>,
) {
  const res = await fetch(`/api/documents/${documentId}/corrections`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corrections),
  });
  if (!res.ok) {
    throw new Error('内容の保存に失敗しました');
  }
}

export async function registerManualExpense(input: {
  transactionDate: string;
  vendorName: string;
  amountYen: number;
  accountName: string;
  itemSummary?: string;
}) {
  const res = await fetch('/api/documents/manual', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transactionDate: input.transactionDate,
      vendorName: input.vendorName,
      amountYen: input.amountYen,
      accountId: accountNameToId(input.accountName),
      itemSummary: input.itemSummary ?? '経費',
      idempotencyKey: `manual-${input.transactionDate}-${input.amountYen}-${Date.now()}`,
    }),
  });
  const body = await res.json();
  if (!res.ok || !body.ok) {
    throw new Error(body.message || '登録に失敗しました');
  }
  return body as { ok: true; documentId: string; entryId: string; amountYen: number };
}

export async function registerReceiptDocument(
  documentId: string,
  idempotencyKey: string,
  corrections: Record<string, string>,
) {
  const res = await fetch(`/api/documents/${documentId}/register`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      corrections: {
        ...corrections,
        accountId: corrections.accountId ?? accountNameToId(corrections.accountName ?? '消耗品費'),
      },
    }),
  });
  const body = await res.json();
  if (!res.ok || !body.ok) {
    throw new Error(body.message || '登録に失敗しました');
  }
  return body as { ok: true; entryId: string; amountYen: number; duplicate?: boolean };
}

export async function isBackendAvailable() {
  try {
    const res = await fetch('/api/health');
    return res.ok;
  } catch {
    return false;
  }
}
