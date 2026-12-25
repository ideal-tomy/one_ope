export type JournalLineInput = {
  accountId: string;
  debitYen: number;
  creditYen: number;
  description?: string;
};

export function assertBalanced(lines: JournalLineInput[]) {
  const debit = lines.reduce((sum, line) => sum + line.debitYen, 0);
  const credit = lines.reduce((sum, line) => sum + line.creditYen, 0);
  if (debit !== credit) {
    throw new Error(`借貸不一致: 借方${debit}円 貸方${credit}円`);
  }
  if (debit === 0) {
    throw new Error('仕訳行がありません');
  }
}

export function assertIntegerYen(lines: JournalLineInput[]) {
  for (const line of lines) {
    if (!Number.isInteger(line.debitYen) || !Number.isInteger(line.creditYen)) {
      throw new Error('金額は整数円で指定してください');
    }
    if (line.debitYen < 0 || line.creditYen < 0) {
      throw new Error('金額は0以上で指定してください');
    }
  }
}