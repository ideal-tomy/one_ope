import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FieldRow } from '../../components/ui/FieldRow';
import { isBackendAvailable } from '../../lib/receiptApi';
import { createInvoice, recognizeSales } from '../../lib/invoiceApi';

export function M08Sales() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const registerSales = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (!(await isBackendAvailable())) {
        setMessage('APIに接続できません。`npm run dev` で起動してください。');
        return;
      }
      const { invoiceId } = await createInvoice({
        customerName: '青葉商事',
        salesDate: '2026-12-10',
        invoiceDate: '2026-12-10',
        dueDate: '2026-12-20',
        bankAccountId: 'bank-main',
        lines: [{ description: 'サイト制作', amountYen: 110_000, taxYen: 10_000 }],
      });
      await recognizeSales(invoiceId, `m-sales-${invoiceId}`, '2026-12-10');
      setMessage('売上を計上しました。請求書の発行は仕訳に含めていません。');
    } catch {
      setMessage('登録に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="muted">売上計上と請求書発行は分けます。</p>
      <FieldRow label="取引先">青葉商事</FieldRow>
      <FieldRow label="売上日">2026年12月10日</FieldRow>
      <FieldRow label="内容">サイト制作</FieldRow>
      <FieldRow label="売上金額">
        <span className="amount-inline">110,000円</span>
      </FieldRow>
      <FieldRow label="入金状況">未入金（入金は別操作）</FieldRow>
      <FieldRow label="支払期日">2026年12月20日</FieldRow>
      <p className="muted">請求書の発行は別操作です。</p>
      {message && <p>{message}</p>}
      <div className="stack-8" style={{ marginTop: 16 }}>
        <Button fullWidth disabled={busy} onClick={() => void registerSales()}>
          {busy ? '登録しています…' : '売上を計上する'}
        </Button>
        <Button variant="secondary" fullWidth onClick={() => navigate('/m/invoices')}>
          請求書を発行
        </Button>
      </div>
    </>
  );
}