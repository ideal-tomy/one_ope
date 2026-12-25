-- 工程03: 明細取込と照合

INSERT OR IGNORE INTO bank_accounts (id, company_id, label, kind) VALUES
  ('bank-card-corp', 'co-minato', '法人カード', 'card'),
  ('bank-main', 'co-minato', '普通預金', 'bank');

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  bank_account_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  encoding TEXT NOT NULL,
  column_map_json TEXT NOT NULL,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  excluded_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id)
);

CREATE TABLE IF NOT EXISTS statement_lines (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  import_batch_id TEXT NOT NULL,
  source_file_sha256 TEXT NOT NULL,
  source_row_no INTEGER NOT NULL,
  bank_account_id TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  amount_yen INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'unmatched',
  unmatched_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, source_file_sha256, source_row_no),
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id)
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  statement_line_id TEXT NOT NULL,
  journal_entry_id TEXT NOT NULL,
  allocated_yen INTEGER NOT NULL CHECK (allocated_yen > 0),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (statement_line_id, journal_entry_id),
  FOREIGN KEY (statement_line_id) REFERENCES statement_lines(id),
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id)
);

CREATE INDEX IF NOT EXISTS idx_statement_lines_status ON statement_lines(company_id, status);
CREATE INDEX IF NOT EXISTS idx_matches_statement ON matches(statement_line_id);