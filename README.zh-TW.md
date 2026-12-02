# Multi-Layer Technical SEO Governance（大型多層架構專案 SEO 治理 Skill）

[English](./README.md) | **繁體中文** | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md)

> 說明：本專案文件以英文版 [README.md](./README.md) 為準，翻譯版本可能偶有落後。

> 一套面向**大型、多團隊、多層架構（CDN／Gateway／Nginx ＋ 後端 API ＋ SSR 前端 ＋ CMS 資料層）**網站的 Technical SEO Agent Skill。已在 Claude Code 實測驗證，亦適用於其他支援 `SKILL.md` 格式的 AI 開發工具。

---

## 為什麼需要這個 Skill？

市面上多數公開的 SEO Skill 聚焦在基礎規範（title 字數、meta 寫法、內容建議等），這類通用知識現代模型本來就具備。

然而在大型專案與跨部門協作的真實環境裡，架構層級多、改版節奏快、各團隊關注的指標不同，**現實環境的複雜度本來就很容易讓 SEO 訊號隨時間跑偏或互打**：

1. **多層轉址與網址規範各自演進，容易產生落差**
   當 CDN、Gateway／Nginx、SSR middleware、前端 SPA 連結與 Sitemap 分屬不同層級時，只要其中一層更動參數或斜線規則而另一層未同步，就容易出現多跳轉址、混用臨時轉址（`302`/`307`）與永久轉址（`301`/`308`）、轉址落點不是 canonical，甚至 HTML 與 HTTP `Link` header 輸出互相矛盾的 canonical。
2. **新舊系統共存與路由分流，容易發生邊界誤判**
   大型網站常處於漸進式遷移（Strangler-Fig）或微前端共存狀態，新路由漏加分流前綴會落到舊站 404，過寬的萬用字元前綴可能覆蓋既有靜態資產，或者 Edge 與應用層疊加重複轉址卻缺少拆除機制。
3. **跨部門取捨沒有鎖定，容易在不知情下互相推翻**
   搜尋引擎通用建議經常與產品／SEO 企劃規格、Infra 安全與防爬策略（如 Referer 規則、機器人偵測、WAF 限流）產生取捨。沒有決策鎖定與正式改版（supersede）流程，後續開發者或 AI 工具很容易出於好意「修回標準寫法」，造成規則來回翻轉。
4. **狀態碼誤判、快取與爬取限流，往往比單頁 meta 更傷流量**
   把後端所有 `4xx`（包含 `401`/`403`/`408`/`429`）一律轉成 `404`、發版誤帶 `noindex`/`none` 或 `X-Robots-Tag`、CDN 快取到錯誤頁、Edge 限流對已驗證爬蟲回 `429`，或讓使用者輸入的搜尋字詞大量產出可索引 `200` 頁，都是大型網站自然流量驟降的高發根因。
5. **稽核歸屬不清與瀏覽器視角盲區**
   外部 SEO 報告常把 `edge`、`be`、`data` 層的問題全部開成前端待辦；而直接看瀏覽器 DevTools 看到的是 hydration 後的 DOM，看不到原始 HTTP 狀態碼、header（`Link`、`X-Robots-Tag`、`Retry-After`）、轉址鏈與 SSR 原始 HTML。

這個 Skill 不重抄搜尋引擎基礎教學，而是將**四層責任邊界、變更前 9 點連動檢查、跨團隊衝突鎖定與改版流程、外部稽核 4 道驗證關卡，以及附帶回歸測試的零依賴驗證腳本**固化下來。

---

## 核心治理模組

1. **統一四層歸屬分類（`edge`／`be`／`fe`／`data`）**：動手前先確認訊號產出層；預設寫跨團隊交辦規格，僅在正在發生 SEO 損害時允許加暫時補丁，且必須記錄永久負責層、交辦單與拆除條件。
2. **網址、Canonical、轉址與改版防呆**：先查實際收錄現況（GSC／`site:`）、每頁只用單一 canonical 來源（`canonical → 200 → self-canonical`，正規化後逐字一致）、永久轉址（`301`/`308`）一跳直達 canonical（HSTS preload 的同網域 HTTPS 升級除外），並同步盤點 9 個連動面（canonical、轉址、SPA 站內連結、`localStorage`、後端網址、Sitemap、Gateway 前綴、`robots.txt`、分析工具與 E2E 網址）。
3. **跨層可爬取性、快取與限流雷區**：聚焦跨層接縫問題——`robots.txt`（`edge`）與 `noindex`（`fe`）互斥、渲染所需 JS／CSS／API 被擋、WAF 對爬蟲回軟 200 驗證頁、Edge 限流對爬蟲回 `429`、CDN 快取錯誤頁／漏設 `Vary`，以及後端帶入使用者輸入字詞時的 `noindex` 規則。
4. **發版安全與狀態碼紀律**：分三種情況處理：確認不存在的資源（`404`/`410`，公開頁的非法 ID 也回 `404`，空頁不帶首頁或半成品 metadata）；訪客自己沒登入、沒權限或被限流（維持 `401`/`403`/`429` 與對應 header，不包成 `503`）；SSR 服務自己打上游失敗（`408`/`5xx`/逾時，或內部的 `401`/`403`/`429`）時，主要內容拿不到才回短期 **`503` ＋ `Retry-After`**，只有次要區塊失敗就照常回 `200`、少顯示那一塊（不一律轉 404，防止整批頁面被移除索引）。
5. **決策鎖定、正式改版與來源紀錄**：不靜默改回已鎖定的跨部門取捨；規格正式調整時走 supersede 流程（先請需求方確認舊決策、更新鎖定表並連結前案），且會改變爬蟲所見行為的 PR／MR 皆記錄需求方與依據。
6. **外部稽核單 4 階段排查與 4 道關卡**：先查未合併分支／MR 避免重做、採分層抽樣（資料多＋資料少＋失效 ID）、驗原始 HTTP／SSR、程式碼引用釘選 `file:line @ commit`（找不到寫 `unlocated`），並區分模板層問題與資料覆蓋率（`M/N`）。

---

## 專案結構

```text
multi-layer-seo-governance/
├── SKILL.md                               # 核心跨層治理協議
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文（本檔）
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어
├── README.es.md                           # Español
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 四層歸屬、決策鎖定與暫時補丁範本
│   └── audit-triage.md                    # 外部 SEO 稽核單 4 階段排查與歸屬流程
└── scripts/
    ├── check-seo-url.mjs                  # 無依賴 Node.js 18+ 爬蟲視角驗證腳本
    └── check-seo-url.test.mjs             # 內建 node:test 回歸測試套件
```

---

## 5 分鐘快速導入

### 1. 安裝 Skill

**方式一：一行指令安裝（推薦，支援 Claude Code 與其他相容 `SKILL.md` 的 AI 工具）**

```bash
npx skills add rider159159/multi-layer-seo-governance
```

**方式二：手動複製到你的 AI 工具目錄**

- **Claude Code（專案層級）**：`.claude/skills/multi-layer-seo-governance/`
- **Claude Code（使用者層級）**：`~/.claude/skills/multi-layer-seo-governance/`
- **其他支援 `SKILL.md` 格式的工具**：放入該工具對應的 skills 目錄。

> 若專案本身已有專屬的 SEO skill 或責任地圖，以專案規則為優先，本 skill 僅作為跨層治理補充。

> 以下路徑都以 skill 資料夾為準。用 npx 裝到 Claude Code 的話，先執行 `cd .claude/skills/multi-layer-seo-governance`；第 2 步的範本請複製到自己的專案。

### 2. 建立專案責任地圖
複製 `references/ownership-map.template.md` 到專案內（例如 `.claude/skills/seo/ownership-map.md` 或 `docs/seo-ownership.md`），填入各層歸屬、已鎖定的跨部門決策、暫時補丁與測試環境參數。

### 3. 用腳本從爬蟲視角驗證

```bash
# 本機開發伺服器（在非 200 網址前加 --expect 404 或 --expect 503）
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# 打需要 bypass header 的 staging，並檢查正式站 canonical 網域與可索引性
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# 執行內建回歸測試
node --test scripts/check-seo-url.test.mjs
```

執行輸出範例（`node scripts/check-seo-url.mjs '/products/12345' --expect 404 '/products/missing' --expect 503 '/search?bad=1'`）：

```text
=== http://localhost:3000/products/12345 ===
  -> 301 http://localhost:3000/products/12345/ (30ms)
  [OK] redirect hops: 1
  [OK] final HTTP status: 200 (expected 200, 3ms)
  [OK] title: Example Product
  robots: (none) | H1: 1 | hreflang: 0 | JSON-LD: 0
  canonical: http://localhost:3000/products/12345/
  [OK] canonical matches final URL verbatim (normalized)

=== http://localhost:3000/products/missing (expect HTTP 404) ===
  [OK] redirect hops: 0
  [OK] final HTTP status: 404 (expected 404, 1ms)
  [OK] 4xx indexability guard present (<meta name="robots">=noindex, follow)

=== http://localhost:3000/search?bad=1 (expect HTTP 503) ===
  [OK] redirect hops: 0
  [OK] final HTTP status: 503 (expected 503, 1ms)
  [OK] 503 Retry-After header: 120

Completed (4 HTTP requests)
```

`check-seo-url.mjs`（零外部依賴，Node.js 18+）自動檢查：
- 轉址跳數（多出的跳數只警告，`STRICT_REDIRECT_HOPS=1` 改判失敗）、永久（`301`/`308`）與臨時（`302`/`303`/`307`）區分、轉址迴圈保護，以及轉址落點是否直接就是 canonical
- 最終 HTTP 狀態碼、TTFB（ms）與單次請求逾時保護（`AbortSignal.timeout`）
- 支援 `--expect 404`／`--expect 503` 預期狀態驗證（4xx 外洩首頁 `og:url` 判失敗；4xx 帶 `Organization`/`WebSite` JSON-LD、503 沒帶 `Retry-After` 只警告）
- 僅檢查 `<head>` 內的 `<link rel="canonical">` 與 `<title>`（不誤算 `<body>` 內的 inline SVG `<title>` 或雜散 canonical）、HTML 與 HTTP `Link` header canonical 衝突、`CANONICAL_ORIGIN` 網域檢查（canonical／`og:url` 嚴格比對，JSON-LD `url` 僅抓測試／本機環境外洩）、canonical ↔ 轉址互指，以及次要訊號 `rel="next"` 自指檢查（註：Google 已不使用 `rel="next"`，保留供其他搜尋引擎參考）
- 跨層索引訊號精確切分：同時彙整 `<meta name="robots">`、`<meta name="googlebot">` 與 HTTP `X-Robots-Tag`（準確抓 `noindex` 與 `none`，不誤判 `max-image-preview:none`；設 `EXPECT_INDEXABLE=1` 時直接視為失敗）
- 重複 meta description、排除註解與 `<template>` 後的 `H1` 數量、JSON-LD 語法與 `"null"`／`"undefined"`／`"Invalid Date"`／未來 `dateModified` 警示
- 安全護欄：預設僅允許 localhost、bypass header **只送**給標有 `!bypass`／`REQUIRE_BYPASS_HOSTS` 的主機（絕不送往 `DENY_HOSTS`）、`DENY_HOSTS` 鎖住正式站（僅允許 `ALLOW_PRODUCTION_SAMPLE=<n>` 經同意的小量抽樣，最多 10 個網址且強制間隔）、非本機拒跑爬蟲 UA（自家 staging 可用 `ALLOW_CRAWLER_UA_HOSTS` 明確開放）、非本機節流，以及遇 `HONEYPOT_MARKER`、WAF challenge header 或非預期的非本機 `403`/`429` 立即整批中止

---

## 授權條款

[MIT](./LICENSE)
