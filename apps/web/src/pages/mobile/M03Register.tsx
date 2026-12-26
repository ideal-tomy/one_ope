import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AccountChips } from '../../components/mobile/AccountChips';
import { Button } from '../../components/ui/Button';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { fetchExpenseAccounts, type AccountRow } from '../../lib/booksApi';
import { useDemo } from '../../lib/demoStore';
import { formatYen } from '../../lib/format';
import type { UsageKind } from '../../lib/types';
import type { NoticeState } from '../../lib/useReceiptUpload';

const paymentSources = ['法人カード', '個人カード', '会社の現金', '自分の現金'];
const usageOptions: UsageKind[] = ['仕事用', '私用', '両方'];

export function M03Register() {
  const navigate = useNavigate();
  const location = useLocation();
  const notice = (location.state as NoticeState)?.notice;
  const { state, updateActiveReceipt, holdActiveReceipt, registerActiveReceipt } = useDemo();
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const receipt = state.activeReceipt;

  useEffect(() => {
    void fetchExpenseAccounts().then(setAccounts);
  }, []);

  if (!receipt) {
    return (
      <div className="home-stack">
        <p>確認中の領収書がありません。</p>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          領収書を撮る
        </Button>
      </div>
    );
  }

  const vendor = receipt.vendor || '取引先未入力';

  const submit = async () => {
    setSubmitError(null);
    if (!receipt.amountYen || receipt.amountYen <= 0) {
      navigate('/m/amount');
      return;
    }
    if (!receipt.date) {
      setSubmitError('日付を入力してください。');
      return;
    }
    setSubmitting(true);
    try {
      await registerActiveReceipt({ vendor: receipt.vendor.trim() || '取引先未入力' });
      navigate('/m/done', { replace: true });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '登録できませんでした。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {notice && <p className="notice-line">{notice}</p>}

      {receipt.previewUrl ? (
        <img src={receipt.previewUrl} alt="領収書" className="capture-preview-image compact" />
      ) : (
        <ReceiptPreview vendor={vendor} date={receipt.date} item={receipt.item} amountYen={receipt.amountYen} />
      )}

      <div className="amount-line">
        <span className="muted">税込金額</span>
        <span className="amount">{formatYen(receipt.amountYen)}</span>
        <button type="button" className="text-link" onClick={() => navigate('/m/amount', { state: { fromConfirm: true } })}>
          修正
        </button>
      </div>

      <dl className="kv-list">
        <div className="kv-row">
          <dt>日付</dt>
          <dd className="kv-edit">
            <input
              className="field-input"
              type="date"
              value={receipt.date}
              aria-label="日付"
              onChange={(e) => updateActiveReceipt({ date: e.target.value })}
            />
          </dd>
        </div>
        <div className="kv-row">
          <dt>取引先</dt>
          <dd className="kv-edit">
            <input
              className="field-input"
              type="text"
              value={receipt.vendor}
              placeholder="取引先"
              aria-label="取引先"
              onChange={(e) => updateActiveReceipt({ vendor: e.target.value })}
            />
          </dd>
        </div>
        {receipt.item && (
          <div className="kv-row">
            <dt>品目</dt>
            <dd>{receipt.item}</dd>
          </div>
        )}
        <div className="kv-row">
          <dt>支払元</dt>
          <dd>
            <button type="button" className="text-link" onClick={() => setPaymentSheetOpen(true)}>
              {receipt.paymentSource}
            </button>
          </dd>
        </div>
        <div className="kv-row">
          <dt>用途</dt>
          <dd>
            <div className="segmented" role="radiogroup" aria-label="用途">
              {usageOptions.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={receipt.usage === option}
                  className={receipt.usage === option ? 'active' : ''}
                  onClick={() => updateActiveReceipt({ usage: option })}
                >
                  {option}
                </button>
              ))}
            </div>
          </dd>
        </div>
        <div className="kv-row">
          <dt>科目</dt>
          <dd className="kv-scroll">
            <AccountChips
              accounts={accounts}
              selected={receipt.account}
              onSelect={(account) => updateActiveReceipt({ account })}
            />
          </dd>
        </div>
      </dl>

      {submitError && (
        <div className="error-banner" role="alert">
          {submitError}
        </div>
      )}

      <div className="mobile-action-bar">
        <Button
          variant="secondary"
          disabled={submitting}
          onClick={() => {
            holdActiveReceipt();
            navigate('/m/pending');
          }}
        >
          あとで確認
        </Button>
        <Button className="action-main" disabled={submitting} onClick={() => void submit()}>
          {submitting ? '登録しています' : '登録する'}
        </Button>
      </div>

      {paymentSheetOpen && (
        <PaymentSheet
          selected={receipt.paymentSource}
          onClose={() => setPaymentSheetOpen(false)}
          onSelect={(paymentSource) => {
            updateActiveReceipt({ paymentSource });
            setPaymentSheetOpen(false);
          }}
        />
      )}
    </>
  );
}

function PaymentSheet({
  selected,
  onClose,
  onSelect,
}: {
  selected: string;
  onClose: () => void;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="sheet-backdrop" role="dialog" aria-label="支払元の選択">
      <div className="sheet">
        <h2 className="list-heading">支払元</h2>
        {paymentSources.map((source) => (
          <button
            key={source}
            type="button"
            className={`list-row sheet-option${selected === source ? ' selected' : ''}`}
            aria-pressed={selected === source}
            onClick={() => onSelect(source)}
          >
            <span>{source}</span>
            {selected === source && <span className="list-row-value">選択中</span>}
          </button>
        ))}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            閉じる
          </Button>
        </div>
      </div>
    </div>
  );
}
