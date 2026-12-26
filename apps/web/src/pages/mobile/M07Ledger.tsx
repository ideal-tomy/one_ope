import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { fetchOriginalBlob } from '../../lib/collectApi';
import { formatShortDate, formatYen } from '../../lib/format';
import type { NoticeState } from '../../lib/useReceiptUpload';

export function M07Ledger() {
  const location = useLocation();
  const notice = (location.state as NoticeState)?.notice;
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

  const total = rows.reduce((sum, row) => sum + row.amountYen, 0);

  return (
    <>
      {notice && <p className="notice-line">{notice}</p>}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {rows.length > 0 && (
        <div className="list-row list-row-total">
          <span>登録済み {rows.length}件</span>
          <span className="list-row-value">{formatYen(total)}</span>
        </div>
      )}
      {rows.length === 0 && !error && <p>登録済みの経費はありません。</p>}
      {rows.map((row) => (
        <button key={row.id} type="button" className="tx-row tx-row-button tx-row-2" onClick={() => void openRow(row)}>
          <span>{row.transactionDate ? formatShortDate(row.transactionDate) : '—'}</span>
          <span className="tx-row-main">
            {row.vendorName || '取引先未入力'}
            <span className="tx-row-meta">
              {row.accountName ?? '消耗品費'}
              {row.hasOriginal ? '・原本あり' : ''}
            </span>
          </span>
          <span className="amount-inline">{formatYen(row.amountYen)}</span>
        </button>
      ))}
      {preview && preview.mime.startsWith('image/') && (
        <img src={preview.url} alt="原本" className="capture-preview-image compact" />
      )}
      {preview && !preview.mime.startsWith('image/') && <p className="muted">原本を開きました。</p>}
      <div className="text-link-row">
        <Link to="/m/search" className="text-link">
          絞り込む
        </Link>
      </div>
    </>
  );
}
