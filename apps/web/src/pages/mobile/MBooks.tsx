import { Link } from 'react-router-dom';

const links = [
  { to: '/m/ledger', label: '経費一覧' },
  { to: '/m/journal', label: '仕訳帳' },
  { to: '/m/gl', label: '元帳' },
  { to: '/m/accounts', label: '科目一覧' },
  { to: '/m/officers', label: '役員報酬' },
  { to: '/m/assets', label: '固定資産' },
  { to: '/m/statements', label: '決算資料' },
  { to: '/m/close', label: '締め' },
];

export function MBooks() {
  return (
    <div className="stack-8">
      {links.map((item) => (
        <Link key={item.to} to={item.to} className="tx-row">
          <span />
          <span>{item.label}</span>
          <span />
        </Link>
      ))}
    </div>
  );
}
