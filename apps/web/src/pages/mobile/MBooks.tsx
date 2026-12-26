import { Link } from 'react-router-dom';

const groups = [
  {
    title: '記録',
    links: [
      { to: '/m/ledger', label: '経費一覧' },
      { to: '/m/journal', label: '仕訳帳' },
      { to: '/m/gl', label: '元帳' },
      { to: '/m/accounts', label: '科目一覧' },
    ],
  },
  {
    title: '台帳',
    links: [
      { to: '/m/officers', label: '役員報酬' },
      { to: '/m/assets', label: '固定資産' },
    ],
  },
  {
    title: '期末',
    links: [
      { to: '/m/statements', label: '決算資料' },
      { to: '/m/close', label: '締め' },
    ],
  },
  {
    title: '売上と明細',
    links: [
      { to: '/m/sales', label: '売上を入力' },
      { to: '/m/invoices', label: '請求書' },
      { to: '/m/reconcile', label: '明細照合' },
      { to: '/m/search', label: '原本を探す' },
    ],
  },
  {
    title: 'その他',
    links: [{ to: '/m/settings', label: '設定' }],
  },
];

export function MBooks() {
  return (
    <div className="home-stack">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="list-heading">{group.title}</h2>
          {group.links.map((item) => (
            <Link key={item.to} to={item.to} className="list-row">
              <span>{item.label}</span>
              <span className="list-row-chevron" aria-hidden>
                ›
              </span>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
