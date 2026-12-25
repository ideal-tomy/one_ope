export async function openingBalancesBalanced(db: D1Database, periodId: string) {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(debit_yen), 0) AS debit_yen,
         COALESCE(SUM(credit_yen), 0) AS credit_yen
       FROM opening_balances
       WHERE period_id = ?`,
    )
    .bind(periodId)
    .first<{ debit_yen: number; credit_yen: number }>();

  const debit = row?.debit_yen ?? 0;
  const credit = row?.credit_yen ?? 0;
  return {
    balanced: debit === credit && debit > 0,
    debitYen: debit,
    creditYen: credit,
  };
}

export async function assertPeriodAllowsDate(
  db: D1Database,
  periodId: string,
  entryDate: string,
) {
  const period = await db
    .prepare('SELECT start_date, end_date, is_closed FROM periods WHERE id = ?')
    .bind(periodId)
    .first<{ start_date: string; end_date: string; is_closed: number }>();

  if (!period) {
    throw new Error('指定の事業年度が見つかりません');
  }
  if (period.is_closed) {
    throw new Error('締め済みの年度には仕訳を入れられません');
  }
  if (entryDate < period.start_date || entryDate > period.end_date) {
    throw new Error('仕訳日が事業年度の範囲外です');
  }
}