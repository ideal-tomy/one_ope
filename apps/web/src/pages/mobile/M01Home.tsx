import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HomeIcon } from '../../components/mobile/HomeIcons';
import { Button } from '../../components/ui/Button';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { useDemo } from '../../lib/demoStore';
import { formatListDate, formatYen } from '../../lib/format';
import { useReceiptUpload } from '../../lib/useReceiptUpload';

export function M01Home() {
  const { state } = useDemo();
  const { busy, error: uploadError, send } = useReceiptUpload();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recent, setRecent] = useState<ExpenseRow[]>([]);
  const [reviewIds, setReviewIds] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchExpenses('registered'), fetchExpenses('needs_review')])
      .then(([reg, reviews]) => {
        if (cancelled) return;
        setRecent(reg.expenses.slice(0, 3));
        setReviewIds(reviews.expenses.map((row) => row.id));
      })
      .catch(() => {
        if (!cancelled) setLoadError('登録内容を読めませんでした。');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const heldIds = new Set(state.heldReceipts.map((draft) => draft.documentId));
  const pendingCount =
    state.heldReceipts.length + reviewIds.filter((id) => !heldIds.has(id)).length;
  const error = uploadError ?? loadError;

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <section aria-label="登録">
        <Button fullWidth disabled={busy} onClick={() => cameraRef.current?.click()}>
          <span className="home-primary-label">
            <HomeIcon name="camera" />
            {busy ? '送信しています' : '領収書を撮る'}
          </span>
        </Button>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void send(e.target.files?.[0])}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*,application/pdf"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void send(e.target.files?.[0])}
        />
        <div className="text-link-row">
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            写真を選ぶ
          </button>
          <Link to="/m/expense" className="text-link">
            手入力
          </Link>
        </div>
        <p className="muted">領収書を撮ると登録できます。</p>
      </section>

      {pendingCount > 0 && (
        <Link to="/m/pending" className="list-row list-row-attention">
          <span>確認待ち</span>
          <span className="list-row-value">{pendingCount}件</span>
        </Link>
      )}

      <section aria-labelledby="home-recent-title">
        <h2 id="home-recent-title" className="list-heading">
          直近の登録
        </h2>
        {recent.length === 0 && <p className="muted">まだ登録はありません。</p>}
        {recent.map((row) => (
          <Link key={row.id} to="/m/ledger" className="tx-row">
            <span>{row.transactionDate ? formatListDate(row.transactionDate) : '—'}</span>
            <span className="tx-row-main">{row.vendorName || '取引先未入力'}</span>
            <span className="amount-inline">{formatYen(row.amountYen)}</span>
          </Link>
        ))}
      </section>

      <Link to="/m/books" className="list-row">
        <span>帳簿を見る</span>
        <span className="list-row-chevron" aria-hidden>
          ›
        </span>
      </Link>
    </div>
  );
}
