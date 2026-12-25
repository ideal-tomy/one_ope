import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import './layout.css';

function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? 'active' : undefined;
}

const SCREEN: Record<string, { title: string; company?: boolean }> = {
  '/m/home': { title: '12月の経理', company: true },
  '/m/pending': { title: '確認待ち' },
  '/m/sales': { title: '売上を入力' },
  '/m/done': { title: '登録しました' },
  '/m/ledger': { title: '帳簿' },
  '/m/search': { title: '原本を探す' },
  '/m/settings': { title: '設定' },
  '/m/reconcile': { title: '明細照合' },
  '/m/invoices': { title: '請求書' },
  '/m/capture': { title: '領収書を登録' },
  '/m/capture/preview': { title: '原本の確認' },
  '/m/confirm': { title: '内容の確認' },
  '/m/amount': { title: '金額の確認' },
};

type Props = {
  hideNav?: boolean;
  withActionBar?: boolean;
  backTo?: string;
  backLabel?: string;
};

export function MobileShell({
  hideNav = false,
  withActionBar = false,
  backTo,
  backLabel = '戻る',
}: Props) {
  const { pathname } = useLocation();
  const screen = SCREEN[pathname] ?? { title: '' };

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        {backTo && (
          <Link to={backTo} className="mobile-back">
            {backLabel}
          </Link>
        )}
        {screen.title && <h1>{screen.title}</h1>}
        {screen.company && <div className="mobile-company">ideal</div>}
      </header>
      <main className={`mobile-main${withActionBar ? ' mobile-main-with-action' : ''}`}>
        <Outlet />
      </main>
      {!hideNav && (
        <nav className="mobile-bottom-nav" aria-label="メインメニュー">
          <NavLink to="/m/home" end className={navClass}>
            ホーム
          </NavLink>
          <NavLink to="/m/ledger" className={navClass}>
            帳簿
          </NavLink>
          <NavLink to="/m/pending" className={navClass}>
            確認
          </NavLink>
          <NavLink to="/m/capture" className={navClass}>
            登録
          </NavLink>
        </nav>
      )}
    </div>
  );
}
