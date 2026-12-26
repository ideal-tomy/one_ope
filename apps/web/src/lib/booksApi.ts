const DEFAULT_PERIOD = 'per-2026-12';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'include' });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

async function sendJson<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as T & { ok?: boolean; message?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || '処理に失敗しました');
  }
  return data;
}

export type AccountRow = {
  id: string;
  code: string;
  name: string;
  statementSection: string;
};

export function fetchAccounts() {
  return getJson<{ accounts: AccountRow[] }>('/api/ledger/accounts');
}

export type JournalEntry = {
  id: string;
  entry_date: string;
  status: string;
  memo: string | null;
};

export type JournalLine = {
  entry_id: string;
  line_no: number;
  debit_yen: number;
  credit_yen: number;
  description: string | null;
  account_id: string;
  code: string;
  name: string;
  document_id: string | null;
};

export function fetchJournalEntries(periodId = DEFAULT_PERIOD) {
  return getJson<{ periodId: string; entries: JournalEntry[]; lines: JournalLine[] }>(
    `/api/ledger/journal-entries?periodId=${periodId}`,
  );
}

export type GlLine = {
  entryId: string;
  entryDate: string;
  memo: string | null;
  status: string;
  debitYen: number;
  creditYen: number;
  description: string | null;
  documentId: string | null;
  balanceYen: number;
};

export type GeneralLedgerResponse = {
  periodId: string;
  account: AccountRow;
  openingDebitYen: number;
  openingCreditYen: number;
  periodDebitYen: number;
  periodCreditYen: number;
  closingBalanceYen: number;
  lines: GlLine[];
};

export function fetchGeneralLedger(accountId: string, periodId = DEFAULT_PERIOD) {
  return getJson<GeneralLedgerResponse>(
    `/api/ledger/general-ledger?periodId=${periodId}&accountId=${encodeURIComponent(accountId)}`,
  );
}

export function fetchSubsidiary(periodId = DEFAULT_PERIOD) {
  return getJson<{
    periodId: string;
    accounts: { accountId: string; code: string; name: string; balanceYen: number }[];
  }>(`/api/ledger/subsidiary?periodId=${periodId}`);
}

export type OfficerPayment = {
  id: string;
  targetMonth: string;
  grossYen: number;
  deductionYen: number;
  netYen: number;
  paidOn: string | null;
  transferYen: number | null;
  differenceYen: number | null;
  status: string;
  journalEntryId: string | null;
  note: string | null;
};

export function fetchOfficers(periodId = DEFAULT_PERIOD) {
  return getJson<{ periodId: string; payments: OfficerPayment[] }>(
    `/api/officers?periodId=${periodId}`,
  );
}

export function saveOfficer(input: {
  targetMonth: string;
  grossYen: number;
  deductionYen: number;
  paidOn?: string;
  transferYen?: number | null;
}) {
  return sendJson<{ ok: true; id: string; netYen: number }>('/api/officers', 'POST', input);
}

export function approveOfficer(paymentId: string) {
  return sendJson<{ ok: true; entryId: string | null }>(`/api/officers/${paymentId}/approve`, 'POST');
}

export type AssetRow = {
  id: string;
  name: string;
  acquiredOn: string;
  inServiceOn: string;
  costYen: number;
  usefulLifeYears: number;
  method: string;
  residualYen: number;
  openingBookYen: number;
  annualYen: number;
  evidenceNote: string | null;
  status: string;
  schedule: {
    id: string;
    months: number;
    amountYen: number;
    bookValueYen: number;
    status: string;
    journalEntryId: string | null;
  } | null;
};

export function fetchAssets(periodId = DEFAULT_PERIOD) {
  return getJson<{ periodId: string; assets: AssetRow[] }>(`/api/assets?periodId=${periodId}`);
}

export function saveAsset(input: {
  name: string;
  acquiredOn: string;
  inServiceOn: string;
  costYen: number;
  usefulLifeYears: number;
  annualYen: number;
}) {
  return sendJson<{ ok: true; id: string }>('/api/assets', 'POST', { ...input, method: 'straight_line' });
}

export function approveAsset(assetId: string) {
  return sendJson<{ ok: true; entryId: string | null; amountYen?: number }>(
    `/api/assets/${assetId}/approve`,
    'POST',
    { periodId: DEFAULT_PERIOD },
  );
}

export type CloseStatus = {
  periodId: string;
  label: string;
  isClosed: boolean;
  needsReviewCount: number;
  unmatchedYen: number;
  unmatchedCount: number;
  unapprovedOfficers: number;
  unapprovedDepreciation: number;
  trialBalanced: boolean;
  unmappedCount: number;
  canClose: boolean;
};

export function fetchCloseStatus(periodId = DEFAULT_PERIOD) {
  return getJson<CloseStatus>(`/api/close/status?periodId=${periodId}`);
}

export function closePeriod() {
  return sendJson<{ ok: true }>('/api/close', 'POST', { periodId: DEFAULT_PERIOD });
}

export function reopenPeriod(reason: string) {
  return sendJson<{ ok: true }>('/api/close/reopen', 'POST', {
    periodId: DEFAULT_PERIOD,
    reason,
  });
}

export const EXPENSE_ACCOUNT_FALLBACK: AccountRow[] = [
  { id: 'acc-supplies', code: '502', name: '消耗品費', statementSection: 'expense' },
  { id: 'acc-bank-fee', code: '512', name: '支払手数料', statementSection: 'expense' },
  { id: 'acc-travel', code: '504', name: '旅費交通費', statementSection: 'expense' },
  { id: 'acc-comm', code: '505', name: '通信費', statementSection: 'expense' },
  { id: 'acc-rent', code: '506', name: '地代家賃', statementSection: 'expense' },
  { id: 'acc-entertain', code: '507', name: '接待交際費', statementSection: 'expense' },
  { id: 'acc-utility', code: '508', name: '水道光熱費', statementSection: 'expense' },
  { id: 'acc-welfare', code: '503', name: '法定福利費', statementSection: 'expense' },
  { id: 'acc-tax', code: '510', name: '租税公課', statementSection: 'expense' },
  { id: 'acc-misc', code: '511', name: '雑費', statementSection: 'expense' },
];

export async function fetchExpenseAccounts() {
  try {
    const data = await fetchAccounts();
    const expenses = data.accounts.filter((row) => row.statementSection === 'expense');
    return expenses.length > 0 ? expenses : EXPENSE_ACCOUNT_FALLBACK;
  } catch {
    return EXPENSE_ACCOUNT_FALLBACK;
  }
}
