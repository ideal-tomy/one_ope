export type TransactionStatus = '要確認' | '入金済' | '請求済' | '登録済み';

export type TransactionKind = 'expense' | 'income' | 'invoice';

export type UsageKind = '仕事用' | '私用' | '両方';

export type ReceiptDraft = {
  id: string;
  date: string;
  vendor: string;
  amountYen: number;
  item: string;
  usage: UsageKind;
  paymentSource: string;
  account: string;
  unreadableAmount: boolean;
  documentId?: string;
  previewUrl?: string;
  idempotencyKey?: string;
  registrationNumber?: string;
  ocrStatus?: 'processing' | 'needs_review' | 'registered' | string;
};

export type LastRegistration = {
  vendor: string;
  amountYen: number;
  paymentSource: string;
  account: string;
  journalEntryId?: string;
};

export type Transaction = {
  id: string;
  date: string;
  vendor: string;
  amountYen: number;
  status: TransactionStatus;
  kind: TransactionKind;
  account?: string;
  item?: string;
  paymentSource?: string;
  hasReceipt: boolean;
};

export type StatementLine = {
  id: string;
  date: string;
  vendor: string;
  amountYen: number;
  accountLabel: string;
  matchedTransactionId: string | null;
  apiStatus?: string;
  journalEntryId?: string | null;
  unmatchedReason?: string | null;
};

export type LedgerLine = {
  id: string;
  date: string;
  summary: string;
  vendor: string;
  counterAccount: string;
  debitYen: number;
  creditYen: number;
  balanceYen: number;
  account: string;
  transactionId: string;
  hasReceipt: boolean;
};

export type ScenarioFlags = {
  networkFailure: boolean;
  emptyHome: boolean;
  longVendorName: boolean;
  showKeyboardOnM05: boolean;
};

export type DemoState = {
  companyName: string;
  periodLabel: string;
  transactions: Transaction[];
  statementLines: StatementLine[];
  ledgerLines: LedgerLine[];
  heldReceipts: ReceiptDraft[];
  activeReceipt: ReceiptDraft | null;
  lastRegistration: LastRegistration | null;
  importedBatchPending: boolean;
  scenarios: ScenarioFlags;
};