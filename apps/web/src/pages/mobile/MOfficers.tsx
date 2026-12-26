import { useEffect, useState } from 'react';
import { fetchOfficers, type OfficerPayment } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function MOfficers() {
  const [rows, setRows] = useState<OfficerPayment[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchOfficers()
      .then((data) => setRows(data.payments))
      .catch(() => setError('役員報酬を読めませんでした。'));
  }, []);

  const row = rows[0];

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <p className="muted">入力と承認はPCで行う。</p>
      {row && (
        <>
          <p>対象月 {row.targetMonth}</p>
          <p>総額 {formatYen(row.grossYen)}</p>
          <p>控除 {formatYen(row.deductionYen)}</p>
          <p>差引 {formatYen(row.netYen)}</p>
          <p>差額 {row.differenceYen === null ? '—' : formatYen(row.differenceYen)}</p>
          <p className="muted">{row.status === 'approved' ? '承認済' : '下書き'}</p>
        </>
      )}
      {!row && !error && <p>役員報酬はまだありません。</p>}
    </>
  );
}
