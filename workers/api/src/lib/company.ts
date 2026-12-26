export const DEMO_COMPANY_ID = 'co-minato';
export const DEFAULT_PERIOD_ID = 'per-2026-12';
export const NEXT_PERIOD_ID = 'per-2027-12';

export const EXPENSE_ACCOUNT_IDS = [
  'acc-supplies',
  'acc-bank-fee',
  'acc-officer',
  'acc-welfare',
  'acc-travel',
  'acc-comm',
  'acc-rent',
  'acc-entertain',
  'acc-utility',
  'acc-dep',
  'acc-tax',
  'acc-misc',
] as const;

export function ownsR2Key(companyId: string, r2Key: string | null | undefined): boolean {
  return Boolean(r2Key && r2Key.startsWith(`${companyId}/`));
}

export function monthsInclusive(fromDate: string, toDate: string): number {
  const [fy, fm] = fromDate.split('-').map(Number);
  const [ty, tm] = toDate.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

export function clampMonthsInPeriod(
  inServiceOn: string,
  periodStart: string,
  periodEnd: string,
): number {
  const start = inServiceOn > periodStart ? inServiceOn : periodStart;
  if (start > periodEnd) return 0;
  return Math.max(0, monthsInclusive(start, periodEnd));
}
