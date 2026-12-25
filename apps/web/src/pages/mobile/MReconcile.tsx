import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';
import {
  createMatch,
  fetchMatchCandidates,
  recordPayment,
} from '../../lib/statementApi';
import type { StatementLine } from '../../lib/types';

export function MReconcile() {
  const { state, syncStatementLinesFromApi, linkStatementToTransaction } = useDemo();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [journalId, setJournalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void syncStatementLinesFromApi();
  }, [syncStatementLinesFromApi]);

  const lines = useMemo(
    () => state.statementLines.filter((line) => !line.matchedTransactionId),
    [state.statementLines],
  );
  const selected = lines.find((line) => line.id === selectedId) ?? lines[0] ?? null;

  useEffect(() => {
    if (!selected?.id || selected.id.startsWith('stmt-')) {
      setJournalId(null);
      return;
    }
    void (async () => {
      try {
        const data = await fetchMatchCandidates(selected.id);
        setJournalId(data.candidates[0]?.id ?? null);
      } catch {
        setJournalId(null);
      }
    })();
  }, [selected?.id]);

  const link = async (line: StatementLine) => {
    setBusy(true);
    setMessage(null);
    try {
      if (journalId && !line.id.startsWith('stmt-')) {
        await createMatch({
          idempotencyKey: `match-${line.id}-${journalId}`,
          statementLineId: line.id,
          journalEntryId: journalId,
          allocatedYen: Math.abs(line.amountYen),
        });
        await syncStatementLinesFromApi();
        setMessage('明細を仕訳に紐付けました。仕訳件数は増えていません。');
      } else {
        linkStatementToTransaction(line.id, 'tx-mouse');
        setMessage('デモデータ上で紐付けました。仕訳件数は増えていません。');
      }
    } catch {
      setMessage('紐付けに失敗しました。金額と候補を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const payFromBank = async (line: StatementLine) => {
    setBusy(true);
    setMessage(null);
    try {
      await recordPayment({
        idempotencyKey: `pay-${line.id}`,
        entryDate: line.date,
        amountYen: Math.abs(line.amountYen),
        memo: line.vendor,
        statementLineId: line.id.startsWith('stmt-') ? undefined : line.id,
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
      <p className="muted">未照合 {lines.length}件。取込だけでは増えません。</p>
      {message && <p>{message}</p>}

      {lines.length === 0 ? (
        <p className="muted">未照合の明細はありません。</p>
      ) : (
        lines.map((line) => (
          <button
            key={line.id}
            type="button"
            className={`mobile-list-row${selected?.id === line.id ? ' selected' : ''}`}
            onClick={() => setSelectedId(line.id)}
          >
            <span>
              <strong>{line.vendor}</strong>
              <div className="tx-row-meta">
                {formatShortDate(line.date)}　{line.accountLabel}
              </div>
            </span>
            <span>
              <div className="amount-inline">{formatYen(line.amountYen)}</div>
              <StatusBadge label="未照合" />
            </span>
          </button>
        ))
      )}

      {selected && (
        <section className="panel stack-8" style={{ marginTop: 16 }}>
          <div className="muted">{selected.amountYen < 0 ? '銀行明細' : 'カード明細'}</div>
          <div>
            {formatShortDate(selected.date)} {selected.vendor}
          </div>
          <div className="amount-inline">{formatYen(selected.amountYen)}</div>
          <div className="muted">{selected.accountLabel}</div>
          {selected.amountYen < 0 ? (
            <Button fullWidth disabled={busy} onClick={() => void payFromBank(selected)}>
              引落を支払仕訳にする
            </Button>
          ) : (
            <Button fullWidth disabled={busy} onClick={() => void link(selected)}>
              明細を紐付ける
            </Button>
          )}
        </section>
      )}
    </>
  );
}
