import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { formatShortDate, formatYen } from '../../lib/format';
import {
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

export function MInvoices() {
  const [list, setList] = useState<InvoiceSummary[]>([]);
  const [selected, setSelected] = useState<InvoiceSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const rows = await fetchInvoices();
    setList(rows);
    setSelected((prev) => rows.find((row) => row.id === prev?.id) ?? rows[0] ?? null);
  }, []);

  useEffect(() => {
    void reload().catch(() => setMessage('請求を読み込めませんでした。'));
  }, [reload]);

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

  const nextAction = selected
    ? !selected.sales_journal_entry_id
      ? 'sales'
      : selected.status !== 'paid'
        ? 'pay'
        : selected.issue_version
          ? 'done'
          : 'issue'
    : null;

  return (
    <>
      <p className="muted">発行だけでは仕訳は増えません。</p>
      {message && <p>{message}</p>}

      {list.length === 0 ? (
        <p className="muted">請求はまだありません。売上を計上するとここに出ます。</p>
      ) : (
        list.map((row) => (
          <button
            key={row.id}
            type="button"
            className={`mobile-list-row${selected?.id === row.id ? ' selected' : ''}`}
            onClick={() => setSelected(row)}
          >
            <span>
              <strong>{row.customer_name}</strong>
              <div className="tx-row-meta">
                {row.sales_date ? formatShortDate(row.sales_date) : '—'}　
                {STATUS_LABEL[row.status] ?? row.status}
              </div>
            </span>
            <span className="amount-inline">{formatYen(row.total_yen)}</span>
          </button>
        ))
      )}

      {selected && (
        <section className="panel stack-8" style={{ marginTop: 16 }}>
          <strong>{selected.customer_name}</strong>
          <p className="muted">
            期日 {selected.due_date ? formatShortDate(selected.due_date) : '—'}
          </p>
          <p>合計 {formatYen(selected.total_yen)}</p>
          {nextAction === 'sales' && (
            <Button
              fullWidth
              disabled={busy}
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
          )}
          {nextAction === 'pay' && (
            <Button
              fullWidth
              disabled={busy}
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
          )}
          {(nextAction === 'issue' || nextAction === 'done' || selected.issue_version === 0) && (
            <Button
              fullWidth
              variant={nextAction === 'issue' ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await issueInvoice(selected.id, `issue-${selected.id}-${selected.issue_version + 1}`);
                  setMessage('請求書を発行しました。仕訳は増えていません。');
                })
              }
            >
              請求書を発行
            </Button>
          )}
          {selected.issue_version > 0 && (
            <a href={`/api/invoices/${selected.id}/issue-file`} className="muted">
              発行控えを見る
            </a>
          )}
        </section>
      )}
    </>
  );
}
