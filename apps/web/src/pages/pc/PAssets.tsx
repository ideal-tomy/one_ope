import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { approveAsset, fetchAssets, saveAsset, type AssetRow } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function PAssets() {
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [acquiredOn, setAcquiredOn] = useState('2026-07-01');
  const [inServiceOn, setInServiceOn] = useState('2026-07-01');
  const [cost, setCost] = useState('240000');
  const [life, setLife] = useState('4');
  const [annual, setAnnual] = useState('60000');
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0] ?? null;

  const reload = async () => {
    const data = await fetchAssets();
    setRows(data.assets);
    setSelectedId((prev) => prev ?? data.assets[0]?.id ?? null);
  };

  useEffect(() => {
    void reload().catch(() => setError('固定資産を読めませんでした。'));
  }, []);

  return (
    <>
      <h2 className="page-title">固定資産</h2>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <table className="data-table">
        <thead>
          <tr>
            <th>名称</th>
            <th>供用日</th>
            <th className="amount-cell">取得額</th>
            <th className="amount-cell">当期償却</th>
            <th className="amount-cell">簿価</th>
            <th>状態</th>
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
              <td>{row.name}</td>
              <td>{row.inServiceOn}</td>
              <td className="amount-cell">{formatYen(row.costYen)}</td>
              <td className="amount-cell">{formatYen(row.schedule?.amountYen ?? 0)}</td>
              <td className="amount-cell">{formatYen(row.schedule?.bookValueYen ?? row.openingBookYen)}</td>
              <td>{row.schedule?.status === 'approved' ? '承認済' : '下書き'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {selected && (
        <p style={{ marginTop: 16 }}>
          年額 {formatYen(selected.annualYen)}　対象 {selected.schedule?.months ?? 0}か月　当期{' '}
          {formatYen(selected.schedule?.amountYen ?? 0)}　簿価{' '}
          {formatYen(selected.schedule?.bookValueYen ?? selected.openingBookYen)}
        </p>
      )}

      <div className="chip-row" style={{ marginTop: 16 }}>
        <Button
          disabled={busy || !selected || selected.schedule?.status === 'approved'}
          onClick={() => {
            if (!selected) return;
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                await approveAsset(selected.id);
                await reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : '承認できませんでした。');
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          仕訳を確認
        </Button>
      </div>

      <h3 style={{ marginTop: 16 }}>資産を追加</h3>
      <div className="stack-8">
        <input className="field-input" placeholder="名称" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="field-input" type="date" value={acquiredOn} onChange={(e) => setAcquiredOn(e.target.value)} />
        <input className="field-input" type="date" value={inServiceOn} onChange={(e) => setInServiceOn(e.target.value)} />
        <input className="field-input" type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
        <input className="field-input" type="number" value={life} onChange={(e) => setLife(e.target.value)} />
        <input className="field-input" type="number" value={annual} onChange={(e) => setAnnual(e.target.value)} />
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            void (async () => {
              setBusy(true);
              setError(null);
              try {
                await saveAsset({
                  name,
                  acquiredOn,
                  inServiceOn,
                  costYen: Math.round(Number(cost)),
                  usefulLifeYears: Math.round(Number(life)),
                  annualYen: Math.round(Number(annual)),
                });
                setName('');
                await reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : '保存できませんでした。');
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          追加する
        </Button>
      </div>
    </>
  );
}
