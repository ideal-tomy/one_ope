# デザイントークン（工程00）

02 と 01 第3節に合わせる。画面単位で値を増やさない。

## 色

| 用途 | 値 |
|---|---|
| 本文 | `#1A1A2E` |
| 補足 | `#1A1A2E`（本文と同じ濃さ。差は 14px） |
| 主操作・背景強調 | `#2B6FE0` |
| 主操作上の文字 | `#FFFFFF` |
| 注意 | `#844000` |
| エラー | `#A52222` |
| ページ背景 | `#FFFFFF` |
| 選択行・アイコン座布団 | `#E8F1FC` |
| 罫線 | `#D5DEEA` |

薄いグレー文字、透明度での薄め、極細フォントは使わない。無効・未選択も上記の濃さを保つ。

## 文字

| 用途 | サイズ | 行間 |
|---|---|---|
| 見出し | 20px | 1.3 |
| 本文（スマホ） | 16px | 1.45 |
| 補足 | 14px | 1.4 |
| 主要金額 | 24px | 1.2 |
| 本文（PC表） | 15px | 1.45 |
| PC表行高 | 40px | — |

フォント: 日本語システムフォント（`Hiragino Sans`, `Noto Sans JP`, `Yu Gothic`, sans-serif）。

金額は右揃え。桁区切りは `Intl.NumberFormat('ja-JP')` で表示する。

## 余白（4px単位）

| 用途 | 値 |
|---|---|
| スマホ左右 | 16px |
| 項目間 | 8px |
| まとまり間 | 16px |
| タップ領域最小高 | 48px |
| PC左メニュー幅 | 200px |

## 部品名（コード側）

- `PrimaryButton` / `SecondaryButton`
- `AmountDisplay`
- `FieldRow`
- `StatusBadge`
- `MobileShell` / `PcShell`
- `BottomNav` / `MobileActionBar`
