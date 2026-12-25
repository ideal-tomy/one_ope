export type InvoiceSnapshotInput = {
  companyName: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string;
  bankLabel: string;
  lines: { description: string; amountYen: number; taxYen: number }[];
  version: number;
};

export function buildInvoiceSnapshotText(input: InvoiceSnapshotInput) {
  const total = input.lines.reduce((s, l) => s + l.amountYen, 0);
  const lines = input.lines
    .map((l, i) => `${i + 1}. ${l.description}　${l.amountYen.toLocaleString('ja-JP')}円`)
    .join('\n');

  return [
    '請求書（発行控え）',
    `発行元: ${input.companyName}`,
    `請求先: ${input.customerName}`,
    `請求日: ${input.invoiceDate}`,
    `支払期日: ${input.dueDate}`,
    `入金口座: ${input.bankLabel}`,
    `版: ${input.version}`,
    '',
    '明細',
    lines,
    '',
    `合計: ${total.toLocaleString('ja-JP')}円`,
    '',
    '※ 本ファイルは発行時点の控えです。売上計上は別操作です。',
  ].join('\n');
}