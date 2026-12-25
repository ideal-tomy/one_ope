import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { OcrField } from '../../components/mobile/OcrField';
import { RegistrationSteps } from '../../components/mobile/RegistrationSteps';
import { Button } from '../../components/ui/Button';
import { FieldRow } from '../../components/ui/FieldRow';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { useDemo } from '../../lib/demoStore';
import type { UsageKind } from '../../lib/types';
import { formatLongDate, formatYen } from '../../lib/format';

const accounts = ['消耗品費', '備品費', '事務用品費'];
const paymentSources = ['法人カード', '個人カード', '会社の現金', '自分の現金'];

export function M03Register() {
  const navigate = useNavigate();
  const { state, updateActiveReceipt, holdActiveReceipt, registerActiveReceipt } = useDemo();
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const receipt = state.activeReceipt;

  if (!receipt) {
    return (
      <>
        <RegistrationSteps current={3} />
        <p className="muted">確認中の領収書がありません。</p>
        <Button fullWidth onClick={() => navigate('/m/capture')}>
          領収書を撮る
        </Button>
        <Button variant="secondary" fullWidth onClick={() => navigate('/m/pending')}>
          確認待ちへ
        </Button>
      </>
    );
  }

  const vendor = state.scenarios.longVendorName
    ? 'デジタル商事株式会社　渋谷駅前サービスセンター'
    : receipt.vendor || '取引先未入力';

  const fromOcr = Boolean(receipt.documentId);

  return (
    <>
      <RegistrationSteps current={3} />
      <p className="muted">領収書と見比べて直せます。</p>

      {receipt.previewUrl ? (
        <img src={receipt.previewUrl} alt="" className="capture-preview-image compact" />
      ) : (
        <ReceiptPreview vendor={vendor} date={receipt.date} item={receipt.item} amountYen={receipt.amountYen} />
      )}

      <div className="amount-hero">
        <span className="muted">税込金額</span>
        <div className="amount-row">
          <div className="amount">{formatYen(receipt.amountYen)}</div>
          <Button variant="secondary" onClick={() => navigate('/m/amount')}>
            修正
          </Button>
        </div>
        {fromOcr && <p className="ocr-hint">読み取った金額です。違う場合は修正してください。</p>}
      </div>

      <div className="ocr-fields">
        <OcrField label="日付" fromOcr={fromOcr}>
          {receipt.date ? formatLongDate(receipt.date) : '未入力'}
        </OcrField>
        <OcrField label="取引先" fromOcr={fromOcr}>
          {vendor}
        </OcrField>
        <OcrField label="品目" fromOcr={fromOcr}>
          {receipt.item || '未入力'}
        </OcrField>
        {receipt.registrationNumber && (
          <OcrField label="登録番号" fromOcr={fromOcr}>
            {receipt.registrationNumber}
          </OcrField>
        )}
      </div>

      <FieldRow label="用途">
        <UsageToggle usage={receipt.usage} onChange={(usage) => updateActiveReceipt({ usage })} />
      </FieldRow>
      <FieldRow label="支払元">
        <button type="button" className="btn btn-ghost" onClick={() => setPaymentSheetOpen(true)}>
          {receipt.paymentSource}
        </button>
      </FieldRow>
      <FieldRow label="科目">
        {receipt.account} <span className="muted">候補</span>
      </FieldRow>
      <div className="chip-row" style={{ marginTop: 8 }}>
        {accounts.map((account) => (
          <button
            key={account}
            type="button"
            className={`chip${receipt.account === account ? ' active' : ''}`}
            onClick={() => updateActiveReceipt({ account })}
          >
            {account}
          </button>
        ))}
      </div>

      {submitError && (
        <div className="error-banner" role="alert">
          {submitError}
        </div>
      )}

      <div className="mobile-action-bar">
        <Button
          variant="secondary"
          fullWidth
          disabled={submitting}
          onClick={() => {
            holdActiveReceipt();
            navigate('/m/pending');
          }}
        >
          あとで確認
        </Button>
        <Button
          fullWidth
          disabled={submitting}
          onClick={() => {
            void (async () => {
              setSubmitError(null);
              setSubmitting(true);
              try {
                if (!receipt.amountYen || receipt.amountYen <= 0) {
                  navigate('/m/amount');
                  return;
                }
                await registerActiveReceipt({ vendor: receipt.vendor || vendor });
                navigate('/m/done');
              } catch {
                setSubmitError('登録できませんでした。通信を確認して、もう一度お試しください。');
              } finally {
                setSubmitting(false);
              }
            })();
          }}
        >
          {submitting ? '登録しています…' : '登録する'}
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

function UsageToggle({
  usage,
  onChange,
}: {
  usage: UsageKind;
  onChange: (u: UsageKind) => void;
}) {
  const options: UsageKind[] = ['仕事用', '私用', '両方'];
  return (
    <div className="usage-toggle">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={usage === option ? 'active' : ''}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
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
        <h2 className="page-title">支払元を選ぶ</h2>
        <div className="stack-8">
          {paymentSources.map((source) => (
            <button
              key={source}
              type="button"
              className={`btn btn-block${selected === source ? ' btn-primary' : ' btn-secondary'}`}
              onClick={() => onSelect(source)}
            >
              {source}
              {selected === source ? '（選択中）' : ''}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 16 }} />
        <Button variant="secondary" fullWidth onClick={onClose}>
          閉じる
        </Button>
      </div>
    </div>
  );
}