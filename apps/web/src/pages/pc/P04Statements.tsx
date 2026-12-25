import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import {
  fetchHealth,
  fetchStatements,
  fetchTrialBalance,
  postSampleJournal,
  type StatementsResponse,
  type TrialBalanceResponse,
} from '../../lib/api';
import { formatYen } from '../../lib/format';

export function P04Statements() {
  const [health, setHealth] = useState<string>('確認中…');
  const [trial, setTrial] = useState<TrialBalanceResponse | null>(null);
  const [statements, setStatements] = useState<StatementsResponse | null>(null);
  const [postMessage, setPostMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = async () => {
    setLoading(true);
    try {
      const h = await fetchHealth();
      setHealth(h.db ? `${h.companyName ?? '—'}（DB接続OK）` : 'DB未接続');
      setTrial(await fetchTrialBalance());
      setStatements(await fetchStatements());
    } catch (e) {
      setHealth(e instanceof Error ? e.message : 'APIに接続できません');
      setTrial(null);
      setStatements(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const postDemo = async () => {
    setPostMessage(null);
    try {
      const result = await postSampleJournal(`demo-journal-${Date.now()}`);
      setPostMessage(result.ok ? `仕訳を確定しました（${result.entryId ?? '重複'}）` : '失敗しました');
      await reload();
    } catch {
      setPostMessage('仕訳APIの呼び出しに失敗しました');
    }
  };

  return (
    <>
      <h2 className="page-title">帳簿（API）</h2>
      <p className="muted" style={{ marginBottom: 16 }}>
        工程01：D1の試算表と貸借対照表・損益計算書の仮集計。`wrangler dev` 経由で開いてください。
      </p>
      <p style={{ marginBottom: 16 }}>{health}</p>
      <div className="chip-row" style={{ marginBottom: 24 }}>
        <Button variant="secondary" onClick={() => void reload()} disabled={loading}>
          再読み込み
        </Button>
        <Button onClick={() => void postDemo()}>サンプル仕訳を1件入れる</Button>
      </div>
      {postMessage && <p className="muted">{postMessage}</p>}

      {trial && (
        <>
          <h3 style={{ marginTop: 24 }}>試算表</h3>
          <p className="muted">
            借方合計 {formatYen(trial.totalDebitYen)}／貸方合計 {formatYen(trial.totalCreditYen)}
            {trial.balanced ? '（一致）' : '（不一致）'}
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>コード</th>
                <th>科目</th>
                <th className="amount-cell">借方</th>
                <th className="amount-cell">貸方</th>
              </tr>
            </thead>
            <tbody>
              {trial.lines.map((row) => (
                <tr key={row.code}>
                  <td>{row.code}</td>
                  <td>{row.name}</td>
                  <td className="amount-cell">
                    {row.netDebitYen ? formatYen(row.netDebitYen) : ''}
                  </td>
                  <td className="amount-cell">
                    {row.netCreditYen ? formatYen(row.netCreditYen) : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {statements && (
        <div className="pc-split" style={{ marginTop: 32 }}>
          <div>
            <h3>貸借対照表（仮）</h3>
            <StatementTable rows={statements.balanceSheet} />
          </div>
          <div>
            <h3>損益計算書（仮）</h3>
            <StatementTable rows={statements.profitAndLoss} />
          </div>
        </div>
      )}
    </>
  );
}

function StatementTable({
  rows,
}: {
  rows: { code: string; name: string; netDebitYen: number; netCreditYen: number }[];
}) {
  if (rows.length === 0) {
    return <p className="muted">表示する行がありません</p>;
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
              {row.code} {row.name}
            </td>
            <td className="amount-cell">{row.netDebitYen ? formatYen(row.netDebitYen) : ''}</td>
            <td className="amount-cell">{row.netCreditYen ? formatYen(row.netCreditYen) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}