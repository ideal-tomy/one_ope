-- 通年の事業年度、科目拡充、役員報酬、固定資産、締め

UPDATE periods
SET start_date = '2026-01-01',
    end_date = '2026-12-31',
    label = '2026年'
WHERE id = 'per-2026-12';

INSERT OR IGNORE INTO periods (id, company_id, label, start_date, end_date, is_closed)
VALUES ('per-2027-12', 'co-minato', '2027年', '2027-01-01', '2027-12-31', 0);

INSERT OR IGNORE INTO accounts (id, company_id, code, name, statement_section) VALUES
  ('acc-petty', 'co-minato', '102', '現金', 'asset'),
  ('acc-equipment', 'co-minato', '151', '工具器具備品', 'asset'),
  ('acc-accum-dep', 'co-minato', '152', '減価償却累計額', 'asset'),
  ('acc-accrued', 'co-minato', '202', '未払費用', 'liability'),
  ('acc-withholding', 'co-minato', '203', '預り金', 'liability'),
  ('acc-retained', 'co-minato', '302', '繰越利益剰余金', 'equity'),
  ('acc-officer', 'co-minato', '501', '役員報酬', 'expense'),
  ('acc-welfare', 'co-minato', '503', '法定福利費', 'expense'),
  ('acc-travel', 'co-minato', '504', '旅費交通費', 'expense'),
  ('acc-comm', 'co-minato', '505', '通信費', 'expense'),
  ('acc-rent', 'co-minato', '506', '地代家賃', 'expense'),
  ('acc-entertain', 'co-minato', '507', '接待交際費', 'expense'),
  ('acc-utility', 'co-minato', '508', '水道光熱費', 'expense'),
  ('acc-dep', 'co-minato', '509', '減価償却費', 'expense'),
  ('acc-tax', 'co-minato', '510', '租税公課', 'expense'),
  ('acc-misc', 'co-minato', '511', '雑費', 'expense');

CREATE TABLE IF NOT EXISTS officer_payments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  target_month TEXT NOT NULL,
  gross_yen INTEGER NOT NULL,
  deduction_yen INTEGER NOT NULL,
  net_yen INTEGER NOT NULL,
  paid_on TEXT,
  transfer_yen INTEGER,
  status TEXT NOT NULL,
  journal_entry_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, target_month),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (period_id) REFERENCES periods(id)
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  name TEXT NOT NULL,
  acquired_on TEXT NOT NULL,
  in_service_on TEXT NOT NULL,
  cost_yen INTEGER NOT NULL,
  useful_life_years INTEGER NOT NULL,
  method TEXT NOT NULL,
  residual_yen INTEGER NOT NULL DEFAULT 0,
  opening_book_yen INTEGER NOT NULL,
  annual_yen INTEGER NOT NULL,
  evidence_note TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (company_id) REFERENCES companies(id)
);

CREATE TABLE IF NOT EXISTS depreciation_schedules (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  months INTEGER NOT NULL,
  amount_yen INTEGER NOT NULL,
  book_value_yen INTEGER NOT NULL,
  status TEXT NOT NULL,
  journal_entry_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (asset_id, period_id),
  FOREIGN KEY (asset_id) REFERENCES assets(id),
  FOREIGN KEY (period_id) REFERENCES periods(id)
);

CREATE TABLE IF NOT EXISTS closing_versions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  version_no INTEGER NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  closed_at TEXT,
  reopened_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (period_id, version_no),
  FOREIGN KEY (company_id) REFERENCES companies(id),
  FOREIGN KEY (period_id) REFERENCES periods(id)
);

INSERT OR IGNORE INTO officer_payments (
  id, company_id, period_id, target_month, gross_yen, deduction_yen, net_yen,
  paid_on, transfer_yen, status, note
) VALUES (
  'off-2026-12', 'co-minato', 'per-2026-12', '2026-12', 300000, 45000, 255000,
  '2026-12-25', 255000, 'draft', '検証用'
);

INSERT OR IGNORE INTO assets (
  id, company_id, name, acquired_on, in_service_on, cost_yen, useful_life_years,
  method, residual_yen, opening_book_yen, annual_yen, evidence_note, status
) VALUES (
  'asset-camera', 'co-minato', '撮影機材', '2026-07-01', '2026-07-01', 240000, 4,
  'straight_line', 0, 240000, 60000, '定額法・本人確認済み', 'active'
);

INSERT OR IGNORE INTO depreciation_schedules (
  id, asset_id, period_id, months, amount_yen, book_value_yen, status
) VALUES (
  'dep-camera-2026', 'asset-camera', 'per-2026-12', 6, 30000, 210000, 'draft'
);
