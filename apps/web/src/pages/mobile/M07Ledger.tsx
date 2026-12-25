import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

export function M07Ledger() {
  const navigate = useNavigate();
  const { state } = useDemo();
  const [showReceipt, setShowReceipt] = useState<string | null>(null);
  const expenses = state.transactions.filter((t) => t.kind === 'expense' || t.account);
  const receiptTx = expenses.find((tx) => tx.id === showReceipt);

  return (
    <>
      <div className="muted" style={{ marginBottom: 8 }}>
        12月　支出
      </div>
      {expenses.map((tx) => (
        <button
          key={tx.id}
          type="button"
          className="tx-row"
          style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}
          onClick={() => setShowReceipt(tx.hasReceipt ? tx.id : null)}
        >
          <span>{formatShortDate(tx.date)}</span>
          <span>
            {state.scenarios.longVendorName ? `${tx.vendor}　長い取引先名の確認` : tx.vendor}
            <div className="tx-row-meta">
              {tx.account ?? '—'}
              {tx.hasReceipt ? '・領収書あり' : ''}
            </div>
          </span>
          <span>
            <div className="amount-inline">{formatYen(tx.amountYen)}</div>
            <StatusBadge label={tx.status} />
          </span>
        </button>
      ))}
      {receiptTx && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="muted">原本</div>
          <ReceiptPreview
            vendor={receiptTx.vendor}
            date={receiptTx.date}
            item={receiptTx.item ?? 'ワイヤレスマウス'}
            amountYen={receiptTx.amountYen}
          />
        </div>
      )}
      <div style={{ textAlign: 'right', marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/m/search')}>
          絞り込む
        </button>
      </div>
    </>
  );
}
