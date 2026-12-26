import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchTrialBalance } from '../../lib/api';
import { fetchSubsidiary } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function MGl() {
  const [rows, setRows] = useState<
    { accountId: string; name: string; netDebitYen: number; netCreditYen: number }[]
  >([]);
  const [sub, setSub] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([fetchTrialBalance(), fetchSubsidiary()])
      .then(([tb, subsidiary]) => {
        setRows(tb.lines);
        setSub(subsidiary.accounts.map((row) => `${row.name} ${formatYen(row.balanceYen)}`).join('　'));
      })
      .catch(() => setError('元帳を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {sub && <p className="muted">{sub}</p>}
      {rows.map((row) => (
        <Link key={row.accountId} to={`/m/gl/${row.accountId}`} className="tx-row">
          <span />
          <span>{row.name}</span>
          <span className="amount-inline">{formatYen(row.netDebitYen || row.netCreditYen)}</span>
        </Link>
      ))}
    </>
  );
}
