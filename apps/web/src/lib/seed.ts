import fixture from '../data/ideal-december.json';
import type { DemoState, LedgerLine, ReceiptDraft, StatementLine, Transaction } from './types';

export function createMouseReceiptDraft(unreadableAmount = false): ReceiptDraft {
  return {
    id: 'draft-mouse',
    date: '2026-12-12',
    vendor: 'デジタル商事',
    amountYen: 4400,
    item: 'ワイヤレスマウス',
    usage: '仕事用',
    paymentSource: '法人カード',
    account: '消耗品費',
    unreadableAmount,
    registrationNumber: 'T1234567890123',
  };
}

export function createInitialState(): DemoState {
  return {
    companyName: fixture.companyName,
    periodLabel: fixture.periodLabel,
    transactions: fixture.recentTransactions as Transaction[],
    statementLines: fixture.statementLines as StatementLine[],
    ledgerLines: fixture.ledgerLines as LedgerLine[],
    heldReceipts: [],
    activeReceipt: null,
    lastRegistration: null,
    importedBatchPending: false,
    scenarios: {
      networkFailure: false,
      emptyHome: false,
      longVendorName: false,
      showKeyboardOnM05: false,
    },
  };
}