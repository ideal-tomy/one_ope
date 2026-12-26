const DEFAULT_PERIOD = 'per-2026-12';

export type StatementLine = {
  accountId: string;
  code: string;
  name: string;
  statementSection: string;
  netDebitYen: number;
  netCreditYen: number;
};

export type TrialBalanceResponse = {
  periodId: string;
  lines: StatementLine[];
  totalDebitYen: number;
  totalCreditYen: number;
  balanced: boolean;
};

export type StatementsResponse = {
  periodId: string;
  trialBalanced: boolean;
  pretaxProfitYen: number;
  revenueYen: number;
  expenseYen: number;
  balanceSheet: StatementLine[];
  profitAndLoss: StatementLine[];
};

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'include' });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

export function fetchTrialBalance(periodId = DEFAULT_PERIOD) {
  return getJson<TrialBalanceResponse>(`/api/ledger/trial-balance?periodId=${periodId}`);
}

export function fetchStatements(periodId = DEFAULT_PERIOD) {
  return getJson<StatementsResponse>(`/api/ledger/statements?periodId=${periodId}`);
}

export type ExpenseRow = {
  id: string;
  status: string;
  source: string;
  vendorName: string | null;
  transactionDate: string | null;
  amountYen: number;
  itemSummary: string | null;
  fileName: string | null;
  mimeType: string | null;
  hasOriginal: boolean;
  journalEntryId: string | null;
  accountName: string | null;
  fileUrl: string;
};

export function fetchExpenses(status = 'registered') {
  return getJson<{ expenses: ExpenseRow[] }>(`/api/ledger/expenses?status=${status}`);
}

export function fetchHealth() {
  return getJson<{ ok: boolean; companyName: string | null; db: boolean }>('/api/health');
}

export async function postSampleJournal(idempotencyKey: string) {
  const res = await fetch('/api/ledger/journal-entries', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey,
      periodId: DEFAULT_PERIOD,
      entryDate: '2026-12-15',
      memo: 'マウス購入（工程01確認）',
      lines: [
        { accountId: 'acc-supplies', debitYen: 4400, creditYen: 0, description: '消耗品費' },
        { accountId: 'acc-ap', debitYen: 0, creditYen: 4400, description: '未払金' },
      ],
    }),
  });
  return res.json();
}