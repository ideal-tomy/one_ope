import { Link } from 'react-router-dom';
import { SettingsPanel } from '../shared/SettingsPanel';

export function P08Settings() {
  return (
    <>
      <h2 className="page-title">設定</h2>
      <p className="muted">
        原本を探すときは <Link to="/pc/search">取引の検索</Link> を使います。
      </p>
      <SettingsPanel />
    </>
  );
}
