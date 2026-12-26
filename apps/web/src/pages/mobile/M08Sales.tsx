import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { todayIso } from '../../lib/format';
import { isBackendAvailable } from '../../lib/receiptApi';
import { createInvoice, recognizeSales } from '../../lib/invoiceApi';

export function M08Sales() {
  const [customerName, setCustomerName] = useState('');
  const [salesDate, setSalesDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const registerSales = async () => {
    const amountYen = Math.round(Number(amountText));
    if (!customerName.trim()) {
      setError('取引先を入力してください。');
      return;
    }
    if (!salesDate) {
      setError('売上日を入力してください。');
      return;
    }
    if (!Number.isFinite(amountYen) || amountYen <= 0) {
      setError('金額を入力してください。');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (!(await isBackendAvailable())) {
        setError('接続できませんでした。');
        return;
      }
      const { invoiceId } = await createInvoice({
        customerName: customerName.trim(),
        salesDate,
        invoiceDate: salesDate,
        dueDate: dueDate || salesDate,
        bankAccountId: 'bank-main',
        lines: [{ description: description.trim() || '売上', amountYen }],
      });
      await recognizeSales(invoiceId, `m-sales-${invoiceId}`, salesDate);
      setMessage('売上を計上しました。請求書の発行は別の操作です。');
    } catch {
      setError('登録に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="field-row">
        <div className="field-row-label">取引先</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field-row-label">売上日</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="date"
            value={salesDate}
            onChange={(e) => setSalesDate(e.target.value)}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field-row-label">内容</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field-row-label">金額</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="number"
            inputMode="numeric"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field-row-label">支払期日</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
      </div>
      <p className="muted">入金と請求書の発行は、計上のあとで行います。</p>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {message && <p>{message}</p>}
      <div style={{ marginTop: 16 }}>
        <Button fullWidth disabled={busy} onClick={() => void registerSales()}>
          {busy ? '登録しています' : '売上を計上する'}
        </Button>
      </div>
      <div className="text-link-row">
        <Link to="/m/invoices" className="text-link">
          請求書を見る
        </Link>
      </div>
    </>
  );
}
