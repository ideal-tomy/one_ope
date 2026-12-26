import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchStatements,
  fetchTrialBalance,
  type StatementLine,
  type StatementsResponse,
  type TrialBalanceResponse,
} from '../../lib/api';
import { formatYen } from '../../lib/format';

export function P04Statements() {
  const [trial, setTrial] = useState<TrialBalanceResponse | null>(null);
  const [statements, setStatements] = useState<StatementsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([fetchTrialBalance(), fetchStatements()])
      .then(([tb, st]) => {
        setTrial(tb);
        setStatements(st);
      })
      .catch(() => setError('決算資料を読めませんでした。'));
  }, []);

  return (
    <>
      <h2 className="page-title">決算資料</h2>
      <p className="muted" style={{ marginBottom: 16 }}>
        <Link to="/pc/close">締めの確認</Link>
      </p>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {trial && (
        <>
          <h3>試算表</h3>
          <p className="muted">
            借方合計 {formatYen(trial.totalDebitYen)}　貸方合計 {formatYen(trial.totalCreditYen)}
            {trial.balanced ? '　一致' : '　不一致'}
          </p>
          <StatementTable rows={trial.lines} />
        </>
      )}
      {statements && (
        <div className="pc-split" style={{ marginTop: 16 }}>
          <div>
            <h3>貸借対照表</h3>
            <StatementTable rows={statements.balanceSheet} />
          </div>
          <div>
            <h3>損益計算書</h3>
            <StatementTable rows={statements.profitAndLoss} />
            <p style={{ marginTop: 8 }}>
              税金等の調整前　{formatYen(statements.pretaxProfitYen)}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function StatementTable({ rows }: { rows: StatementLine[] }) {
  if (rows.length === 0) {
    return <p>表示する行がありません</p>;
  }
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>科目</th>
          <th className="amount-cell">借方</th>
          <th className="amount-cell">貸方</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.code}>
            <td>
              <Link to={`/pc/ledger?view=gl&accountId=${row.accountId}`}>
                {row.code} {row.name}
              </Link>
            </td>
            <td className="amount-cell">{row.netDebitYen ? formatYen(row.netDebitYen) : ''}</td>
            <td className="amount-cell">{row.netCreditYen ? formatYen(row.netCreditYen) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
