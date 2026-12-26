import type { DemoState } from './types';

export function createInitialState(): DemoState {
  return {
    companyName: 'ideal',
    periodLabel: '2026年',
    transactions: [],
    statementLines: [],
    ledgerLines: [],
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
