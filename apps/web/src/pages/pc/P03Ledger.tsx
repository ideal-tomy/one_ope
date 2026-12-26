import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchExpenses, fetchTrialBalance, type ExpenseRow, type TrialBalanceResponse } from '../../lib/api';
import {
  fetchAccounts,
  fetchGeneralLedger,
  fetchJournalEntries,
  fetchSubsidiary,
  type AccountRow,
  type GeneralLedgerResponse,
  type JournalEntry,
  type JournalLine,
} from '../../lib/booksApi';
import { fetchOriginalBlob } from '../../lib/collectApi';
import { formatListDate, formatYen, journalTitle } from '../../lib/format';

type View = 'expenses' | 'journal' | 'gl';

export function P03Ledger() {
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) || 'expenses';
  const accountId = params.get('accountId') || '';
  const [error, setError] = useState<string | null>(null);

  const setView = (next: View, extra?: Record<string, string>) => {
    const nextParams = new URLSearchParams();
    nextParams.set('view', next);
    if (extra) {
      for (const [key, value] of Object.entries(extra)) nextParams.set(key, value);
    }
    setParams(nextParams);
  };

  return (
    <>
      <h2 className="page-title">帳簿</h2>
      <p className="muted" style={{ marginBottom: 16 }}>
        <Link to="/pc/statements">試算表・決算帳票</Link>
      </p>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        <button type="button" className={`chip${view === 'expenses' ? ' active' : ''}`} onClick={() => setView('expenses')}>
          経費
        </button>
        <button type="button" className={`chip${view === 'journal' ? ' active' : ''}`} onClick={() => setView('journal')}>
          仕訳帳
        </button>
        <button type="button" className={`chip${view === 'gl' ? ' active' : ''}`} onClick={() => setView('gl')}>
          元帳
        </button>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {view === 'expenses' && <ExpensePane onError={setError} />}
      {view === 'journal' && <JournalPane onError={setError} />}
      {view === 'gl' && (
        <GlPane
          accountId={accountId}
          onSelect={(id) => setView('gl', { accountId: id })}
          onError={setError}
        />
      )}
    </>
  );
}

function ExpensePane({ onError }: { onError: (message: string | null) => void }) {
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ mime: string; url: string } | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0] ?? null;

  useEffect(() => {
    void Promise.all([fetchExpenses(), fetchAccounts()])
      .then(([data, acc]) => {
        setRows(data.expenses);
        setSelectedId(data.expenses[0]?.id ?? null);
        setAccounts(acc.accounts);
      })
      .catch(() => onError('帳簿を読めませんでした。'));
  }, [onError]);

  useEffect(() => {
    if (!selected?.hasOriginal) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    void fetchOriginalBlob(selected.id)
      .then((next) => {
        if (cancelled) {
          URL.revokeObjectURL(next.url);
          return;
        }
        setPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) onError('原本を開けませんでした。');
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.hasOriginal, onError]);

  return (
    <>
      <p className="muted">科目</p>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        {accounts.map((account) => (
          <Link key={account.id} to={`/pc/ledger?view=gl&accountId=${account.id}`} className="chip">
            {account.name}
          </Link>
        ))}
      </div>
      <div className="pc-split">
        <table className="data-table">
          <thead>
            <tr>
              <th>日付</th>
              <th>取引先</th>
              <th>科目</th>
              <th className="amount-cell">金額</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={selected?.id === row.id ? 'selected' : ''}
                onClick={() => setSelectedId(row.id)}
                style={{ cursor: 'pointer' }}
              >
                <td>{row.transactionDate ? formatListDate(row.transactionDate) : '—'}</td>
                <td>{row.vendorName || '取引先未入力'}</td>
                <td>{row.accountName ?? '消耗品費'}</td>
                <td className="amount-cell">{formatYen(row.amountYen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <aside className="panel">
          <div className="muted">原本</div>
          {preview && preview.mime.startsWith('image/') ? (
            <img src={preview.url} alt="原本" className="capture-preview-image compact" />
          ) : (
            <p>{selected ? '原本を表示します。' : '登録済みの経費はありません。'}</p>
          )}
          {selected && (
            <>
              <p>取引先：{selected.vendorName || '取引先未入力'}</p>
              <p className="muted">{selected.itemSummary || selected.accountName}</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

function JournalPane({ onError }: { onError: (message: string | null) => void }) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [lines, setLines] = useState<JournalLine[]>([]);

  useEffect(() => {
    void fetchJournalEntries()
      .then((data) => {
        setEntries(data.entries);
        setLines(data.lines);
      })
      .catch(() => onError('仕訳帳を読めませんでした。'));
  }, [onError]);

  const byEntry = useMemo(() => {
    const map = new Map<string, JournalLine[]>();
    for (const line of lines) {
      const list = map.get(line.entry_id) ?? [];
      list.push(line);
      map.set(line.entry_id, list);
    }
    return map;
  }, [lines]);

  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>日付</th>
          <th>摘要</th>
          <th>科目</th>
          <th className="amount-cell">借方</th>
          <th className="amount-cell">貸方</th>
          <th>原本</th>
        </tr>
      </thead>
      <tbody>
        {entries.flatMap((entry) =>
          (byEntry.get(entry.id) ?? []).map((line, index) => (
            <tr key={`${entry.id}-${line.line_no}`}>
              <td>{index === 0 ? formatListDate(entry.entry_date) : ''}</td>
              <td>{index === 0 ? journalTitle(entry.memo, line.description || '—') : ''}</td>
              <td>
                <Link to={`/pc/ledger?view=gl&accountId=${line.account_id}`}>{line.name}</Link>
              </td>
              <td className="amount-cell">{line.debit_yen ? formatYen(line.debit_yen) : ''}</td>
              <td className="amount-cell">{line.credit_yen ? formatYen(line.credit_yen) : ''}</td>
              <td>
                {index === 0 && line.document_id ? (
                  <a href={`/api/documents/${line.document_id}/file`} target="_blank" rel="noreferrer">
                    原本
                  </a>
                ) : (
                  ''
                )}
              </td>
            </tr>
          )),
        )}
      </tbody>
    </table>
  );
}

function GlPane({
  accountId,
  onSelect,
  onError,
}: {
  accountId: string;
  onSelect: (id: string) => void;
  onError: (message: string | null) => void;
}) {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [trial, setTrial] = useState<TrialBalanceResponse | null>(null);
  const [sub, setSub] = useState<{ accountId: string; name: string; balanceYen: number }[]>([]);
  const [gl, setGl] = useState<GeneralLedgerResponse | null>(null);
  const selectedId = accountId || accounts[0]?.id || '';

  useEffect(() => {
    void Promise.all([fetchAccounts(), fetchTrialBalance(), fetchSubsidiary()])
      .then(([acc, tb, subsidiary]) => {
        setAccounts(acc.accounts);
        setTrial(tb);
        setSub(subsidiary.accounts);
      })
      .catch(() => onError('元帳を読めませんでした。'));
  }, [onError]);

  useEffect(() => {
    if (!selectedId) return;
    void fetchGeneralLedger(selectedId)
      .then(setGl)
      .catch(() => onError('元帳を読めませんでした。'));
  }, [selectedId, onError]);

  return (
    <>
      <p className="muted">補助残高</p>
      <p style={{ marginBottom: 16 }}>
        {sub.map((row) => `${row.name} ${formatYen(row.balanceYen)}`).join('　')}
      </p>
      {trial && (
        <table className="data-table" style={{ marginBottom: 16 }}>
          <thead>
            <tr>
              <th>科目</th>
              <th className="amount-cell">借方</th>
              <th className="amount-cell">貸方</th>
            </tr>
          </thead>
          <tbody>
            {trial.lines.map((row) => (
              <tr
                key={row.code}
                onClick={() => onSelect(row.accountId)}
                style={{ cursor: 'pointer' }}
                className={row.accountId === selectedId ? 'selected' : ''}
              >
                <td>
                  {row.code} {row.name}
                </td>
                <td className="amount-cell">{row.netDebitYen ? formatYen(row.netDebitYen) : ''}</td>
                <td className="amount-cell">{row.netCreditYen ? formatYen(row.netCreditYen) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="chip-row" style={{ marginBottom: 16 }}>
        {accounts.map((account) => (
          <button
            key={account.id}
            type="button"
            className={`chip${account.id === selectedId ? ' active' : ''}`}
            onClick={() => onSelect(account.id)}
          >
            {account.name}
          </button>
        ))}
      </div>
      {gl && (
        <>
          <p>
            {gl.account.name}　期首 {formatYen(gl.openingDebitYen - gl.openingCreditYen)}　当期借方{' '}
            {formatYen(gl.periodDebitYen)}　当期貸方 {formatYen(gl.periodCreditYen)}　期末{' '}
            {formatYen(gl.closingBalanceYen)}
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>日付</th>
                <th>摘要</th>
                <th className="amount-cell">借方</th>
                <th className="amount-cell">貸方</th>
                <th className="amount-cell">残高</th>
                <th>原本</th>
              </tr>
            </thead>
            <tbody>
              {gl.lines.map((line) => (
                <tr key={`${line.entryId}-${line.entryDate}-${line.debitYen}-${line.creditYen}`}>
                  <td>{formatListDate(line.entryDate)}</td>
                  <td>{line.description || line.memo || '—'}</td>
                  <td className="amount-cell">{line.debitYen ? formatYen(line.debitYen) : ''}</td>
                  <td className="amount-cell">{line.creditYen ? formatYen(line.creditYen) : ''}</td>
                  <td className="amount-cell">{formatYen(line.balanceYen)}</td>
                  <td>
                    {line.documentId ? (
                      <a href={`/api/documents/${line.documentId}/file`} target="_blank" rel="noreferrer">
                        原本
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
