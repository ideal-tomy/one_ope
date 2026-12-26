import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { HomeIcon } from '../mobile/HomeIcons';
import './layout.css';

const ACTION_BAR_PATHS = new Set(['/m/capture', '/m/capture/preview', '/m/confirm', '/m/amount']);

function canGoBackInApp() {
  const state = window.history.state as { idx?: number } | null;
  return typeof state?.idx === 'number' ? state.idx > 0 : window.history.length > 1;
}

function MobileBack() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (pathname === '/m/home') return null;

  return (
    <button
      type="button"
      className="mobile-back"
      onClick={() => {
        if (canGoBackInApp()) navigate(-1);
        else navigate('/m/home');
      }}
    >
      <span className="mobile-back-pill">
        <HomeIcon name="chevron" />
        戻る
      </span>
    </button>
  );
}

function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? 'active' : undefined;
}

const SCREEN: Record<string, { title: string; company?: boolean }> = {
  '/m/home': { title: '2026年の経理', company: true },
  '/m/pending': { title: '確認待ち' },
  '/m/sales': { title: '売上を入力' },
  '/m/done': { title: '登録しました' },
  '/m/ledger': { title: '経費一覧' },
  '/m/books': { title: '帳簿' },
  '/m/journal': { title: '仕訳帳' },
  '/m/accounts': { title: '科目一覧' },
  '/m/gl': { title: '元帳' },
  '/m/officers': { title: '役員報酬' },
  '/m/assets': { title: '固定資産' },
  '/m/statements': { title: '決算資料' },
  '/m/close': { title: '締め' },
  '/m/search': { title: '原本を探す' },
  '/m/settings': { title: '設定' },
  '/m/reconcile': { title: '明細照合' },
  '/m/invoices': { title: '請求書' },
  '/m/capture': { title: '領収書を登録' },
  '/m/capture/preview': { title: '原本の確認' },
  '/m/confirm': { title: '内容の確認' },
  '/m/amount': { title: '金額の確認' },
  '/m/expense': { title: '経費を手入力' },
  '/m/calendar': { title: 'カレンダー' },
};

function screenFor(pathname: string) {
  if (pathname.startsWith('/m/gl/')) return { title: '元帳' };
  return SCREEN[pathname] ?? { title: '' };
}

export function MobileShell() {
  const { pathname } = useLocation();
  const screen = screenFor(pathname);
  const withActionBar = ACTION_BAR_PATHS.has(pathname);
  const shellClass = [
    'mobile-shell',
    'mobile-shell-with-nav',
    withActionBar ? 'mobile-shell-with-action' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClass}>
      <header className="mobile-header">
        <MobileBack />
        {screen.title && <h1>{screen.title}</h1>}
        {screen.company && <div className="mobile-company">ideal</div>}
      </header>
      <main className={`mobile-main${withActionBar ? ' mobile-main-with-action' : ''}`}>
        <Outlet />
      </main>
      <nav className="mobile-bottom-nav" aria-label="メインメニュー">
        <NavLink to="/m/home" end className={navClass}>
          <HomeIcon name="home" nav />
          ホーム
        </NavLink>
        <NavLink to="/m/calendar" className={navClass}>
          <HomeIcon name="calendar" nav />
          カレンダー
        </NavLink>
        <NavLink to="/m/pending" className={navClass}>
          <HomeIcon name="pending" nav />
          確認
        </NavLink>
        <NavLink to="/m/capture" className={navClass}>
          <HomeIcon name="camera" nav />
          登録
        </NavLink>
      </nav>
    </div>
  );
}
