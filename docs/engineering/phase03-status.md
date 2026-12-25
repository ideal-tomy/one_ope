# 工程03 進捗メモ

## 完了

- `0006_import_reconcile.sql`（`import_batches`, `statement_lines`, `matches`, 口座マスタ）
- CSV プレビュー・確定 API（UTF-8 / Shift_JIS 自動判定、ファイル＋行番号で冪等）
- 照合 API（候補仕訳、紐付け、未照合理由、**明示**支払仕訳 `record-payment`）
- PC: `P01Import` 実ファイル取込、`P02Reconcile` API 連携
- サンプル: `fixtures/card-202612-utf8.csv`, `fixtures/bank-202612-utf8.csv`

## 確認シナリオ（01 第8節）

1. スマホで領収書登録（消耗品費 4,400 / 未払金）
2. `P01` でカード CSV 取込 → `P02` で 4,400 円行を紐付け（仕訳件数は増えない）
3. 同じ CSV を再取込 → 新規 0 件
4. 銀行 CSV の引落 4,400 → 「引落を支払仕訳にする」（未払金消込・預金減）

## 残り

- 列マッピングの手動編集 UI
- 多対多配分（分割・合算）の画面
- 大容量 CSV の Queue 化