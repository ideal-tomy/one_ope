-- 工程01: 仕訳デモ用の追加科目

INSERT OR IGNORE INTO accounts (id, company_id, code, name, statement_section) VALUES
  ('acc-ap', 'co-minato', '201', '未払金', 'liability'),
  ('acc-supplies', 'co-minato', '502', '消耗品費', 'expense'),
  ('acc-sales', 'co-minato', '401', '売上高', 'revenue');