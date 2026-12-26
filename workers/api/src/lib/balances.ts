import { mergeOpeningAndPosted } from './statements';

export async function loadMergedBalances(db: D1Database, periodId: string) {
  const openings = await db
    .prepare(
      `SELECT a.id AS account_id, a.code, a.name, a.statement_section,
              ob.debit_yen, ob.credit_yen
       FROM opening_balances ob
       JOIN accounts a ON a.id = ob.account_id
       WHERE ob.period_id = ?`,
    )
    .bind(periodId)
    .all<{
      account_id: string;
      code: string;
      name: string;
      statement_section: string;
      debit_yen: number;
      credit_yen: number;
    }>();

  const posted = await db
    .prepare(
      `SELECT a.id AS account_id, a.code, a.name, a.statement_section,
            COALESCE(SUM(jl.debit_yen), 0) AS debit_yen,
            COALESCE(SUM(jl.credit_yen), 0) AS credit_yen
     FROM journal_entries je
     JOIN journal_lines jl ON jl.entry_id = je.id
     JOIN accounts a ON a.id = jl.account_id
     WHERE je.period_id = ? AND je.status = 'posted'
     GROUP BY a.id, a.code, a.name, a.statement_section`,
    )
    .bind(periodId)
    .all<{
      account_id: string;
      code: string;
      name: string;
      statement_section: string;
      debit_yen: number;
      credit_yen: number;
    }>();

  return mergeOpeningAndPosted(openings.results ?? [], posted.results ?? []);
}

export async function postJournal(
  db: D1Database,
  input: {
    periodId: string;
    entryDate: string;
    memo: string;
    actorId: string;
    idempotencyKey: string;
    lines: { accountId: string; debitYen: number; creditYen: number; description?: string }[];
  },
): Promise<{ duplicate: boolean; entryId: string | null }> {
  const keyResult = await db
    .prepare(
      `INSERT INTO idempotency_keys (key, scope) VALUES (?, 'journal_post')
       ON CONFLICT(key) DO NOTHING`,
    )
    .bind(input.idempotencyKey)
    .run();

  if (keyResult.meta.changes === 0) {
    const existing = await db
      .prepare(
        `SELECT entity_id FROM audit_events
         WHERE action = 'journal_posted' AND after_json LIKE ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(`%"idempotencyKey":"${input.idempotencyKey}"%`)
      .first<{ entity_id: string }>();
    return { duplicate: true, entryId: existing?.entity_id ?? null };
  }

  const entryId = crypto.randomUUID();
  const statements = [
    db
      .prepare(
        `INSERT INTO journal_entries (id, period_id, entry_date, status, memo)
         VALUES (?, ?, ?, 'posted', ?)`,
      )
      .bind(entryId, input.periodId, input.entryDate, input.memo),
    ...input.lines.map((line, index) =>
      db
        .prepare(
          `INSERT INTO journal_lines (id, entry_id, line_no, account_id, debit_yen, credit_yen, description)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          entryId,
          index + 1,
          line.accountId,
          line.debitYen,
          line.creditYen,
          line.description ?? null,
        ),
    ),
    db
      .prepare(
        `INSERT INTO audit_events (id, company_id, actor_id, action, entity_type, entity_id, after_json)
         VALUES (?, 'co-minato', ?, 'journal_posted', 'journal_entry', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.actorId,
        entryId,
        JSON.stringify({ periodId: input.periodId, idempotencyKey: input.idempotencyKey }),
      ),
  ];

  const results = await db.batch(statements);
  if (results.some((r) => !r.success)) {
    throw new Error('仕訳の確定に失敗しました');
  }
  return { duplicate: false, entryId };
}
