import { useEffect, useState } from 'react';
import { fetchOfficers, type OfficerPayment } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

function monthLabel(targetMonth: string) {
  const [year, month] = targetMonth.split('-');
  return `${year}年${Number(month)}月`;
}

export function MOfficers() {
  const [rows, setRows] = useState<OfficerPayment[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchOfficers()
      .then((data) => setRows(data.payments))
      .catch(() => setError('役員報酬を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <p className="page-note">入力と承認はPCで行います。</p>
      {rows.map((row) => (
        <div key={row.id} className="entry">
          <div className="entry-line">
            <span className="entry-title">{monthLabel(row.targetMonth)}</span>
            <span className={row.status === 'approved' ? '' : 'list-row-attention'}>
              {row.status === 'approved' ? '承認済' : '下書き'}
            </span>
          </div>
          <div className="entry-line entry-sub">
            <span>
              総額 {formatYen(row.grossYen)}・控除 {formatYen(row.deductionYen)}
            </span>
            <span>差引 {formatYen(row.netYen)}</span>
          </div>
        </div>
      ))}
      {rows.length === 0 && !error && <p>役員報酬はまだありません。</p>}
    </>
  );
}
