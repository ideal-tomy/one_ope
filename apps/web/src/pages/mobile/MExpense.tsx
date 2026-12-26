import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { fetchExpenseAccounts, type AccountRow } from '../../lib/booksApi';
import { registerManualExpense } from '../../lib/receiptApi';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function MExpense() {
  const navigate = useNavigate();
  const [date, setDate] = useState(todayIso);
  const [vendor, setVendor] = useState('');
  const [amountText, setAmountText] = useState('');
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [account, setAccount] = useState('消耗品費');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchExpenseAccounts().then(setAccounts);
  }, []);

  const submit = async () => {
    const amountYen = Math.round(Number(amountText));
    if (!date) {
      setError('日付を入力してください。');
      return;
    }
    if (!Number.isFinite(amountYen) || amountYen <= 0) {
      setError('金額を入力してください。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await registerManualExpense({
        transactionDate: date,
        vendorName: vendor,
        amountYen,
        accountName: account,
      });
      navigate('/m/calendar');
    } catch (err) {
      setError(err instanceof Error ? err.message : '登録に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="field-row">
        <div className="field-row-label">日付</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field-row-label">取引先</div>
        <div className="field-row-value">
          <input
            className="field-input"
            type="text"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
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
        <div className="field-row-label">科目</div>
        <div className="field-row-value chip-row">
          {accounts.map((row) => (
            <button
              key={row.id}
              type="button"
              className={`chip${account === row.name ? ' active' : ''}`}
              onClick={() => setAccount(row.name)}
            >
              {row.name}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <Button fullWidth disabled={busy} onClick={() => void submit()}>
          {busy ? '登録しています' : '登録する'}
        </Button>
      </div>
    </>
  );
}
