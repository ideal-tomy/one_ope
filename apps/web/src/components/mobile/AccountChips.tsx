import { useEffect, useRef } from 'react';
import type { AccountRow } from '../../lib/booksApi';

export function AccountChips({
  accounts,
  selected,
  onSelect,
}: {
  accounts: AccountRow[];
  selected: string;
  onSelect: (name: string) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    const active = row?.querySelector<HTMLElement>('.chip.active');
    if (row && active) row.scrollLeft = active.offsetLeft - row.offsetLeft;
    // 選ぶたびに横位置が動かないよう、科目一覧が届いたときだけ送る
  }, [accounts.length]);

  return (
    <div ref={rowRef} className="chip-row" role="radiogroup" aria-label="科目">
      {accounts.map((row) => (
        <button
          key={row.id}
          type="button"
          role="radio"
          aria-checked={selected === row.name}
          className={`chip${selected === row.name ? ' active' : ''}`}
          onClick={() => onSelect(row.name)}
        >
          {row.name}
        </button>
      ))}
    </div>
  );
}
