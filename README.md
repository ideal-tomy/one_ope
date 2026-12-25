# one_ope — 一人法人の経理（ideal）

設計: `01_一人法人経理_実装PLAN.md` / Cloudflare 手順: `03_一人法人経理_Cloudflare実装PLAN.md`

## ローカル

```bash
npm install
npm run db:migrate:local
npm run dev
```

ブラウザ: `http://127.0.0.1:8787/m/home`（API 付き）。`npm run dev:web` のみでは `/api` がありません。

## デプロイ

[docs/engineering/cloudflare-deploy.md](./docs/engineering/cloudflare-deploy.md) を参照。

```bash
npm run db:migrate:remote
npm run deploy
```

## リポジトリ構成

- `apps/web` — Vite + React（スマホ `/m/*`、PC `/pc/*`）
- `workers/api` — Hono on Workers
- `migrations` — D1