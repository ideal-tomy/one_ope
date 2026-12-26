import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchStatements, type StatementsResponse } from '../../lib/api';
import { formatYen } from '../../lib/format';

export function MStatements() {
  const [data, setData] = useState<StatementsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchStatements()
      .then(setData)
      .catch(() => setError('決算資料を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {data && (
        <>
          <p className="muted">{data.trialBalanced ? '貸借一致' : '貸借不一致'}</p>
          <p>貸借対照表</p>
          {data.balanceSheet.map((row) => (
            <Link key={row.code} to={`/m/gl/${row.accountId}`} className="tx-row">
              <span />
              <span>{row.name}</span>
              <span className="amount-inline">{formatYen(row.netDebitYen || row.netCreditYen)}</span>
            </Link>
          ))}
          <p style={{ marginTop: 16 }}>損益計算書</p>
          {data.profitAndLoss.map((row) => (
            <Link key={row.code} to={`/m/gl/${row.accountId}`} className="tx-row">
              <span />
              <span>{row.name}</span>
              <span className="amount-inline">{formatYen(row.netDebitYen || row.netCreditYen)}</span>
            </Link>
          ))}
          <p style={{ marginTop: 8 }}>税金等の調整前 {formatYen(data.pretaxProfitYen)}</p>
        </>
      )}
    </>
  );
}
