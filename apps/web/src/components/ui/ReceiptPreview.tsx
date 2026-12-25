import { formatLongDate, formatYen } from '../../lib/format';

type Props = {
  vendor: string;
  date: string;
  item: string;
  amountYen: number;
  blurAmount?: boolean;
};

export function ReceiptPreview({ vendor, date, item, amountYen, blurAmount }: Props) {
  return (
    <div className="receipt-paper" aria-label="領収書プレビュー">
      <div className="receipt-shop">{vendor}</div>
      <div className="receipt-date">{formatLongDate(date)}</div>
      <div className="receipt-item">{item}</div>
      <div className={`receipt-total${blurAmount ? ' receipt-blur' : ''}`}>
        合計 {formatYen(amountYen)}
      </div>
    </div>
  );
}