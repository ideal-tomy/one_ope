-- 工程02: 原本と抽出候補

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  r2_key TEXT,
  preview_r2_key TEXT,
  content_sha256 TEXT,
  mime_type TEXT,
  file_name TEXT,
  vendor_name TEXT,
  transaction_date TEXT,
  amount_yen INTEGER,
  tax_yen INTEGER,
  registration_number TEXT,
  item_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS document_links (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  UNIQUE (document_id, entity_type, entity_id),
  FOREIGN KEY (document_id) REFERENCES documents(id)
);

CREATE TABLE IF NOT EXISTS extraction_runs (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  status TEXT NOT NULL,
  provider TEXT NOT NULL,
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (document_id) REFERENCES documents(id)
);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  extraction_run_id TEXT NOT NULL,
  field_key TEXT NOT NULL,
  proposed_value TEXT,
  corrected_value TEXT,
  UNIQUE (document_id, field_key),
  FOREIGN KEY (document_id) REFERENCES documents(id),
  FOREIGN KEY (extraction_run_id) REFERENCES extraction_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(company_id, status);