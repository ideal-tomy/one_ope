export type DocumentUploadResponse = {
  ok: boolean;
  documentId: string;
  status: string;
  proposals: {
    vendorName: string;
    transactionDate: string;
    amountYen: number;
    taxYen: number;
    registrationNumber: string;
    itemSummary: string;
    accountHint: string;
  };
};

const ACCOUNT_IDS: Record<string, string> = {
  消耗品費: 'acc-supplies',
  備品費: 'acc-supplies',
  事務用品費: 'acc-supplies',
};

export function accountNameToId(name: string) {
  return ACCOUNT_IDS[name] ?? 'acc-supplies';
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
    throw new Error('登録に失敗しました');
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