import { useNavigate } from 'react-router-dom';
import { RegistrationSteps } from '../../components/mobile/RegistrationSteps';
import { Button } from '../../components/ui/Button';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';

export function M02CaptureConfirm() {
  const navigate = useNavigate();
  const { state } = useDemo();
  const receipt = state.activeReceipt;

  if (!receipt) {
    return (
      <>
        <RegistrationSteps current={2} />
        <p className="muted">撮影した領収書がありません。</p>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          撮影に戻る
        </Button>
      </>
    );
  }

  return (
    <>
      <RegistrationSteps current={2} />
      <p className="muted">文字が読めるか確かめてください。</p>

      {receipt.previewUrl ? (
        <img
          src={receipt.previewUrl}
          alt="撮影した領収書"
          className="capture-preview-image"
        />
      ) : (
        <ReceiptPreview
          vendor={receipt.vendor}
          date={receipt.date}
          item={receipt.item}
          amountYen={receipt.amountYen}
        />
      )}

      <p className="muted" style={{ marginTop: 16 }}>
        全体が写っていますか？
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <Button variant="secondary" type="button">
          拡大
        </Button>
        <Button variant="secondary" type="button">
          回転
        </Button>
      </div>

      <div className="mobile-action-bar">
        <Button variant="secondary" fullWidth onClick={() => navigate('/m/capture')}>
          撮り直す
        </Button>
        <Button
          fullWidth
          onClick={() =>
            navigate(receipt.unreadableAmount ? '/m/amount' : '/m/confirm')
          }
        >
          内容を確認する
        </Button>
      </div>
    </>
  );
}