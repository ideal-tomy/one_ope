import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { formatShortDate, formatYen } from '../../lib/format';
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

  const reload = useCallback(async () => {
    const rows = await fetchInvoices();
    setList(rows);
    setSelected((prev) => rows.find((r) => r.id === prev?.id) ?? rows[0] ?? null);
  }, []);

  useEffect(() => {
    void reload().catch(() => setMessage('APIに接続できません'));
  }, [reload]);

  const createDemo = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await createInvoice({
        customerName: '青葉商事',
        salesDate: '2026-12-10',
        invoiceDate: '2026-12-10',
        dueDate: '2026-12-20',
        bankAccountId: 'bank-main',
        lines: [{ description: 'サイト制作', amountYen: 110_000, taxYen: 10_000 }],
      });
      await reload();
      setMessage(`請求を作成しました（${res.invoiceId.slice(0, 8)}）`);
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

      <div className="chip-row" style={{ marginBottom: 16 }}>
        <Button variant="secondary" disabled={busy} onClick={() => void createDemo()}>
          青葉商事 11万円を新規作成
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
                <td>{row.sales_date ? formatShortDate(row.sales_date) : '—'}</td>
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
                期日 {selected.due_date ? formatShortDate(selected.due_date) : '—'}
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
                    selected.sales_date ?? '2026-12-10',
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
                    receivedDate: '2026-12-20',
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