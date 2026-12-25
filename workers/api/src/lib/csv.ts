export type CsvColumnMap = {
  dateColumn: string;
  vendorColumn: string;
  amountColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  /** カード明細：利用額は支出として正の整数 */
  amountMode: 'card_expense' | 'bank_debit_credit';
};

export type ParsedCsvRow = {
  rowNo: number;
  date: string;
  vendor: string;
  amountYen: number;
  excludeReason?: string;
};

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      row.push(field.trim());
      field = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function decodeCsvBytes(bytes: ArrayBuffer): { text: string; encoding: string } {
  const utf8Text = new TextDecoder('utf-8').decode(bytes);
  if (!utf8Text.includes('\uFFFD')) {
    return { text: utf8Text, encoding: 'utf-8' };
  }
  return { text: new TextDecoder('shift_jis').decode(bytes), encoding: 'shift_jis' };
}

function normalizeDate(raw: string): string | null {
  const s = raw.replace(/\./g, '/').trim();
  const m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const y = m[1];
  const mo = m[2].padStart(2, '0');
  const d = m[3].padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function parseYen(raw: string): number | null {
  const n = Number(raw.replace(/[,円\s]/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

export function guessColumnMap(headers: string[]): CsvColumnMap | null {
  const find = (candidates: string[]) =>
    headers.find((h) => candidates.some((c) => h.includes(c))) ?? null;

  const dateColumn = find(['利用日', '日付', '取引日']);
  const vendorColumn = find(['加盟店', '摘要', '店舗', '取引先']);
  const amountColumn = find(['利用額', '金額', '支払金額']);
  const debitColumn = find(['出金', '出金額']);
  const creditColumn = find(['入金', '入金額']);

  if (!dateColumn || !vendorColumn) return null;

  if (amountColumn) {
    return {
      dateColumn,
      vendorColumn,
      amountColumn,
      amountMode: 'card_expense',
    };
  }
  if (debitColumn || creditColumn) {
    return {
      dateColumn,
      vendorColumn,
      debitColumn: debitColumn ?? undefined,
      creditColumn: creditColumn ?? undefined,
      amountMode: 'bank_debit_credit',
    };
  }
  return null;
}

export function mapRows(
  matrix: string[][],
  map: CsvColumnMap,
): { headers: string[]; rows: ParsedCsvRow[]; excluded: { rowNo: number; reason: string }[] } {
  if (matrix.length < 2) {
    return { headers: [], rows: [], excluded: [] };
  }
  const headers = matrix[0];
  const dateIdx = headers.indexOf(map.dateColumn);
  const vendorIdx = headers.indexOf(map.vendorColumn);
  const amountIdx = map.amountColumn ? headers.indexOf(map.amountColumn) : -1;
  const debitIdx = map.debitColumn ? headers.indexOf(map.debitColumn) : -1;
  const creditIdx = map.creditColumn ? headers.indexOf(map.creditColumn) : -1;

  const rows: ParsedCsvRow[] = [];
  const excluded: { rowNo: number; reason: string }[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const rowNo = i + 1;
    const cells = matrix[i];
    const dateRaw = cells[dateIdx] ?? '';
    const vendor = (cells[vendorIdx] ?? '').trim();
    const date = normalizeDate(dateRaw);

    if (!date) {
      excluded.push({ rowNo, reason: '日付を読み取れません' });
      continue;
    }
    if (!vendor) {
      excluded.push({ rowNo, reason: '取引先・摘要がありません' });
      continue;
    }

    let amountYen: number | null = null;
    if (map.amountMode === 'card_expense' && amountIdx >= 0) {
      const v = parseYen(cells[amountIdx] ?? '');
      amountYen = v === null ? null : v;
    } else if (map.amountMode === 'bank_debit_credit') {
      const debit = debitIdx >= 0 ? parseYen(cells[debitIdx] ?? '') : 0;
      const credit = creditIdx >= 0 ? parseYen(cells[creditIdx] ?? '') : 0;
      if (debit && debit > 0) amountYen = -debit;
      else if (credit && credit > 0) amountYen = credit;
      else amountYen = 0;
    }

    if (amountYen === null || amountYen === 0) {
      excluded.push({ rowNo, reason: '金額が0または読み取れません' });
      continue;
    }

    rows.push({ rowNo, date, vendor, amountYen });
  }

  return { headers, rows, excluded };
}