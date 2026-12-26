import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { formatListDate, formatYen, todayIso } from '../../lib/format';
import {
  createInvoice,
  fetchInvoices,
  issueInvoice,
  receivePayment,
  recognizeSales,
  type InvoiceSummary,
} from '../../lib/invoiceApi';

const STATUS_LABEL: Record<string, string> = {
  draft: '下書き',
  issued: '発行済',
  sales_recognized: '売上計上済',
  partially_paid: '一部入金',
  paid: '入金済',
};

export function P05Invoices() {
  const [list, setList] = useState<InvoiceSummary[]>([]);
  const [selected, setSelected] = useState<InvoiceSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [salesDate, setSalesDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');

  const reload = useCallback(async () => {
    const rows = await fetchInvoices();
    setList(rows);
    setSelected((prev) => rows.find((r) => r.id === prev?.id) ?? rows[0] ?? null);
  }, []);

  useEffect(() => {
    void reload().catch(() => setMessage('接続できませんでした。'));
  }, [reload]);

  const createInvoiceFromForm = async () => {
    const amountYen = Math.round(Number(amountText));
    if (!customerName.trim()) {
      setMessage('取引先を入力してください。');
      return;
    }
    if (!Number.isFinite(amountYen) || amountYen <= 0) {
      setMessage('金額を入力してください。');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await createInvoice({
        customerName: customerName.trim(),
        salesDate,
        invoiceDate: salesDate,
        dueDate: dueDate || salesDate,
        bankAccountId: 'bank-main',
        lines: [{ description: description.trim() || '売上', amountYen }],
      });
      setCustomerName('');
      setDescription('');
      setAmountText('');
      await reload();
      setMessage('請求を作成しました。');
    } catch {
      setMessage('作成に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="page-title">請求書・売上</h2>
      <p className="muted">
        発行だけでは仕訳は増えません。売上計上と入金は、それぞれ別の操作です。
      </p>

      <div className="panel stack-8" style={{ marginBottom: 16 }}>
        <label>
          取引先
          <input
            className="field-input"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />
        </label>
        <label>
          売上日
          <input
            className="field-input"
            type="date"
            value={salesDate}
            onChange={(e) => setSalesDate(e.target.value)}
          />
        </label>
        <label>
          内容
          <input
            className="field-input"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          金額
          <input
            className="field-input"
            type="number"
            inputMode="numeric"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
          />
        </label>
        <label>
          支払期日
          <input
            className="field-input"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </label>
        <Button disabled={busy} onClick={() => void createInvoiceFromForm()}>
          請求を作成
        </Button>
      </div>

      {message && <p className="muted">{message}</p>}

      <div className="pc-split">
        <table className="data-table">
          <thead>
            <tr>
              <th>請求先</th>
              <th>売上日</th>
              <th className="amount-cell">金額</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              <tr
                key={row.id}
                className={selected?.id === row.id ? 'selected' : ''}
                onClick={() => setSelected(row)}
                style={{ cursor: 'pointer' }}
              >
                <td>{row.customer_name}</td>
                <td>{row.sales_date ? formatListDate(row.sales_date) : '—'}</td>
                <td className="amount-cell">{formatYen(row.total_yen)}</td>
                <td>
                  <span className="badge badge-muted">
                    {STATUS_LABEL[row.status] ?? row.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {selected && (
          <aside className="panel stack-8">
            <div>
              <strong>{selected.customer_name}</strong>
              <p className="muted">
                期日 {selected.due_date ? formatListDate(selected.due_date) : '—'}
              </p>
            </div>
            <p>合計 {formatYen(selected.total_yen)}</p>
            <p className="muted">
              発行版: {selected.issue_version || '未発行'}
              {selected.sales_journal_entry_id ? '　売上仕訳あり' : ''}
            </p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await issueInvoice(selected.id, `issue-${selected.id}`);
                  setMessage('請求書を発行しました（控えをR2に保存）。仕訳は増えていません。');
                })
              }
            >
              請求書を発行
            </Button>
            <a href={`/api/invoices/${selected.id}/issue-file`} className="muted">
              発行控えをダウンロード
            </a>
            <Button
              disabled={busy || !!selected.sales_journal_entry_id}
              onClick={() =>
                void run(async () => {
                  await recognizeSales(
                    selected.id,
                    `sales-${selected.id}`,
                    selected.sales_date ?? todayIso(),
                  );
                  setMessage('売上を計上しました（売掛金／売上高）。');
                })
              }
            >
              売上を計上
            </Button>
            <Button
              disabled={busy || !selected.sales_journal_entry_id || selected.status === 'paid'}
              onClick={() =>
                void run(async () => {
                  await receivePayment(selected.id, {
                    idempotencyKey: `recv-${selected.id}`,
                    receivedDate: todayIso(),
                    amountYen: selected.total_yen,
                  });
                  setMessage('入金を登録しました（普通預金／売掛金）。');
                })
              }
            >
              全額入金
            </Button>
          </aside>
        )}
      </div>
    </>
  );
}