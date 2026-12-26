-- 複数Gmail接続。会社あたり1行だった接続を、アドレス単位へ移す。

DROP TABLE IF EXISTS gmail_attachments;
DROP TABLE IF EXISTS gmail_messages;
DROP TABLE IF EXISTS gmail_connections;
DROP TABLE IF EXISTS gmail_oauth_states;

CREATE TABLE gmail_connections (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  email TEXT NOT NULL,
  google_sub TEXT,
  status TEXT NOT NULL,
  target_label TEXT NOT NULL DEFAULT '経理',
  refresh_token_enc TEXT,
  access_token_enc TEXT,
  token_expires_at TEXT,
  connected_at TEXT,
  last_fetch_at TEXT,
  last_error TEXT,
  UNIQUE (company_id, email),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE gmail_oauth_states (
  state TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  target_label TEXT NOT NULL,
  connection_id TEXT,
  return_to TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE gmail_messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  gmail_message_id TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  subject TEXT,
  received_on TEXT,
  document_id TEXT,
  skip_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (connection_id, gmail_message_id),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (connection_id) REFERENCES gmail_connections(id)
);

CREATE TABLE gmail_attachments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  gmail_message_id TEXT NOT NULL,
  gmail_attachment_id TEXT NOT NULL,
  document_id TEXT,
  UNIQUE (connection_id, gmail_message_id, gmail_attachment_id),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (connection_id) REFERENCES gmail_connections(id)
);

CREATE INDEX idx_gmail_connections_company ON gmail_connections(company_id, status);
CREATE INDEX idx_gmail_messages_company ON gmail_messages(company_id, status);
