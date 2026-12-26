import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { fetchOriginalBlob } from '../../lib/collectApi';
import { formatShortDate, formatYen } from '../../lib/format';

export function M07Ledger() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ mime: string; url: string } | null>(null);

  useEffect(() => {
    void fetchExpenses()
      .then((data) => setRows(data.expenses))
      .catch(() => setError('帳簿を読めませんでした。'));
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const openRow = async (row: ExpenseRow) => {
    if (!row.hasOriginal) return;
    try {
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview(await fetchOriginalBlob(row.id));
    } catch {
      setError('原本を開けませんでした。');
    }
  };

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {rows.length === 0 && !error && <p>登録済みの経費はありません。</p>}
      {rows.map((row) => (
        <button
          key={row.id}
          type="button"
          className="tx-row"
          style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}
          onClick={() => void openRow(row)}
        >
          <span>{row.transactionDate ? formatShortDate(row.transactionDate) : '—'}</span>
          <span>
            {row.vendorName || '取引先未入力'}
            <div className="tx-row-meta">
              {row.accountName ?? '消耗品費'}
              {row.hasOriginal ? '・領収書あり' : ''}
            </div>
          </span>
          <span className="amount-inline">{formatYen(row.amountYen)}</span>
        </button>
      ))}
      {preview && preview.mime.startsWith('image/') && (
        <img src={preview.url} alt="原本" className="capture-preview-image compact" />
      )}
      {preview && !preview.mime.startsWith('image/') && (
        <p className="muted">原本を開きました。</p>
      )}
      <div style={{ textAlign: 'right', marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/m/search')}>
          絞り込む
        </button>
      </div>
    </>
  );
}
