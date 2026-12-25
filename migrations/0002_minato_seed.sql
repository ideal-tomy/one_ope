-- 架空会社みなと企画・2026年12月・期首残高

INSERT OR IGNORE INTO companies (id, name, legal_form, fiscal_month)
VALUES ('co-minato', 'みなと企画', '株式会社', 12);

INSERT OR IGNORE INTO periods (id, company_id, label, start_date, end_date)
VALUES ('per-2026-12', 'co-minato', '2026年12月', '2026-12-01', '2026-12-31');

INSERT OR IGNORE INTO accounts (id, company_id, code, name, statement_section) VALUES
  ('acc-cash', 'co-minato', '101', '普通預金', 'asset'),
  ('acc-capital', 'co-minato', '301', '資本金', 'equity');

INSERT OR IGNORE INTO opening_balances (id, period_id, account_id, debit_yen, credit_yen) VALUES
  ('ob-cash', 'per-2026-12', 'acc-cash', 1000000, 0),
  ('ob-capital', 'per-2026-12', 'acc-capital', 0, 1000000);