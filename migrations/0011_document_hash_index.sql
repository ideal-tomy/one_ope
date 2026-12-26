CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(company_id, content_sha256);
