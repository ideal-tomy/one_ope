import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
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
        <div key={draft.id} className="tx-row" style={{ gridTemplateColumns: '52px 1fr auto' }}>
          <span>{formatShortDate(draft.date)}</span>
          <span>
            {draft.vendor || '取引先未入力'}
            <div className="tx-row-meta">保留</div>
          </span>
          <span>
            <div className="amount-inline">{formatYen(draft.amountYen)}</div>
            <Button
              variant="secondary"
              onClick={() => {
                resumeHeldReceipt(draft.id);
                navigate('/m/confirm');
              }}
            >
              再開
            </Button>
          </span>
        </div>
      ))}

      {reviews.map((row) => (
        <button
          key={row.id}
          type="button"
          className="tx-row"
          style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}
          onClick={() => void openReview(row.id)}
        >
          <span>{row.transactionDate ? formatShortDate(row.transactionDate) : '—'}</span>
          <span>
            {row.vendorName || '取引先未入力'}
            <div className="tx-row-meta">要確認</div>
          </span>
          <span className="amount-inline">{formatYen(row.amountYen)}</span>
        </button>
      ))}

      {empty && !error && <p>確認待ちはありません。</p>}
    </>
  );
}
