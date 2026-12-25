import { SearchPanel } from '../shared/SearchPanel';

export function PSearch() {
  return (
    <>
      <h2 className="page-title">原本を探す</h2>
      <p className="muted">日付、金額、取引先を組み合わせて原本を開きます。</p>
      <SearchPanel />
    </>
  );
}
