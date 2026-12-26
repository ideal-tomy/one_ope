# Cloudflare デプロイ（one-ope-demo）

構成は **1つの Worker** に静的SPA（`apps/web/dist`）と `/api/*` を載せる。Pages だけに分けない。

## GitHub 接続 vs GitHub Actions

| 方法 | 向き |
|------|------|
| **GitHub Actions + Wrangler**（本リポジトリの `.github/workflows/deploy.yml`） | D1 マイグレーションをデプロイ前に回しやすい。**推奨** |
| ダッシュボードの「GitHubで続行」 | ビルドコマンドを `npm ci && npm run deploy` に合わせれば可。マイグレーションは別途手動または Actions が必要 |

初回は Cloudflare 上で D1 / R2 / Queue を作り、`wrangler.jsonc` の `database_id` を合わせる。

## 初回（アカウントにリソースがある場合）

```bash
npm install
npm run db:migrate:local   # ローカル
npm run dev                # http://127.0.0.1:8787
```

リモート:

```bash
npx wrangler login
npm run db:migrate:remote
npm run deploy
```

デプロイ後の URL は `wrangler deploy` の出力。例: `https://one-ope-demo.pine-shaken.workers.dev`

## GitHub へ push したあと（CI）

リポジトリの **Secrets** に登録する:

- `CLOUDFLARE_API_TOKEN` … Workers / D1 / R2 / Queues を編集できるトークン
- `CLOUDFLARE_ACCOUNT_ID` … ダッシュボードの Account ID

`main` への push で、マイグレーション適用 → デプロイが走る。

## カスタムドメイン（例: ideal-dao.com）

Workers & Pages → `one-ope-demo` → **設定** → **ドメインとルート** でサブドメイン（例 `keiri.ideal-dao.com`）を追加。DNS は同じ Cloudflare アカウントなら自動。

## 実領収書を載せる前

- `ALLOWED_USER_IDS` を Worker の Secret または vars で設定し、無認証 API を閉じる
- Google OAuth 実装後は本番ログインに切り替える
- デモ用 Worker 名は `one-ope-demo`。本番は別 Worker / 別 D1（`03` PLAN 参照）

## Gmail 取込

ログイン用の Google 同意とは別に、Gmail 読取の OAuth クライアントを用意する。権限は `gmail.readonly`。自分の複数アドレスをつなぐ場合は External のテストユーザーに各アドレスを入れる。

Worker の Secret / vars:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GMAIL_TOKEN_KEY`（トークン暗号化。未設定なら `SESSION_SECRET`）
- `GOOGLE_REDIRECT_URI`（例: `https://one-ope-demo.pine-shaken.workers.dev/api/gmail/oauth/callback`）

Google Cloud の承認済みリダイレクト URI も同じ値にする。設定画面の「メールを追加」から承認し、「いま取り込む」で指定ラベルのメールを Queue 処理する。仕訳は本人が確認して登録したときだけ作る。

## スマホで撮影テスト

- `workers.dev` は HTTPS のためカメラ入力が使いやすい
- 流れ: `/m/home` → 領収書を撮る → 内容確認 → 登録
- OCR は Workers AI で原本から候補を作る。仕訳は本人の登録操作でのみ確定する