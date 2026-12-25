import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

export function M06Pending() {
  const navigate = useNavigate();
  const { state, resumeHeldReceipt, pendingCount } = useDemo();
  const mouseTx = state.transactions.find((t) => t.id === 'tx-mouse');
  const stmt = state.statementLines.find((s) => s.id === 'stmt-mouse');

  return (
    <>
      <p className="muted">{pendingCount}件</p>

      {state.heldReceipts.length > 0 && (
        <section className="stack-16" style={{ marginBottom: 16 }}>
          <h2 className="muted" style={{ fontSize: 14, margin: 0 }}>
            保留した領収書
          </h2>
          {state.heldReceipts.map((draft) => (
            <div key={draft.id} className="panel stack-8">
              <div>
                {formatShortDate(draft.date)} {draft.vendor} {formatYen(draft.amountYen)}
              </div>
              <Button
                onClick={() => {
                  resumeHeldReceipt(draft.id);
                  navigate('/m/confirm');
                }}
              >
                再開する
              </Button>
            </div>
          ))}
        </section>
      )}

      {mouseTx && stmt && (
        <section className="panel stack-8" aria-label="重複候補">
          <h2 className="muted" style={{ fontSize: 14, margin: 0 }}>
            同じ取引ですか？
          </h2>
          <div>
            <div className="muted">登録済み</div>
            <div>
              {formatShortDate(mouseTx.date)} {mouseTx.vendor} {formatYen(mouseTx.amountYen)}
            </div>
          </div>
          <div>
            <div className="muted">カード明細</div>
            <div>
              {formatShortDate(stmt.date)} {stmt.vendor} {formatYen(stmt.amountYen)}
            </div>
          </div>
          <p className="muted">金額と利用日が一致</p>
          <div className="chip-row">
            <button type="button" className="chip active">
              同じ取引
            </button>
            <button type="button" className="chip">
              別の取引
            </button>
            <button type="button" className="chip">
              あとで確認
            </button>
          </div>
          <p>
            <strong>追加計上 0円</strong>
          </p>
          <div className="mobile-action-bar" style={{ position: 'static', maxWidth: 'none' }}>
            <Button variant="secondary" onClick={() => navigate('/m/home')}>
              戻る
            </Button>
            <Button onClick={() => navigate('/m/reconcile')}>明細を紐付ける</Button>
          </div>
        </section>
      )}

      {mouseTx && (
        <div className="tx-row" style={{ gridTemplateColumns: '52px 1fr auto' }}>
          <span>{formatShortDate(mouseTx.date)}</span>
          <span>{mouseTx.vendor}</span>
          <span>
            <div className="amount-inline">{formatYen(mouseTx.amountYen)}</div>
            <StatusBadge label={mouseTx.status} />
          </span>
        </div>
      )}
    </>
  );
}