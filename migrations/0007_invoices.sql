-- 工程04: 売上と請求書

INSERT OR IGNORE INTO accounts (id, company_id, code, name, statement_section) VALUES
  ('acc-ar', 'co-minato', '108', '売掛金', 'asset'),
  ('acc-bank-fee', 'co-minato', '512', '支払手数料', 'expense');

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  sales_date TEXT,
  invoice_date TEXT,
  due_date TEXT,
  bank_account_id TEXT,
  status TEXT NOT NULL,
  issue_version INTEGER NOT NULL DEFAULT 0,
  r2_issue_key TEXT,
  sales_journal_entry_id TEXT,
  memo TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id)
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  amount_yen INTEGER NOT NULL,
  tax_yen INTEGER NOT NULL DEFAULT 0,
  UNIQUE (invoice_id, line_no),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id)
);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  received_date TEXT NOT NULL,
  amount_yen INTEGER NOT NULL,
  fee_yen INTEGER NOT NULL DEFAULT 0,
  journal_entry_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id)
);

CREATE INDEX IF NOT EXISTS idx_invoices_company ON invoices(company_id, status);