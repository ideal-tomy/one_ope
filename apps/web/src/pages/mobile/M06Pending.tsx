import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

export function M06Pending() {
  const navigate = useNavigate();
  const { state, resumeHeldReceipt, resumeDocument } = useDemo();
  const [reviews, setReviews] = useState<ExpenseRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchExpenses('needs_review')
      .then((data) => setReviews(data.expenses))
      .catch(() => setError('確認待ちを読めませんでした。'));
  }, []);

  const openReview = async (id: string) => {
    try {
      await resumeDocument(id);
      navigate('/m/confirm');
    } catch {
      setError('原本を開けませんでした。');
    }
  };

  const empty = state.heldReceipts.length === 0 && reviews.length === 0;

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {state.heldReceipts.map((draft) => (
        <button
          key={draft.id}
          type="button"
          className="tx-row tx-row-button tx-row-2"
          onClick={() => {
            resumeHeldReceipt(draft.id);
            navigate('/m/confirm');
          }}
        >
          <span>{formatShortDate(draft.date)}</span>
          <span className="tx-row-main">
            {draft.vendor || '取引先未入力'}
            <span className="tx-row-meta">保留・押すと再開</span>
          </span>
          <span className="amount-inline">{formatYen(draft.amountYen)}</span>
        </button>
      ))}

      {reviews
        .filter((row) => !state.heldReceipts.some((draft) => draft.documentId === row.id))
        .map((row) => (
          <button
            key={row.id}
            type="button"
            className="tx-row tx-row-button tx-row-2"
            onClick={() => void openReview(row.id)}
          >
            <span>{row.transactionDate ? formatShortDate(row.transactionDate) : '—'}</span>
            <span className="tx-row-main">
              {row.vendorName || '取引先未入力'}
              <span className="tx-row-meta">要確認</span>
            </span>
            <span className="amount-inline">{formatYen(row.amountYen)}</span>
          </button>
        ))}

      {empty && !error && <p>確認待ちはありません。</p>}
    </>
  );
}
