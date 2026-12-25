import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RegistrationSteps } from '../../components/mobile/RegistrationSteps';
import { Button } from '../../components/ui/Button';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';

export function M02CaptureConfirm() {
  const navigate = useNavigate();
  const { state, waitForActiveOcr } = useDemo();
  const receipt = state.activeReceipt;
  const [waiting, setWaiting] = useState(receipt?.ocrStatus === 'processing');
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    if (!receipt?.documentId || receipt.ocrStatus !== 'processing') {
      setWaiting(false);
      return;
    }
    let cancelled = false;
    setWaiting(true);
    void waitForActiveOcr()
      .catch(() => {
        if (!cancelled) setOcrError('読み取れませんでした。内容は手で直せます。');
      })
      .finally(() => {
        if (!cancelled) setWaiting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [receipt?.documentId, receipt?.ocrStatus, waitForActiveOcr]);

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
      <p className="muted">{waiting ? '読み取っています' : '文字が読めるか確かめてください。'}</p>
      {ocrError && (
        <div className="error-banner" role="alert">
          {ocrError}
        </div>
      )}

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
          disabled={waiting}
          onClick={() =>
            navigate(receipt.unreadableAmount ? '/m/amount' : '/m/confirm')
          }
        >
          {waiting ? '読み取っています' : '内容を確認する'}
        </Button>
      </div>
    </>
  );
}