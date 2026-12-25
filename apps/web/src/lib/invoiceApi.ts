export type InvoiceSummary = {
  id: string;
  customer_name: string;
  sales_date: string | null;
  invoice_date: string | null;
  due_date: string | null;
  status: string;
  issue_version: number;
  sales_journal_entry_id: string | null;
  total_yen: number;
};

export async function fetchInvoices() {
  const res = await fetch('/api/invoices', { credentials: 'include' });
  if (!res.ok) throw new Error('請求一覧の取得に失敗しました');
  const body = await res.json();
  return (body.invoices ?? []) as InvoiceSummary[];
}

export async function createInvoice(payload: {
  customerName: string;
  salesDate: string;
  invoiceDate: string;
  dueDate: string;
  bankAccountId: string;
  lines: { description: string; amountYen: number; taxYen?: number }[];
}) {
  const res = await fetch('/api/invoices', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('請求の作成に失敗しました');
  return res.json() as Promise<{ ok: boolean; invoiceId: string }>;
}

export async function issueInvoice(invoiceId: string, idempotencyKey: string) {
  const res = await fetch(`/api/invoices/${invoiceId}/issue`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idempotencyKey }),
  });
  if (!res.ok) throw new Error('請求書の発行に失敗しました');
  return res.json();
}

export async function recognizeSales(invoiceId: string, idempotencyKey: string, entryDate: string) {
  const res = await fetch(`/api/invoices/${invoiceId}/recognize-sales`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idempotencyKey, entryDate }),
  });
  if (!res.ok) throw new Error('売上計上に失敗しました');
  return res.json() as Promise<{ ok: boolean; entryId?: string; totalYen?: number }>;
}

export async function receivePayment(
  invoiceId: string,
  input: {
    idempotencyKey: string;
    receivedDate: string;
    amountYen: number;
    feeYen?: number;
  },
) {
  const res = await fetch(`/api/invoices/${invoiceId}/receive-payment`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error('入金登録に失敗しました');
  return res.json();
}