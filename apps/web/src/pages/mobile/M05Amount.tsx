import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';

export function M05Amount() {
  const navigate = useNavigate();
  const { state, updateActiveReceipt, holdActiveReceipt } = useDemo();
  const receipt = state.activeReceipt;
  const [amountText, setAmountText] = useState(
    receipt && !receipt.unreadableAmount ? String(receipt.amountYen) : '',
  );

  if (!receipt) {
    return (
      <>
        <p className="muted">原本がありません。</p>
        <Button onClick={() => navigate('/m/home')}>ホームへ</Button>
      </>
    );
  }

  const showKeyboard = state.scenarios.showKeyboardOnM05;

  return (
    <>
      <ReceiptPreview
        vendor={receipt.vendor}
        date={receipt.date}
        item={receipt.item}
        amountYen={receipt.amountYen}
        blurAmount
      />
      <p className="muted">金額を入力してください</p>
      <div className="field-row">
        <div className="field-row-label">金額</div>
        <div className="field-row-value" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="number"
            inputMode="numeric"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            aria-label="金額"
            style={{
              flex: 1,
              minHeight: 48,
              border: `1px solid var(--border)`,
              borderRadius: 4,
              padding: '0 12px',
            }}
          />
          <span>円</span>
        </div>
      </div>
      {showKeyboard && (
        <p className="muted" aria-live="polite">
          数字キーボード表示を想定（実機未確認）
        </p>
      )}
      <div className="mobile-action-bar">
        <Button
          variant="secondary"
          onClick={() => {
            holdActiveReceipt();
            navigate('/m/pending');
          }}
        >
          保留
        </Button>
        <Button variant="secondary" onClick={() => navigate('/m/capture')}>
          やり直す
        </Button>
        <Button
          onClick={() => {
            const value = Number(amountText);
            if (!Number.isFinite(value) || value <= 0) return;
            updateActiveReceipt({ amountYen: value, unreadableAmount: false });
            navigate('/m/confirm');
          }}
        >
          入力完了
        </Button>
      </div>
    </>
  );
}