import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ReceiptPreview } from '../../components/ui/ReceiptPreview';
import { Button } from '../../components/ui/Button';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';

type Tab = 'journal' | 'ledger' | 'trial';

export function P03Ledger() {
  const { state } = useDemo();
  const [tab, setTab] = useState<Tab>('ledger');
  const [selectedLineId, setSelectedLineId] = useState('led-mouse');
  const line = state.ledgerLines.find((l) => l.id === selectedLineId) ?? state.ledgerLines[0];
  const tx = state.transactions.find((t) => t.id === line?.transactionId);

  return (
    <>
      <h2 className="page-title">総勘定元帳</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        <Link to="/pc/statements">試算表・決算帳票（API）</Link>
      </p>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        <TabChip label="仕訳帳" active={tab === 'journal'} onClick={() => setTab('journal')} />
        <TabChip label="総勘定元帳" active={tab === 'ledger'} onClick={() => setTab('ledger')} />
        <TabChip label="試算表" active={tab === 'trial'} onClick={() => setTab('trial')} />
      </div>
      <div className="pc-split">
        <div>
          <div className="muted" style={{ marginBottom: 8 }}>
            科目：{line?.account ?? '消耗品費'}
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>日付</th>
                <th>摘要</th>
                <th>相手科目</th>
                <th className="amount-cell">借方</th>
                <th className="amount-cell">貸方</th>
                <th className="amount-cell">残高</th>
              </tr>
            </thead>
            <tbody>
              {state.ledgerLines.map((row) => (
                <tr
                  key={row.id}
                  className={selectedLineId === row.id ? 'selected' : ''}
                  onClick={() => setSelectedLineId(row.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>{formatShortDate(row.date)}</td>
                  <td>{row.summary}</td>
                  <td>{row.counterAccount}</td>
                  <td className="amount-cell">{row.debitYen ? formatYen(row.debitYen) : ''}</td>
                  <td className="amount-cell">{row.creditYen ? formatYen(row.creditYen) : ''}</td>
                  <td className="amount-cell">{formatYen(row.balanceYen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside className="panel">
          <div className="muted">原本</div>
          {tx && (
            <ReceiptPreview
              vendor={tx.vendor}
              date={tx.date}
              item={tx.item ?? 'マウス'}
              amountYen={tx.amountYen}
            />
          )}
          <p>取引先：{line?.vendor}</p>
          <p className="muted">登録履歴（デモ）</p>
          <Button variant="secondary">訂正する</Button>
        </aside>
      </div>
    </>
  );
}

function TabChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`chip${active ? ' active' : ''}`} onClick={onClick}>
      {label}
    </button>
  );
}