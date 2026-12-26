import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { HomeIcon } from '../../components/mobile/HomeIcons';
import { Button } from '../../components/ui/Button';
import { useReceiptUpload } from '../../lib/useReceiptUpload';

export function M02Capture() {
  const { busy, error, send } = useReceiptUpload();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
            {busy ? '送信しています' : 'カメラで撮る'}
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
            写真・PDFを選ぶ
          </button>
          <Link to="/m/expense" className="text-link">
            手入力
          </Link>
        </div>
      </section>
      <p className="muted">四隅と合計が写るように撮ります。</p>
    </div>
  );
}
