export type AccountBalanceRow = {
  accountId: string;
  code: string;
  name: string;
  statementSection: string;
  debitYen: number;
  creditYen: number;
};

export type TrialBalanceLine = AccountBalanceRow & {
  netDebitYen: number;
  netCreditYen: number;
};

function netFromDebitCredit(debit: number, credit: number) {
  const net = debit - credit;
  if (net >= 0) {
    return { netDebitYen: net, netCreditYen: 0 };
  }
  return { netDebitYen: 0, netCreditYen: -net };
}

export function mergeOpeningAndPosted(
  openings: {
    account_id: string;
    code: string;
    name: string;
    statement_section: string;
    debit_yen: number;
    credit_yen: number;
  }[],
  posted: {
    account_id: string;
    code: string;
    name: string;
    statement_section: string;
    debit_yen: number;
    credit_yen: number;
  }[],
): AccountBalanceRow[] {
  const map = new Map<string, AccountBalanceRow>();

  for (const row of openings) {
    map.set(row.account_id, {
      accountId: row.account_id,
      code: row.code,
      name: row.name,
      statementSection: row.statement_section,
      debitYen: row.debit_yen,
      creditYen: row.credit_yen,
    });
  }

  for (const row of posted) {
    const existing = map.get(row.account_id);
    if (existing) {
      existing.debitYen += row.debit_yen;
      existing.creditYen += row.credit_yen;
    } else {
      map.set(row.account_id, {
        accountId: row.account_id,
        code: row.code,
        name: row.name,
        statementSection: row.statement_section,
        debitYen: row.debit_yen,
        creditYen: row.credit_yen,
      });
    }
  }

  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code, 'ja'));
}

export function toTrialBalance(rows: AccountBalanceRow[]): {
  lines: TrialBalanceLine[];
  totalDebitYen: number;
  totalCreditYen: number;
  balanced: boolean;
} {
  const lines = rows.map((row) => ({
    ...row,
    ...netFromDebitCredit(row.debitYen, row.creditYen),
  }));

  const totalDebitYen = lines.reduce((s, l) => s + l.netDebitYen, 0);
  const totalCreditYen = lines.reduce((s, l) => s + l.netCreditYen, 0);

  return {
    lines,
    totalDebitYen,
    totalCreditYen,
    balanced: totalDebitYen === totalCreditYen,
  };
}

export function splitStatements(rows: AccountBalanceRow[]) {
  const balanceSheet = rows.filter((r) =>
    ['asset', 'liability', 'equity'].includes(r.statementSection),
  );
  const profitAndLoss = rows.filter((r) =>
    ['revenue', 'expense'].includes(r.statementSection),
  );

  return {
    balanceSheet: balanceSheet.map((row) => {
      const { netDebitYen, netCreditYen } = netFromDebitCredit(row.debitYen, row.creditYen);
      return { ...row, netDebitYen, netCreditYen };
    }),
    profitAndLoss: profitAndLoss.map((row) => {
      const { netDebitYen, netCreditYen } = netFromDebitCredit(row.debitYen, row.creditYen);
      return { ...row, netDebitYen, netCreditYen };
    }),
  };
}