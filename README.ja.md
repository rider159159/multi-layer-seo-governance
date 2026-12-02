# Multi-Layer Technical SEO Governance（大規模マルチレイヤー構成向け SEO ガバナンス Skill）

[English](./README.md) | [繁體中文](./README.zh-TW.md) | [简体中文](./README.zh-CN.md) | **日本語** | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md)

> 注記：本プロジェクトの正本は英語版 [README.md](./README.md) です。翻訳は最新の変更に遅れる場合があります。

> **大規模・複数チーム・マルチレイヤー構成（CDN / Gateway / Nginx + バックエンド API + SSR フロントエンド + CMS データ層）**の Web サイト向け Technical SEO Agent Skill です。Claude Code で動作検証済みで、`SKILL.md` 形式に対応する他の AI 開発ツールでも利用できます。

---

## なぜこの Skill が必要か

公開されている多くの SEO Skill は、タイトル文字数や meta タグの書き方といった基礎チェックリストが中心です。しかし、そうした一般知識は現在の AI モデルがすでに備えています。

大規模かつ複数部門が関わる本番環境では、インフラ層やリポジトリが分かれていること自体が原因で、**時間の経過とともに SEO シグナルが意図せずズレたり衝突したりしやすい**のが現実です。

1. **多層リダイレクトと URL 規範のズレ**
   CDN・Gateway/Nginx・SSR ミドルウェア・SPA 内部リンク・XML サイトマップが別々のレイヤーにまたがると、片方の変更が波及せず、リダイレクト連鎖、`302`/`307` の混入、非 canonical URL への着地、あるいは HTML と HTTP `Link` ヘッダー間での canonical 衝突が起きやすくなります。
2. **レガシー共存とルーティング境界の落とし穴**
   Strangler-Fig による段階的移行やマイクロフロントエンド共存下では、新規ルートのプレフィックス漏れによるレガシー 404、広い正規表現プレフィックスによるサイトマップ等の静的資産の上書き、Edge とアプリ層での二重リダイレクトが発生しがちです。
3. **部門間トレードオフの意図しない巻き戻し**
   検索エンジンの一般推奨は、プロダクト／SEO 要件やセキュリティ／Bot 対策（Referer 判定、WAF レート制限など）と衝突することがあります。意思決定ロックと正式な改定（supersede）手順がないと、善意の「標準化修正」が合意済み仕様を何度も元に戻してしまいます。
4. **ステータスコード・キャッシュ・クロール制限による急落リスク**
   バックエンドの `4xx`（`401`/`403`/`408`/`429` を含む）を一律 `404` に変換する実装、リリース時の `noindex`/`none` や `X-Robots-Tag` 混入、CDN によるエラーページのキャッシュ、認証済みクローラーへの `429` 返却、ユーザー入力クエリによる大量の `200` ページ生成は、単一ページの meta 不備より遥かに大きく検索流入を損ないます。
5. **外部監査の責任分界の曖昧さとブラウザ検証の盲点**
   外部 SEO 診断は `edge`・`be`・`data` 層の問題をまとめてフロントエンド課題として起票しがちです。またブラウザの DevTools で見えるのは hydration 後の DOM であり、クローラーが受け取る生 HTTP ステータス、ヘッダー（`Link`、`X-Robots-Tag`、`Retry-After`）、リダイレクト履歴、初期 SSR HTML は見えません。

本 Skill は基礎解説を省き、**4 層責任分界、変更前の 9 項目連動チェック、部門間トレードオフのロック＆改定手順、外部監査トリアージの 4 関門、回帰テスト付きのゼロ依存検証スクリプト**を提供します。

---

## 主なガバナンス機能

1. **統一 4 層オーナーシップ（`edge` / `be` / `fe` / `data`）**：実装前に出力元レイヤーを特定。別レイヤー起因の課題は原則ハンドオフ仕様として起票し、緊急時の一時パッチは担当レイヤー・チケット・撤去条件の明記を必須化。
2. **URL・Canonical・リダイレクト整合性プロトコル**：変更前に実インデックス状況（GSC / `site:`）を確認し、1 ページ 1 ソースの canonical（`canonical -> 200 -> self-canonical`、正規化後の文字単位一致）と 1 ホップの恒久リダイレクト（`301`/`308`、HSTS preload の同一ホスト HTTPS 昇格は例外）を徹底。9 つの連動箇所（canonical、リダイレクト、SPA リンク、`localStorage`、バックエンド URL、サイトマップ、Gateway プレフィックス、`robots.txt`、計測／E2E URL）を一括点検。
3. **レイヤー間のクロール・キャッシュ・レート制限対策**：`robots.txt`（`edge`）と `noindex`（`fe`）の矛盾、JS/CSS 描画資産のブロック、WAF のソフト 200 チャレンジ、クローラーへの `429` 制限、CDN のエラーキャッシュ／`Vary`、ユーザー入力クエリの `noindex` 制御を点検。
4. **リリース安全と HTTP ステータス規律**：3 つのケースを区別。確定した不在リソース（`404`/`410`、公開ページの不正 ID も `404`。空画面にトップページや未完成のメタ情報を出さない）、訪問者自身の未認証・権限不足・レート制限（`401`/`403`/`429` と対応ヘッダーを維持し、`503` に変換しない）、SSR サービス自身の上流障害（`408`/`5xx`/タイムアウト、内部の `401`/`403`/`429`）は、主要コンテンツを取得できない場合のみ短期的な **`503` + `Retry-After`**、副次モジュールだけの失敗なら `200` のままそのモジュールを省略し、誤った大量インデックス削除を防止。
5. **意思決定ロック・Supersede 手順・変更経緯の記録**：ロック済みトレードオフの無断差し戻しを禁止し、仕様変更時は旧オーナー確認のうえ履歴を継承。クローラーに見える挙動を変える PR／MR に依頼元と根拠を明記。
6. **外部 SEO 監査の 4 段階トリアージと 4 関門**：未マージブランチ／MR の事前確認、層化サンプリング（情報充実＋情報希薄＋無効 ID）、生 HTTP/SSR 検証、`file:line @ commit` 形式の実ファイル確認（不明時は `unlocated`）、テンプレート不具合とデータ網羅率（`M/N`）の分離を徹底。

---

## ディレクトリ構成

```text
multi-layer-seo-governance/
├── SKILL.md                               # コアガバナンスプロトコル
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語（本ファイル）
├── README.ko.md                           # 한국어
├── README.es.md                           # Español
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 4 層オーナーシップ・決定ロック・一時パッチ用テンプレート
│   └── audit-triage.md                    # 外部 SEO 監査 4 段階トリアージ手順
└── scripts/
    ├── check-seo-url.mjs                  # ゼロ依存 Node.js 18+ クローラー視点検証スクリプト
    └── check-seo-url.test.mjs             # node:test 回帰テストスイート
```

---

## 5 分で導入する

### 1. Skill を AI ツールのディレクトリに配置
- **Claude Code（プロジェクト単位）**：`.claude/skills/multi-layer-seo-governance/`
- **Claude Code（ユーザー単位）**：`~/.claude/skills/multi-layer-seo-governance/`
- **その他 `SKILL.md` 対応ツール**：各ツールの skills ディレクトリに配置。

> すでにリポジトリ固有の SEO Skill がある場合はプロジェクト側を優先し、本 Skill はクロスレイヤーの補完として機能します。

### 2. プロジェクトのオーナーシップマップを作成
`references/ownership-map.template.md` をリポジトリにコピーし（例：`.claude/skills/seo/ownership-map.md`）、各レイヤーの担当、ロック済み決定、一時パッチ、ステージング検証設定を記入します。

### 3. クローラー視点で変更を検証

```bash
# ローカル開発サーバー（非 200 URL の前に --expect 404 / --expect 503 を指定）
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# バイパスヘッダー必須のステージング環境 + 本番 canonical オリジン検証
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# 組み込み回帰テストを実行
node --test scripts/check-seo-url.test.mjs
```

`check-seo-url.mjs`（外部依存なし、Node.js 18+）の主な検証項目：
- リダイレクト回数（余分なホップは警告、`STRICT_REDIRECT_HOPS=1` で失敗扱い）、恒久（`301`/`308`）vs 一時（`302`/`303`/`307`）、ループ検知、着地先が canonical 自身であることの確認
- 最終 HTTP ステータス、TTFB（ms）、リクエストタイムアウト制御（`AbortSignal.timeout`）
- `--expect 404` / `--expect 503` 期待ステータス検証（4xx でのトップページ `og:url` 漏洩は失敗、4xx の `Organization`/`WebSite` JSON-LD と `Retry-After` のない 503 は警告）
- `<head>` 内に限定した `<link rel="canonical">` と `<title>` 検証（`<body>` 内のインライン SVG `<title>` や誤配置 canonical を除外）、HTML と HTTP `Link` ヘッダーの canonical 衝突、`CANONICAL_ORIGIN` 検証（canonical・`og:url` は厳格一致、JSON-LD `url` は検証／ローカル環境オリジン漏洩のみ検出）、canonical ↔ リダイレクトループ、補助シグナルとしての `rel="next"` 自己ループ（注：Google は `rel="next"` を非使用、他検索エンジン向け）
- `<meta name="robots">`・`<meta name="googlebot">`・HTTP `X-Robots-Tag` の厳密なディレクティブ解析（`max-image-preview:none` を誤検知せず `noindex`・`none` を検出、`EXPECT_INDEXABLE=1` でエラー化）
- 重複 meta description、コメント・`<template>` 除外後の `H1` 数、JSON-LD 構文および `"null"`/`"undefined"`/`"Invalid Date"`／未来の `dateModified` 警告
- 安全ガードレール：デフォルトは localhost のみ許可、バイパスヘッダーは `!bypass`／`REQUIRE_BYPASS_HOSTS` のホストに**のみ**送信（`DENY_HOSTS` には送信しない）、`DENY_HOSTS` による本番スキャン防止（`ALLOW_PRODUCTION_SAMPLE=<n>` で承認済みの少数サンプルのみ許可、最大 10 URL・間隔は常に強制）、非ローカル環境でのクローラー UA 拒否（自社ステージングは `ALLOW_CRAWLER_UA_HOSTS` で明示的に許可可能）、非ローカル間隔制御、`HONEYPOT_MARKER`・WAF チャレンジヘッダー・想定外の非ローカル `403`/`429` での即時中断

---

## ライセンス

[MIT](./LICENSE)
