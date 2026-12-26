import { useEffect, useMemo, useState } from 'react';
import { fetchExpenses, type ExpenseRow } from '../../lib/api';
import { fetchOriginalBlob } from '../../lib/collectApi';
import { formatListDate, formatYen } from '../../lib/format';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(ym: string, delta: number) {
  const [year, month] = ym.split('-').map(Number);
  const next = new Date(year, month - 1 + delta, 1);
  return monthKey(next);
}

export function MCalendar() {
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ mime: string; url: string } | null>(null);

  useEffect(() => {
    void fetchExpenses()
      .then((data) => {
        setRows(data.expenses);
        const latest = data.expenses.find((row) => row.transactionDate)?.transactionDate;
        if (latest) {
          setMonth(latest.slice(0, 7));
          setSelected(latest);
        }
      })
      .catch(() => setError('カレンダーを読めませんでした。'));
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const byDay = useMemo(() => {
    const map = new Map<string, ExpenseRow[]>();
    for (const row of rows) {
      if (!row.transactionDate?.startsWith(month)) continue;
      const list = map.get(row.transactionDate) ?? [];
      list.push(row);
      map.set(row.transactionDate, list);
    }
    return map;
  }, [rows, month]);

  const cells = useMemo(() => {
    const [year, monthNum] = month.split('-').map(Number);
    const first = new Date(year, monthNum - 1, 1);
    const lastDate = new Date(year, monthNum, 0).getDate();
    const pad = first.getDay();
    const items: Array<{ day: number | null; iso: string | null; total: number }> = [];
    for (let i = 0; i < pad; i += 1) items.push({ day: null, iso: null, total: 0 });
    for (let day = 1; day <= lastDate; day += 1) {
      const iso = `${month}-${String(day).padStart(2, '0')}`;
      const total = (byDay.get(iso) ?? []).reduce((sum, row) => sum + row.amountYen, 0);
      items.push({ day, iso, total });
    }
    return items;
  }, [month, byDay]);

  const selectedRows = selected ? (byDay.get(selected) ?? []) : [];
  const [year, monthNum] = month.split('-').map(Number);

  const openOriginal = async (row: ExpenseRow) => {
    if (!row.hasOriginal) return;
    try {
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview(await fetchOriginalBlob(row.id));
    } catch {
      setError('原本を開けませんでした。');
    }
  };

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <p className="muted">日付を押すと登録が見えます。</p>
      <div className="cal-nav">
        <button type="button" className="cal-nav-btn" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
          前月
        </button>
        <div>
          {year}年{monthNum}月
        </div>
        <button type="button" className="cal-nav-btn" onClick={() => setMonth((m) => shiftMonth(m, 1))}>
          次月
        </button>
      </div>
      <div className="cal-week">
        {WEEKDAYS.map((label) => (
          <div key={label}>{label}</div>
        ))}
      </div>
      <div className="cal-grid">
        {cells.map((cell, index) =>
          cell.iso ? (
            <button
              key={cell.iso}
              type="button"
              className={`cal-cell${selected === cell.iso ? ' selected' : ''}`}
              onClick={() => setSelected(cell.iso)}
            >
              <span>{cell.day}</span>
              {cell.total > 0 && (
                <span className="cal-amount">
                  {cell.total >= 10000
                    ? `${(cell.total / 10000).toFixed(cell.total % 10000 === 0 ? 0 : 1)}万`
                    : cell.total.toLocaleString('ja-JP')}
                </span>
              )}
            </button>
          ) : (
            <div key={`pad-${index}`} className="cal-cell empty" />
          ),
        )}
      </div>
      {selected && (
        <div className="cal-day">
          <div className="muted">{formatListDate(selected)}</div>
          {selectedRows.length === 0 && <p>この日の経費はありません。</p>}
          {selectedRows.map((row) => (
            <button
              key={row.id}
              type="button"
              className="tx-row tx-row-button"
              onClick={() => void openOriginal(row)}
            >
              <span>{row.transactionDate ? formatListDate(row.transactionDate) : '—'}</span>
              <span className="tx-row-main">{row.vendorName || '取引先未入力'}</span>
              <span className="amount-inline">{formatYen(row.amountYen)}</span>
            </button>
          ))}
        </div>
      )}
      {preview && preview.mime.startsWith('image/') && (
        <img src={preview.url} alt="原本" className="capture-preview-image compact" />
      )}
    </>
  );
}
