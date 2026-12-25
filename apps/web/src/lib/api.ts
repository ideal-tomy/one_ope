const DEFAULT_PERIOD = 'per-2026-12';

export type TrialBalanceResponse = {
  periodId: string;
  lines: {
    code: string;
    name: string;
    netDebitYen: number;
    netCreditYen: number;
  }[];
  totalDebitYen: number;
  totalCreditYen: number;
  balanced: boolean;
};

export type StatementsResponse = {
  periodId: string;
  trialBalanced: boolean;
  balanceSheet: { code: string; name: string; netDebitYen: number; netCreditYen: number }[];
  profitAndLoss: { code: string; name: string; netDebitYen: number; netCreditYen: number }[];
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