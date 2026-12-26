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
      <p className="page-note">入力と承認はPCで行います。</p>
      {rows.map((row) => {
        const approved = row.schedule?.status === 'approved';
        return (
          <div key={row.id} className="entry">
            <div className="entry-line">
              <span className="entry-title">{row.name}</span>
              <span>簿価 {formatYen(row.schedule?.bookValueYen ?? row.openingBookYen)}</span>
            </div>
            <div className="entry-line entry-sub">
              <span>
                年額 {formatYen(row.annualYen)}・{row.schedule?.months ?? 0}か月・
                <span className={approved ? '' : 'list-row-attention'}>{approved ? '承認済' : '下書き'}</span>
              </span>
              <span>当期 {formatYen(row.schedule?.amountYen ?? 0)}</span>
            </div>
          </div>
        );
      })}
      {rows.length === 0 && !error && <p>固定資産はありません。</p>}
    </>
  );
}
