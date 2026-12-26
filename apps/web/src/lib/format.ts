const yenFormatter = new Intl.NumberFormat('ja-JP');

export function formatYen(value: number): string {
  return `${yenFormatter.format(value)}円`;
}

export function formatShortDate(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${Number(month)}/${Number(day)}`;
}

export function formatListDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${year}/${Number(month)}/${Number(day)}`;
}

export function journalTitle(memo: string | null | undefined, fallback: string): string {
  if (!memo) return fallback;
  if (/^(領収書|手入力|売上|入金) [0-9a-f]{8}$/i.test(memo)) return fallback;
  if (/^減価償却 asset-/.test(memo)) return fallback;
  return memo;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function formatLongDateSafe(iso: string) {
  if (!iso) return '未入力';
  return formatLongDate(iso);
}

export function formatLongDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${year}年${Number(month)}月${Number(day)}日`;
}