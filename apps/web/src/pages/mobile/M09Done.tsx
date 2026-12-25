import { useNavigate } from 'react-router-dom';
import { RegistrationSteps } from '../../components/mobile/RegistrationSteps';
import { Button } from '../../components/ui/Button';
import { useDemo } from '../../lib/demoStore';
import { formatYen } from '../../lib/format';

export function M09Done() {
  const navigate = useNavigate();
  const { state } = useDemo();
  const registered = state.lastRegistration;

  return (
    <>
      <RegistrationSteps current={4} />
      {registered && (
        <>
          <p className="done-summary">
            {registered.vendor}{' '}
            <span className="amount-inline">{formatYen(registered.amountYen)}</span>
          </p>
          <p className="muted">
            {registered.paymentSource}・{registered.account}
          </p>
        </>
      )}
      <p className="muted">帳簿に反映しました。</p>
      <SummaryLinks navigate={navigate} />
    </>
  );
}

function SummaryLinks({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  return (
    <div className="stack-8" style={{ marginTop: 16 }}>
      <Button variant="secondary" onClick={() => navigate('/m/ledger')}>
        帳簿で見る
      </Button>
      <div className="mobile-action-bar" style={{ position: 'static', maxWidth: 'none' }}>
        <Button variant="secondary" fullWidth onClick={() => navigate('/m/home')}>
          ホームへ
        </Button>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          続けて撮る
        </Button>
      </div>
      <Button variant="ghost" fullWidth onClick={() => navigate('/m/reconcile')}>
        明細を照合する
      </Button>
    </div>
  );
}