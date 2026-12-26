import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import {
  approveOfficer,
  fetchOfficers,
  saveOfficer,
  type OfficerPayment,
} from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function POfficers() {
  const [rows, setRows] = useState<OfficerPayment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [month, setMonth] = useState('2026-12');
  const [gross, setGross] = useState('300000');
  const [deduction, setDeduction] = useState('45000');
  const [paidOn, setPaidOn] = useState('2026-12-25');
  const [transfer, setTransfer] = useState('255000');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0] ?? null;

  const reload = async () => {
    const data = await fetchOfficers();
    setRows(data.payments);
    const current = data.payments.find((row) => row.id === selectedId) ?? data.payments[0] ?? null;
    setSelectedId(current?.id ?? null);
    if (current) {
      setMonth(current.targetMonth);
      setGross(String(current.grossYen));
      setDeduction(String(current.deductionYen));
      setPaidOn(current.paidOn ?? '');
      setTransfer(current.transferYen === null ? '' : String(current.transferYen));
    }
  };

  useEffect(() => {
    void reload().catch(() => setError('役員報酬を読めませんでした。'));
  }, []);

  const net = Math.round(Number(gross) || 0) - Math.round(Number(deduction) || 0);
  const diff =
    transfer === '' ? null : net - Math.round(Number(transfer) || 0);

  return (
    <>
      <h2 className="page-title">役員報酬</h2>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <table className="data-table">
        <thead>
          <tr>
            <th>対象月</th>
            <th className="amount-cell">総額</th>
            <th className="amount-cell">控除</th>
            <th className="amount-cell">支給</th>
            <th>状態</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={selected?.id === row.id ? 'selected' : ''}
              onClick={() => {
                setSelectedId(row.id);
                setMonth(row.targetMonth);
                setGross(String(row.grossYen));
                setDeduction(String(row.deductionYen));
                setPaidOn(row.paidOn ?? '');
                setTransfer(row.transferYen === null ? '' : String(row.transferYen));
              }}
              style={{ cursor: 'pointer' }}
            >
              <td>{row.targetMonth}</td>
              <td className="amount-cell">{formatYen(row.grossYen)}</td>
              <td className="amount-cell">{formatYen(row.deductionYen)}</td>
              <td className="amount-cell">{formatYen(row.netYen)}</td>
              <td>{row.status === 'approved' ? '承認済' : '下書き'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="stack-8" style={{ marginTop: 16 }}>
        <label>
          対象月
          <input className="field-input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <label>
          総額
          <input className="field-input" type="number" value={gross} onChange={(e) => setGross(e.target.value)} />
        </label>
        <label>
          控除
          <input className="field-input" type="number" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
        </label>
        <label>
          支払日
          <input className="field-input" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
        <label>
          振込額
          <input className="field-input" type="number" value={transfer} onChange={(e) => setTransfer(e.target.value)} />
        </label>
      </div>

      <p style={{ marginTop: 16 }}>
        総額 {formatYen(Math.round(Number(gross) || 0))}　控除 {formatYen(Math.round(Number(deduction) || 0))}　差引{' '}
        {formatYen(net)}　差額 {diff === null ? '—' : formatYen(diff)}
      </p>

      <div className="chip-row" style={{ marginTop: 16 }}>
        <Button
          disabled={busy || selected?.status === 'approved'}
          onClick={() => {
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                if (!selected) throw new Error('対象がありません');
                await approveOfficer(selected.id);
                await reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : '承認できませんでした。');
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          承認する
        </Button>
        <Button
          variant="secondary"
          disabled={busy || selected?.status === 'approved'}
          onClick={() => {
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                await saveOfficer({
                  targetMonth: month,
                  grossYen: Math.round(Number(gross)),
                  deductionYen: Math.round(Number(deduction)),
                  paidOn: paidOn || undefined,
                  transferYen: transfer === '' ? null : Math.round(Number(transfer)),
                });
                await reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : '保存できませんでした。');
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          保存する
        </Button>
      </div>
    </>
  );
}
