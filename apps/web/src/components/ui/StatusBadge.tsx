import type { TransactionStatus } from '../../lib/types';

const tones: Record<TransactionStatus | '未照合' | '照合済み', string> = {
  要確認: 'badge-warn',
  入金済: 'badge-ok',
  請求済: 'badge-ok',
  登録済み: 'badge-ok',
  未照合: 'badge-warn',
  照合済み: 'badge-muted',
};

export function StatusBadge({ label }: { label: keyof typeof tones }) {
  return <span className={`badge ${tones[label]}`}>{label}</span>;
}