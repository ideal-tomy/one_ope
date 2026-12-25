# 工程01 進捗メモ

## 完了

- `wrangler.jsonc`（Static Assets + D1 + `/api/*`）
- マイグレーション `0001`〜`0003`（みなと企画、期首残高、消耗品費・未払金・売上高）
- `workers/api`：Hono、`/api/health`、仕訳POST（`batch()` + 冪等）、訂正（逆仕訳）、試算表、BS/PL仮集計、開始残高チェック
- 認証スケルトン：`/api/auth/me`、`/api/auth/dev-login`（本番Google OAuthは未実装。`ALLOWED_USER_IDS` 未設定時はデモでAPI開放）
- 画面：`/pc/statements` で API から試算表・両帳票を表示、サンプル仕訳投入

## ローカル確認

```bash
npm install
npm run db:migrate:local
npm run dev
```

- `http://127.0.0.1:8787/api/health`
- `http://127.0.0.1:8787/pc/statements`
- 仕訳 E2E：`POST /api/ledger/journal-entries`（消耗品費 4,400 / 未払金 4,400）

## 工程01の残り（次のバッチ）

- Google OAuth 本実装と Gmail 同意の分離
- 口座マスタ・部門タグ・勘定科目のCRUD API
- 画面モック（`demoStore`）と API の段階的な置き換え
- 同時確定の競合対策（トランザクション境界の見直し）

## 次工程

工程02：領収書1件（R2 + Queue + 登録API）