-- 工程05: Gmail模擬収集、登録番号照会、検索、原本ZIP

INSERT OR IGNORE INTO companies (id, name, legal_form, fiscal_month)
VALUES ('co-other', '他社デモ', '株式会社', 12);

CREATE TABLE IF NOT EXISTS gmail_connections (
  company_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  target_label TEXT NOT NULL DEFAULT '経理',
  connected_at TEXT,
  expires_at TEXT,
  last_fetch_at TEXT,
  last_error TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

INSERT OR IGNORE INTO gmail_connections (company_id, status, target_label)
VALUES ('co-minato', 'disconnected', '経理');

CREATE TABLE IF NOT EXISTS gmail_messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  gmail_message_id TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  subject TEXT,
  received_on TEXT,
  document_id TEXT,
  skip_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, gmail_message_id),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS gmail_attachments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  gmail_message_id TEXT NOT NULL,
  gmail_attachment_id TEXT NOT NULL,
  document_id TEXT,
  UNIQUE (company_id, gmail_message_id, gmail_attachment_id),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS registration_lookups (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  document_id TEXT,
  registration_number TEXT NOT NULL,
  transaction_date TEXT,
  queried_at TEXT NOT NULL,
  result_status TEXT NOT NULL,
  published_name TEXT,
  registered_on TEXT,
  date_relation TEXT,
  note TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT,
  result_json TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS export_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  r2_key TEXT,
  document_ids_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

INSERT OR IGNORE INTO documents (
  id, company_id, status, source, r2_key, mime_type, file_name,
  vendor_name, transaction_date, amount_yen, tax_yen, registration_number, item_summary
) VALUES (
  'doc-search-mouse',
  'co-minato',
  'needs_review',
  'upload',
  'co-minato/doc-search-mouse/original',
  'text/plain; charset=utf-8',
  'mouse-receipt.txt',
  'デジタル商事',
  '2026-12-12',
  4400,
  400,
  'T1234567890123',
  'ワイヤレスマウス'
);

INSERT OR IGNORE INTO documents (
  id, company_id, status, source, r2_key, mime_type, file_name,
  vendor_name, transaction_date, amount_yen, item_summary
) VALUES (
  'doc-other-secret',
  'co-other',
  'registered',
  'upload',
  'co-other/doc-other-secret/original',
  'text/plain; charset=utf-8',
  'secret.txt',
  '他社取引先',
  '2026-12-01',
  9999,
  '権限外原本'
);

CREATE INDEX IF NOT EXISTS idx_documents_search
  ON documents(company_id, transaction_date, amount_yen, vendor_name);
CREATE INDEX IF NOT EXISTS idx_gmail_messages_status
  ON gmail_messages(company_id, status);
CREATE INDEX IF NOT EXISTS idx_registration_lookups_doc
  ON registration_lookups(document_id, queried_at);
