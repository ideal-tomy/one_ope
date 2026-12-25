const yenFormatter = new Intl.NumberFormat('ja-JP');

export function formatYen(value: number): string {
  return `${yenFormatter.format(value)}円`;
}

export function formatShortDate(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${Number(month)}/${Number(day)}`;
}

export function formatLongDateSafe(iso: string) {
  if (!iso) return '未入力';
  return formatLongDate(iso);
}

export function formatLongDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${year}年${Number(month)}月${Number(day)}日`;
}