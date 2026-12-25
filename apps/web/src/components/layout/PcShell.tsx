import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useDemo } from '../../lib/demoStore';
import './layout.css';

const items = [
  { path: '/pc/import', label: 'ホーム' },
  { path: '/pc/search', label: '取引' },
  { path: '/pc/reconcile', label: '明細照合' },
  { path: '/pc/invoices', label: '請求書' },
  { path: '/pc/ledger', label: '帳簿' },
  { path: '/pc/import', label: '役員報酬' },
  { path: '/pc/import', label: '固定資産' },
  { path: '/pc/statements', label: '決算資料' },
  { path: '/pc/settings', label: '設定' },
];

function useNarrowPc() {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return narrow;
}

export function PcShell() {
  const { state } = useDemo();
  const location = useLocation();
  const narrow = useNarrowPc();

  if (narrow) {
    return <Navigate to="/m/home" replace />;
  }

  const isActive = (label: string) => {
    if (label === '明細照合') {
      return location.pathname.startsWith('/pc/reconcile');
    }
    if (label === '請求書') {
      return location.pathname.startsWith('/pc/invoices');
    }
    if (label === '帳簿') {
      return location.pathname.startsWith('/pc/ledger');
    }
    if (label === '取引') {
      return location.pathname.startsWith('/pc/search');
    }
    if (label === '設定') {
      return location.pathname.startsWith('/pc/settings');
    }
    if (label === '決算資料') {
      return location.pathname.startsWith('/pc/statements');
    }
    if (label === 'ホーム') {
      return location.pathname === '/pc/import';
    }
    return false;
  };

  return (
    <div className="pc-shell">
      <aside className="pc-menu" aria-label="業務メニュー">
        {items.map((item) => (
          <NavLink
            key={item.label}
            to={item.path}
            className={isActive(item.label) ? 'active' : undefined}
          >
            {item.label}
          </NavLink>
        ))}
        <NavLink to="/m/home" style={{ marginTop: 16 }}>
          スマホ画面へ
        </NavLink>
      </aside>
      <div className="pc-main">
        <div className="pc-header">
          <h1 className="page-title" style={{ margin: 0 }}>
            日々の経理
          </h1>
          <div className="muted">
            {state.companyName}　{state.periodLabel}
          </div>
        </div>
        <Outlet />
      </div>
    </div>
  );
}
