import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchTrialBalance } from '../../lib/api';
import { fetchSubsidiary } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function MGl() {
  const [rows, setRows] = useState<
    { accountId: string; name: string; netDebitYen: number; netCreditYen: number }[]
  >([]);
  const [sub, setSub] = useState<{ name: string; balanceYen: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([fetchTrialBalance(), fetchSubsidiary()])
      .then(([tb, subsidiary]) => {
        setRows(tb.lines);
        setSub(subsidiary.accounts);
      })
      .catch(() => setError('元帳を読めませんでした。'));
  }, []);

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {sub.length > 0 && (
        <section aria-labelledby="sub-title">
          <h2 id="sub-title" className="list-heading">
            補助残高
          </h2>
          {sub.map((row) => (
            <div key={row.name} className="list-row">
              <span>{row.name}</span>
              <span className="list-row-value">{formatYen(row.balanceYen)}</span>
            </div>
          ))}
        </section>
      )}
      <section aria-labelledby="gl-title">
        <h2 id="gl-title" className="list-heading">
          科目別
        </h2>
        {rows.map((row) => (
          <Link key={row.accountId} to={`/m/gl/${row.accountId}`} className="list-row">
            <span>{row.name}</span>
            <span className="list-row-value">{formatYen(row.netDebitYen || row.netCreditYen)}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
