import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ScenarioPanel } from '../../components/ScenarioPanel';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

export function M01Home() {
  const navigate = useNavigate();
  const { state, pendingCount, unreconciledCount, nextPendingTransaction } = useDemo();
  const transactions = state.scenarios.emptyHome ? [] : state.transactions;
  const vendorName =
    state.scenarios.longVendorName && nextPendingTransaction
      ? 'デジタル商事株式会社　渋谷駅前サービスセンター'
      : nextPendingTransaction?.vendor;

  return (
    <>
      {state.scenarios.networkFailure && (
        <div className="error-banner" role="alert">
          通信に失敗しました。接続を確認して再試行してください。
        </div>
      )}
      <div className="summary-pair">
        <div className="summary-box">
          <span className="muted">確認待ち</span>
          <strong>{pendingCount}件</strong>
        </div>
        <div className="summary-box">
          <span className="muted">未照合</span>
          <strong>{unreconciledCount}件</strong>
        </div>
      </div>

      {nextPendingTransaction && !state.scenarios.emptyHome && (
        <section className="highlight-panel stack-8" aria-label="次に確認する取引">
          <div className="muted">次に確認する取引</div>
          <ReceiptThumb />
          <div>
            {formatShortDate(nextPendingTransaction.date)} {vendorName}{' '}
            <span className="amount-inline">{formatYen(nextPendingTransaction.amountYen)}</span>
          </div>
          <Button
            fullWidth
            onClick={() => navigate(state.activeReceipt ? '/m/confirm' : '/m/capture')}
          >
            内容を確認する
          </Button>
        </section>
      )}

      <h2 className="muted section-label">最近の取引</h2>
      {transactions.length === 0 ? (
        <p className="muted">取引がありません。領収書を撮るか売上を入力してください。</p>
      ) : (
        transactions.map((tx) => (
          <Link
            key={tx.id}
            to={
              tx.status === '要確認'
                ? state.activeReceipt
                  ? '/m/confirm'
                  : '/m/capture'
                : '/m/ledger'
            }
            className="tx-row"
          >
            <span>{formatShortDate(tx.date)}</span>
            <span>
              {state.scenarios.longVendorName
                ? `${tx.vendor}　支店名表示確認用の長い名称`
                : tx.vendor}
              <div className="tx-row-meta">
                {tx.kind === 'income' ? '入金' : tx.kind === 'invoice' ? '請求' : '支出'}
              </div>
            </span>
            <span>
              <div className="amount-inline">{formatYen(tx.amountYen)}</div>
              <StatusBadge label={tx.status} />
            </span>
          </Link>
        ))
      )}

      <div style={{ marginTop: 16 }}>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          領収書を撮る
        </Button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
        <Button variant="secondary" onClick={() => navigate('/m/capture')}>
          ファイルを選ぶ
        </Button>
        <Button variant="secondary" onClick={() => navigate('/m/sales')}>
          売上を入力
        </Button>
      </div>
      <div className="home-links">
        <Link to="/m/search">原本を探す</Link>
        <Link to="/m/settings">設定</Link>
      </div>
      <ScenarioPanel />
    </>
  );
}

function ReceiptThumb() {
  return (
    <div className="receipt-paper">
      <div className="receipt-shop">デジタル商事</div>
      <div className="receipt-date">2026年12月12日</div>
      <div className="receipt-item">ワイヤレスマウス</div>
      <div className="receipt-total">合計 4,400円</div>
    </div>
  );
}