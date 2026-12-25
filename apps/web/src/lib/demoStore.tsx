import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  accountIdToName,
  accountNameToId,
  isBackendAvailable,
  patchReceiptCorrections,
  registerReceiptDocument,
  uploadReceipt,
  waitForReceiptOcr,
  type DocumentUploadResponse,
  type ReceiptProposal,
} from './receiptApi';
import { fetchStatementLines } from './statementApi';
import { createInitialState, createMouseReceiptDraft } from './seed';
import type {
  DemoState,
  LastRegistration,
  ReceiptDraft,
  ScenarioFlags,
  Transaction,
} from './types';

type DemoContextValue = {
  state: DemoState;
  resetDemo: () => void;
  setScenario: (patch: Partial<ScenarioFlags>) => void;
  updateActiveReceipt: (patch: Partial<ReceiptDraft>) => void;
  holdActiveReceipt: () => void;
  registerActiveReceipt: (override?: Partial<ReceiptDraft>) => Promise<void>;
  resumeHeldReceipt: (id: string) => void;
  markImportDone: () => void;
  linkStatementToTransaction: (statementId: string, transactionId: string) => void;
  startCapture: (unreadableAmount?: boolean) => void;
  ingestUploadResponse: (response: DocumentUploadResponse, previewUrl?: string) => void;
  uploadAndStart: (file: File) => Promise<void>;
  waitForActiveOcr: () => Promise<void>;
  syncStatementLinesFromApi: () => Promise<void>;
  pendingCount: number;
  unreconciledCount: number;
  nextPendingTransaction: Transaction | null;
};

const DemoContext = createContext<DemoContextValue | null>(null);

function pendingTransactions(transactions: Transaction[]) {
  return transactions.filter((t) => t.status === '要確認');
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function draftFromProposal(
  documentId: string,
  proposals: ReceiptProposal,
  previewUrl: string | undefined,
  status: string,
): ReceiptDraft {
  const amountYen = proposals.amountYen ?? 0;
  return {
    id: documentId,
    documentId,
    idempotencyKey: `doc-${documentId}`,
    date: proposals.transactionDate || todayIso(),
    vendor: proposals.vendorName || '',
    amountYen,
    item: proposals.itemSummary || '',
    usage: '仕事用',
    paymentSource: '法人カード',
    account: accountIdToName(proposals.accountHint),
    unreadableAmount: !proposals.amountYen,
    registrationNumber: proposals.registrationNumber ?? undefined,
    previewUrl,
    ocrStatus: status,
  };
}

function draftFromUpload(res: DocumentUploadResponse, previewUrl?: string): ReceiptDraft {
  return draftFromProposal(res.documentId, res.proposals, previewUrl, res.status);
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => createInitialState());
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const resetDemo = useCallback(() => {
    setState(createInitialState());
  }, []);

  const setScenario = useCallback((patch: Partial<ScenarioFlags>) => {
    setState((prev) => ({
      ...prev,
      scenarios: { ...prev.scenarios, ...patch },
    }));
  }, []);

  const updateActiveReceipt = useCallback((patch: Partial<ReceiptDraft>) => {
    setState((prev) => {
      if (!prev.activeReceipt) return prev;
      return {
        ...prev,
        activeReceipt: { ...prev.activeReceipt, ...patch },
      };
    });
  }, []);

  const holdActiveReceipt = useCallback(() => {
    setState((prev) => {
      if (!prev.activeReceipt) return prev;
      return {
        ...prev,
        heldReceipts: [...prev.heldReceipts, prev.activeReceipt],
        activeReceipt: null,
      };
    });
  }, []);

  const applyLocalRegistration = useCallback((draft: ReceiptDraft, journalEntryId?: string) => {
    setState((prev) => {
      const lastRegistration: LastRegistration = {
        vendor: draft.vendor,
        amountYen: draft.amountYen,
        paymentSource: draft.paymentSource,
        account: draft.account,
        journalEntryId,
      };

      const transactions = prev.transactions.map((tx) =>
        tx.id === 'tx-mouse'
          ? {
              ...tx,
              status: '登録済み' as const,
              vendor: draft.vendor,
              amountYen: draft.amountYen,
              account: draft.account,
              item: draft.item,
              paymentSource: draft.paymentSource,
              hasReceipt: true,
              date: draft.date,
            }
          : tx,
      );

      const ledgerLines = [
        ...prev.ledgerLines.filter((line) => line.id !== 'led-mouse'),
        {
          id: 'led-mouse',
          date: draft.date,
          summary: `${draft.item}購入`,
          vendor: draft.vendor,
          counterAccount: '未払金',
          debitYen: draft.amountYen,
          creditYen: 0,
          balanceYen: draft.amountYen,
          account: draft.account,
          transactionId: 'tx-mouse',
          hasReceipt: true,
        },
      ];

      return {
        ...prev,
        transactions,
        ledgerLines,
        activeReceipt: null,
        heldReceipts: prev.heldReceipts.filter((r) => r.id !== draft.id),
        lastRegistration,
      };
    });
  }, []);

  const registerActiveReceipt = useCallback(async (override?: Partial<ReceiptDraft>) => {
    const base = stateRef.current.activeReceipt;
    if (!base) return;
    const draft = { ...base, ...override };

    const corrections = {
      vendorName: draft.vendor,
      transactionDate: draft.date,
      amountYen: String(draft.amountYen),
      itemSummary: draft.item,
      accountName: draft.account,
      accountId: accountNameToId(draft.account),
    };

    if (draft.documentId && (await isBackendAvailable())) {
      await patchReceiptCorrections(draft.documentId, corrections);
      const result = await registerReceiptDocument(
        draft.documentId,
        draft.idempotencyKey ?? `doc-${draft.documentId}`,
        corrections,
      );
      applyLocalRegistration(draft, result.entryId);
      return;
    }

    applyLocalRegistration(draft);
  }, [applyLocalRegistration]);

  const resumeHeldReceipt = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.heldReceipts.find((r) => r.id === id);
      if (!target) return prev;
      return {
        ...prev,
        activeReceipt: target,
        heldReceipts: prev.heldReceipts.filter((r) => r.id !== id),
      };
    });
  }, []);

  const markImportDone = useCallback(() => {
    setState((prev) => ({ ...prev, importedBatchPending: false }));
  }, []);

  const startCapture = useCallback((unreadableAmount = false) => {
    setState((prev) => ({
      ...prev,
      activeReceipt: createMouseReceiptDraft(unreadableAmount),
    }));
  }, []);

  const ingestUploadResponse = useCallback(
    (response: DocumentUploadResponse, previewUrl?: string) => {
      setState((prev) => ({
        ...prev,
        activeReceipt: draftFromUpload(response, previewUrl),
      }));
    },
    [],
  );

  const uploadAndStart = useCallback(async (file: File) => {
    const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
    const response = await uploadReceipt(file);
    setState((prev) => ({
      ...prev,
      activeReceipt: draftFromUpload(response, previewUrl),
    }));
  }, []);

  const waitForActiveOcr = useCallback(async () => {
    const current = stateRef.current.activeReceipt;
    if (!current?.documentId) return;
    if (current.ocrStatus && current.ocrStatus !== 'processing') return;
    const detail = await waitForReceiptOcr(current.documentId);
    const status = detail.status === 'processing' ? 'needs_review' : detail.status;
    setState((prev) => {
      if (!prev.activeReceipt || prev.activeReceipt.documentId !== current.documentId) return prev;
      return {
        ...prev,
        activeReceipt: {
          ...draftFromProposal(
            current.documentId!,
            detail.proposals,
            prev.activeReceipt.previewUrl,
            status,
          ),
          usage: prev.activeReceipt.usage,
          paymentSource: prev.activeReceipt.paymentSource,
        },
      };
    });
  }, []);

  const syncStatementLinesFromApi = useCallback(async () => {
    if (!(await isBackendAvailable())) return;
    const lines = await fetchStatementLines();
    if (lines.length === 0) return;
    setState((prev) => ({
      ...prev,
      statementLines: lines.map((row) => ({
        id: row.id,
        date: row.transaction_date,
        vendor: row.vendor_name,
        amountYen: row.amount_yen,
        accountLabel: row.bank_label,
        matchedTransactionId: row.status === 'matched' ? 'matched-api' : null,
        apiStatus: row.status,
        unmatchedReason: row.unmatched_reason,
      })),
    }));
  }, []);

  const linkStatementToTransaction = useCallback(
    (statementId: string, transactionId: string) => {
      setState((prev) => ({
        ...prev,
        statementLines: prev.statementLines.map((line) =>
          line.id === statementId ? { ...line, matchedTransactionId: transactionId } : line,
        ),
      }));
    },
    [],
  );

  const pending = pendingTransactions(state.transactions);
  const unreconciled = state.statementLines.filter((line) => !line.matchedTransactionId);

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      resetDemo,
      setScenario,
      updateActiveReceipt,
      holdActiveReceipt,
      registerActiveReceipt,
      resumeHeldReceipt,
      markImportDone,
      linkStatementToTransaction,
      startCapture,
      ingestUploadResponse,
      uploadAndStart,
      waitForActiveOcr,
      syncStatementLinesFromApi,
      pendingCount: pending.length,
      unreconciledCount: unreconciled.length,
      nextPendingTransaction: pending[0] ?? null,
    }),
    [
      state,
      resetDemo,
      setScenario,
      updateActiveReceipt,
      holdActiveReceipt,
      registerActiveReceipt,
      resumeHeldReceipt,
      markImportDone,
      linkStatementToTransaction,
      startCapture,
      ingestUploadResponse,
      uploadAndStart,
      waitForActiveOcr,
      syncStatementLinesFromApi,
      pending,
      unreconciled,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used within DemoProvider');
  return ctx;
}