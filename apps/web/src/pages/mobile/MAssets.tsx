import { useEffect, useState } from 'react';
import { fetchAssets, type AssetRow } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function MAssets() {
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchAssets()
      .then((data) => setRows(data.assets))
      .catch(() => setError('固定資産を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {rows.map((row) => (
        <div key={row.id} style={{ marginBottom: 16 }}>
          <p>{row.name}</p>
          <p className="muted">
            年額 {formatYen(row.annualYen)} × {row.schedule?.months ?? 0} / 12
          </p>
          <p>当期 {formatYen(row.schedule?.amountYen ?? 0)}</p>
          <p>簿価 {formatYen(row.schedule?.bookValueYen ?? row.openingBookYen)}</p>
          <p className="muted">{row.schedule?.status === 'approved' ? '承認済' : '下書き'}</p>
        </div>
      ))}
      {rows.length === 0 && !error && <p>固定資産はありません。</p>}
    </>
  );
}
