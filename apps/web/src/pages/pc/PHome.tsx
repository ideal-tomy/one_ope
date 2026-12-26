import { Link } from 'react-router-dom';

export function PHome() {
  return (
    <>
      <h2 className="page-title">管理</h2>
      <p className="muted">日々の登録はスマホで進めます。</p>
      <div className="stack-8" style={{ marginTop: 16 }}>
        <Link to="/pc/import">明細取込</Link>
        <Link to="/pc/search">原本検索</Link>
        <Link to="/pc/ledger">帳簿</Link>
        <Link to="/pc/officers">役員報酬</Link>
        <Link to="/pc/assets">固定資産</Link>
        <Link to="/pc/statements">決算資料</Link>
        <Link to="/pc/close">締め</Link>
        <Link to="/pc/reconcile">明細照合</Link>
        <Link to="/pc/settings">設定</Link>
        <Link to="/m/home">スマホ画面へ</Link>
      </div>
    </>
  );
}
