import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HomeIcon } from '../../components/mobile/HomeIcons';
import { Button } from '../../components/ui/Button';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

function monthKey(isoDate: string) {
  return isoDate.slice(0, 7);
}

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function M01Home() {
  const navigate = useNavigate();
  const { uploadAndStart, state } = useDemo();
  const fileRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<ExpenseRow[]>([]);
  const [reviewCount, setReviewCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchExpenses('registered'), fetchExpenses('needs_review')])
      .then(([reg, reviews]) => {
        if (cancelled) return;
        setRegistered(reg.expenses);
        setReviewCount(reviews.expenses.length);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setError('登録内容を読めませんでした。');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const monthRows = useMemo(() => {
    const latest = registered.find((row) => row.transactionDate)?.transactionDate;
    const month = latest ? monthKey(latest) : currentMonthKey();
    return registered.filter((row) => row.transactionDate?.startsWith(month));
  }, [registered]);

  const monthTotal = monthRows.reduce((sum, row) => sum + row.amountYen, 0);
  const recent = registered.slice(0, 3);
  const pendingCount = state.heldReceipts.length + reviewCount;

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await uploadAndStart(file);
      navigate('/m/capture/preview');
    } catch {
      setError('送信に失敗しました。通信を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <Link to="/m/calendar" className="home-card home-status">
        <div>
          <h2 className="home-card-title">今月の経費</h2>
          <p className="home-card-meta">{loaded ? `登録 ${monthRows.length}件` : '確認中'}</p>
        </div>
        <div className="home-month-amount">{loaded ? formatYen(monthTotal) : '—'}</div>
      </Link>

      <section className="home-card" aria-labelledby="home-register-title">
        <h2 id="home-register-title" className="home-card-title">
          登録
        </h2>
        <Button fullWidth disabled={busy} onClick={() => navigate('/m/capture')}>
          <span className="home-primary-label">
            <HomeIcon name="camera" />
            領収書を撮る
          </span>
        </Button>
        <input
          ref={fileRef}
          id={fileInputId}
          type="file"
          accept="image/*,application/pdf"
          className="visually-hidden"
          onChange={(e) => void pickFile(e.target.files?.[0])}
        />
        <div className="home-tile-grid">
          <button
            type="button"
            className="home-tile"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            <HomeIcon name="image" well />
            <span>写真を選ぶ</span>
          </button>
          <Link to="/m/expense" className="home-tile">
            <HomeIcon name="edit" well />
            <span>経費を手入力</span>
          </Link>
          <Link to="/m/sales" className="home-tile">
            <HomeIcon name="sales" well />
            <span>売上を入力</span>
          </Link>
          <Link to="/m/invoices" className="home-tile">
            <HomeIcon name="invoice" well />
            <span>請求書</span>
          </Link>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="home-card" aria-labelledby="home-recent-title">
          <h2 id="home-recent-title" className="home-card-title">
            直近の登録
          </h2>
          {recent.map((row) => (
            <Link key={row.id} to="/m/ledger" className="tx-row">
              <span>{row.transactionDate ? formatShortDate(row.transactionDate) : '—'}</span>
              <span>{row.vendorName || '取引先未入力'}</span>
              <span className="amount-inline">{formatYen(row.amountYen)}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="home-card" aria-labelledby="home-review-title">
        <h2 id="home-review-title" className="home-card-title">
          確認
        </h2>
        <div className="home-tile-grid">
          <Link to="/m/calendar" className="home-tile">
            <HomeIcon name="calendar" well />
            <span>カレンダー</span>
          </Link>
          <Link to="/m/books" className="home-tile">
            <HomeIcon name="ledger" well />
            <span>帳簿</span>
          </Link>
          <Link to="/m/search" className="home-tile">
            <HomeIcon name="search" well />
            <span>原本を探す</span>
          </Link>
          <Link to="/m/pending" className="home-tile">
            <HomeIcon name="pending" well />
            <span>確認待ち</span>
            {pendingCount > 0 && <span className="home-tile-count">{pendingCount}件</span>}
          </Link>
          <Link to="/m/reconcile" className="home-tile">
            <HomeIcon name="reconcile" well />
            <span>明細照合</span>
          </Link>
          <Link to="/m/statements" className="home-tile">
            <HomeIcon name="sales" well />
            <span>決算</span>
          </Link>
          <Link to="/m/close" className="home-tile">
            <HomeIcon name="pending" well />
            <span>締め</span>
          </Link>
          <Link to="/m/settings" className="home-tile">
            <HomeIcon name="settings" well />
            <span>設定</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
