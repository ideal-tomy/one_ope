import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { HomeIcon } from '../../components/mobile/HomeIcons';
import { Button } from '../../components/ui/Button';
import { useDemo } from '../../lib/demoStore';
import { formatYen } from '../../lib/format';
import { useReceiptUpload } from '../../lib/useReceiptUpload';

export function M09Done() {
  const { state } = useDemo();
  const { busy, error, send } = useReceiptUpload();
  const cameraRef = useRef<HTMLInputElement>(null);
  const registered = state.lastRegistration;

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {registered && (
        <section aria-label="登録した内容">
          <div className="list-row">
            <span className="tx-row-main">{registered.vendor || '取引先未入力'}</span>
            <span className="amount-inline">{formatYen(registered.amountYen)}</span>
          </div>
          <p className="muted">
            {registered.paymentSource}・{registered.account}。帳簿に入りました。
          </p>
        </section>
      )}

      <section aria-label="次の操作">
        <Button fullWidth disabled={busy} onClick={() => cameraRef.current?.click()}>
          <span className="home-primary-label">
            <HomeIcon name="camera" />
            {busy ? '送信しています' : '続けて撮る'}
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
        <div className="text-link-row">
          <Link to="/m/ledger" className="text-link">
            経費一覧
          </Link>
          <Link to="/m/calendar" className="text-link">
            カレンダー
          </Link>
          <Link to="/m/home" className="text-link">
            ホーム
          </Link>
        </div>
      </section>
    </div>
  );
}
