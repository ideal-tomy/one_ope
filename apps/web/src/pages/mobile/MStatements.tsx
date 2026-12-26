import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchStatements, type StatementsResponse } from '../../lib/api';
import { formatYen } from '../../lib/format';

type StatementRow = StatementsResponse['balanceSheet'][number];

function StatementRows({ rows }: { rows: StatementRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <Link key={row.code} to={`/m/gl/${row.accountId}`} className="list-row">
          <span>{row.name}</span>
          <span className="list-row-value">{formatYen(row.netDebitYen || row.netCreditYen)}</span>
        </Link>
      ))}
    </>
  );
}

export function MStatements() {
  const [data, setData] = useState<StatementsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchStatements()
      .then(setData)
      .catch(() => setError('決算資料を読めませんでした。'));
  }, []);

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {data && (
        <>
          <p className="page-note">税金等の調整前・{data.trialBalanced ? '貸借一致' : '貸借不一致'}</p>
          <section aria-labelledby="bs-title">
            <h2 id="bs-title" className="list-heading">
              貸借対照表
            </h2>
            <StatementRows rows={data.balanceSheet} />
          </section>
          <section aria-labelledby="pl-title">
            <h2 id="pl-title" className="list-heading">
              損益計算書
            </h2>
            <StatementRows rows={data.profitAndLoss} />
            <div className="list-row list-row-total">
              <span>税引前の利益</span>
              <span className="list-row-value">{formatYen(data.pretaxProfitYen)}</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
