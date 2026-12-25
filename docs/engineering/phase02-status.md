# 工程02 進捗メモ

## 完了

- `0004_documents.sql` / `0005_company_ideal.sql`（社名 ideal）
- R2 + `POST /api/documents` / `PATCH .../corrections` / `POST .../register`
- スマホ4段フロー（撮影 → 原本 → 内容 → 完了）と UXメモ `docs/ui/mobile-registration-ux.md`
- API連携：`uploadAndStart` → 内容確認 → 登録で仕訳確定（ローカル表示も同期）

## これから

- Queue による非同期 OCR（現状はアップロード直後のモック）
- content_sha256 による重複検出
- 混在税率・合計不一致の保留
- 実機でのキーボード・親指操作の確認記録

## 確認手順

```bash
npm run dev
```

`http://127.0.0.1:8787/m/home` → 領収書を撮る → 写真を選ぶ → 内容確認 → 登録

※ `npm run dev:web` のみでは `/api` がありません。API付きは `npm run dev` を使ってください。