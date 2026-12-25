import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';
import type { StatementLine, Transaction } from '../../lib/types';
import { formatShortDate, formatYen } from '../../lib/format';
import {
  createMatch,
  fetchMatchCandidates,
  recordPayment,
} from '../../lib/statementApi';

type Tab = 'unmatched' | 'matched' | 'all';

export function P02Reconcile({ variant = 'a' }: { variant?: 'a' | 'b' }) {
  const navigate = useNavigate();
  const { state, syncStatementLinesFromApi, linkStatementToTransaction } = useDemo();
  const [tab, setTab] = useState<Tab>('unmatched');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [journalId, setJournalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void syncStatementLinesFromApi();
  }, [syncStatementLinesFromApi]);

  const lines = useMemo(() => {
    if (tab === 'unmatched') return state.statementLines.filter((l) => !l.matchedTransactionId);
    if (tab === 'matched') return state.statementLines.filter((l) => l.matchedTransactionId);
    return state.statementLines;
  }, [state.statementLines, tab]);

  const selected = state.statementLines.find((l) => l.id === selectedId) ?? lines[0];
  const tx = state.transactions.find((t) => t.id === 'tx-mouse' && t.status !== '請求済');
  const displayTx = tx?.status === '登録済み' || tx?.status === '要確認' ? tx : undefined;
  const diff =
    selected && displayTx ? Math.abs(selected.amountYen) - displayTx.amountYen : 0;

  useEffect(() => {
    if (!selected?.id || selected.id.startsWith('stmt-')) return;
    void (async () => {
      try {
        const data = await fetchMatchCandidates(selected.id);
        setJournalId(data.candidates[0]?.id ?? null);
      } catch {
        setJournalId(null);
      }
    })();
  }, [selected?.id]);

  const link = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      if (journalId && !selected.id.startsWith('stmt-')) {
        await createMatch({
          idempotencyKey: `match-${selected.id}-${journalId}`,
          statementLineId: selected.id,
          journalEntryId: journalId,
          allocatedYen: Math.abs(selected.amountYen),
        });
        await syncStatementLinesFromApi();
        setMessage('明細を仕訳に紐付けました。仕訳件数は増えていません。');
      } else {
        linkStatementToTransaction(selected.id, 'tx-mouse');
        setMessage('デモデータ上で紐付けました。');
      }
      if (variant === 'b') navigate('/pc/ledger');
    } catch {
      setMessage('紐付けに失敗しました。金額と候補を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const payFromBank = async () => {
    if (!selected || selected.amountYen >= 0) return;
    setBusy(true);
    try {
      await recordPayment({
        idempotencyKey: `pay-${selected.id}`,
        entryDate: selected.date,
        amountYen: Math.abs(selected.amountYen),
        memo: selected.vendor,
        statementLineId: selected.id.startsWith('stmt-') ? undefined : selected.id,
      });
      await syncStatementLinesFromApi();
      setMessage('支払仕訳を登録し、明細と紐付けました。');
    } catch {
      setMessage('支払仕訳の登録に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="page-title">明細照合{variant === 'b' ? '（B案）' : ''}</h2>
      <div className="muted" style={{ marginBottom: 8 }}>
        ideal　法人カード・普通預金（2026年12月）
      </div>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        <FilterChip
          label={`未照合 ${state.statementLines.filter((l) => !l.matchedTransactionId).length}`}
          active={tab === 'unmatched'}
          onClick={() => setTab('unmatched')}
        />
        <FilterChip
          label={`照合済み ${state.statementLines.filter((l) => l.matchedTransactionId).length}`}
          active={tab === 'matched'}
          onClick={() => setTab('matched')}
        />
        <FilterChip label="すべて" active={tab === 'all'} onClick={() => setTab('all')} />
      </div>

      {message && <p className="muted">{message}</p>}

      <div className={variant === 'b' ? 'panel stack-16' : 'pc-split'}>
        {variant !== 'b' && (
          <StatementTable
            lines={lines}
            selectedId={selected?.id}
            onSelect={(id) => setSelectedId(id)}
          />
        )}
        {selected && (
          <ReconcileDetail
            selected={selected}
            tx={displayTx}
            diff={diff}
            busy={busy}
            onLink={() => void link()}
            onPay={() => void payFromBank()}
          />
        )}
      </div>
      {variant === 'a' && (
        <p className="muted" style={{ marginTop: 8 }}>
          <Link to="/pc/reconcile-b">B案の比較画面へ</Link>
        </p>
      )}
    </>
  );
}

function StatementTable({
  lines,
  selectedId,
  onSelect,
}: {
  lines: StatementLine[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>日付</th>
          <th>取引先</th>
          <th className="amount-cell">金額</th>
          <th>状態</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr
            key={line.id}
            className={selectedId === line.id ? 'selected' : ''}
            onClick={() => onSelect(line.id)}
            style={{ cursor: 'pointer' }}
          >
            <td>{formatShortDate(line.date)}</td>
            <td>{line.vendor}</td>
            <td className="amount-cell">{formatYen(line.amountYen)}</td>
            <td>
              <StatusBadge label={line.matchedTransactionId ? '照合済み' : '未照合'} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`chip${active ? ' active' : ''}`} onClick={onClick}>
      {label}
    </button>
  );
}

function ReconcileDetail({
  selected,
  tx,
  diff,
  busy,
  onLink,
  onPay,
}: {
  selected: StatementLine;
  tx?: Transaction;
  diff: number;
  busy: boolean;
  onLink: () => void;
  onPay: () => void;
}) {
  const isBankOut = selected.amountYen < 0;

  return (
    <aside className="panel">
      <div className="muted">{isBankOut ? '銀行明細' : 'カード明細'}</div>
      {tx && !isBankOut && (
        <ReceiptPreview
          vendor={tx.vendor}
          date={tx.date}
          item={tx.item ?? 'ワイヤレスマウス'}
          amountYen={tx.amountYen}
        />
      )}
      <table className="data-table" style={{ marginTop: 16 }}>
        <thead>
          <tr>
            <th>項目</th>
            <th>明細</th>
            <th>登録済み</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>日付</td>
            <td>{formatShortDate(selected.date)}</td>
            <td>{tx ? formatShortDate(tx.date) : '—'}</td>
          </tr>
          <tr>
            <td>金額</td>
            <td>{formatYen(selected.amountYen)}</td>
            <td>{tx ? formatYen(tx.amountYen) : '—'}</td>
          </tr>
          <tr>
            <td>口座</td>
            <td>{selected.accountLabel}</td>
            <td>{tx?.paymentSource ?? '—'}</td>
          </tr>
        </tbody>
      </table>
      <p>
        差額 <strong>{formatYen(diff)}</strong>　追加計上 <strong>0円</strong>
      </p>
      {selected.unmatchedReason && (
        <p className="muted">メモ: {selected.unmatchedReason}</p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant="secondary" disabled>
          別の取引を選ぶ
        </Button>
        <Button variant="secondary" disabled={busy}>
          保留
        </Button>
        {!isBankOut && (
          <Button disabled={busy || !!selected.matchedTransactionId} onClick={onLink}>
            明細を紐付ける
          </Button>
        )}
        {isBankOut && (
          <Button disabled={busy || !!selected.matchedTransactionId} onClick={onPay}>
            引落を支払仕訳にする
          </Button>
        )}
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        取込時点では仕訳を作りません。紐付けは既存仕訳へのリンクだけです。
      </p>
    </aside>
  );
}