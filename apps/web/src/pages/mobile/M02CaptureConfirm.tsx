import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';
import type { NoticeState } from '../../lib/useReceiptUpload';

export function M02CaptureConfirm() {
  const navigate = useNavigate();
  const location = useLocation();
  const notice = (location.state as NoticeState)?.notice;
  const { state, waitForActiveOcr } = useDemo();
  const receipt = state.activeReceipt;
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    if (!receipt) return;
    if (receipt.ocrStatus === 'processing' && receipt.documentId) {
      let cancelled = false;
      void waitForActiveOcr().catch(() => {
        if (!cancelled) setOcrError('読み取れませんでした。内容は手で直せます。');
      });
      return () => {
        cancelled = true;
      };
    }
    navigate(receipt.unreadableAmount ? '/m/amount' : '/m/confirm', {
      replace: true,
      state: notice ? { notice } : null,
    });
    return undefined;
  }, [receipt, waitForActiveOcr, navigate, notice]);

  if (!receipt) {
    return (
      <>
        <p>撮影した領収書がありません。</p>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          撮影に戻る
        </Button>
      </>
    );
  }

  return (
    <>
      {notice && <p className="notice-line">{notice}</p>}
      {ocrError ? (
        <div className="error-banner" role="alert">
          {ocrError}
        </div>
      ) : (
        <p className="muted" role="status">
          読み取っています
        </p>
      )}

      {receipt.previewUrl ? (
        <img src={receipt.previewUrl} alt="撮影した領収書" className="capture-preview-image" />
      ) : (
        <ReceiptPreview
          vendor={receipt.vendor}
          date={receipt.date}
          item={receipt.item}
          amountYen={receipt.amountYen}
        />
      )}

      <div className="mobile-action-bar">
        <Button variant="secondary" onClick={() => navigate('/m/capture')}>
          撮り直す
        </Button>
        {ocrError && (
          <Button className="action-main" onClick={() => navigate('/m/confirm')}>
            手で直す
          </Button>
        )}
      </div>
    </>
  );
}
