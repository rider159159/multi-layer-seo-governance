# Multi-Layer Technical SEO Governance（大型多層架構專案 SEO 治理 Skill）

[English](./README.md) | **繁體中文**

> 一套面向**大型、多團隊、多層架構（CDN／Gateway／Nginx ＋ SSR ＋ 後端 API ＋ CMS）**網站的 Technical SEO Agent Skill，適用於 Claude Code、Codex、Cursor、Windsurf、Antigravity 等支援 `SKILL.md` 的 AI 開發工具。

---

## 為什麼需要這個 Skill？

市面上多數公開的 SEO Skill 著重在基礎規範（title 字數、meta 寫法、內容結構等），這類通用知識現代模型本來就具備。

然而在大型專案與跨部門協作的真實環境中，架構層級多、改版節奏快、各團隊關注的指標不同，**現實環境的複雜度本來就很容易讓 SEO 訊號隨時間跑偏或互打**，常見情況例如：

1. **多層轉址與網址規範各自演進，容易產生落差**
   在 CDN、Gateway／Nginx、SSR middleware、前端 SPA 連結與 Sitemap 分屬不同層級的架構裡，只要其中一層調整了網址參數或斜線規則，另一層沒有同步，就很容易出現多餘轉址跳數、301／302 混用，甚至 `canonical` 指向一個還會再被轉址的網址。
2. **新舊系統共存與路由分流，容易發生邊界誤判**
   大型網站常長期處於漸進式遷移（Strangler-Fig）或微前端共存狀態，新路由漏加分流規則、萬用字元前綴覆蓋到既有靜態資產（如 sitemap、驗證檔），或 Edge 與應用層重複實作轉址，都是跨團隊介面常見的盲區。
3. **跨部門目標不同，容易在不知情下互相覆蓋**
   搜尋引擎通用建議、產品／SEO 企劃規格、以及 Infra 安全與防爬策略（例如 Referer 規則、WAF 限流、防爬機制）經常存在取捨。若沒有把既定取捨鎖定下來，後續開發者或 AI 工具很容易出於好意「修回標準寫法」，導致規則反覆拉扯。
4. **大型站點的爬取效率、快取與發版失誤，往往比單頁 meta 更傷排名**
   多條件篩選造成的網址組合爆炸、上線時誤帶 `noindex` 或 `X-Robots-Tag`、改版把失效頁整批 301 回首頁形成 soft-404、Geo-IP 自動導轉擋到爬蟲、上游異常時回錯狀態碼（該回 503 卻回 404 或 200），以及 SSR 回應變慢拉低爬取頻率，都是大型網站流量驟降的高發根因。
5. **稽核歸屬不清與瀏覽器視角盲區**
   外部 SEO 診斷通常只看表面現象，跨層專案裡很容易把 Edge／後端／CMS 資料層的問題全歸成前端任務；同時，直接看瀏覽器 DevTools 看到的是 hydration 後的 DOM，無法反映爬蟲實際收到的原始 HTTP 狀態碼、header、轉址鏈與 SSR 原始 HTML。

這個 Skill 不重抄搜尋引擎教學，而是提供一套**跨層歸屬治理、變更前連動檢查、大型站點常見掉分防呆、外部稽核分流流程與安全驗證腳本**，幫團隊在複雜架構下穩住 Technical SEO 基線。

---

## 核心治理模組

### 1. 四層責任邊界（先定歸屬，再動程式）
變更或排查前，先依專案責任地圖（可由範本建立）確認訊號由哪一層產出：
- **Edge / Infra**：CDN 快取與 `Vary`、Gateway／Ingress 路由分流、HTTPS／斜線轉址、`X-Robots-Tag`、`robots.txt`、XML Sitemap、WAF 與機器人防護。
- **Backend / API**：列表／搜尋頁動態 SEO 欄位、`rel=next`、多語系或 API 產出的內部連結、查詢驗證狀態碼。
- **Frontend SSR**：詳情頁 `canonical`、結構化資料（JSON-LD）、HTTP 狀態碼對應、H1 與可爬取連結（`<a href>`）、縮圖與摘要控制。
- **CMS / Data**：後台文案與範本變數、企業／商品圖文覆蓋率與營運設定。

**核心原則**：非本 repo 產出的項目，產出明確的**跨團隊交辦規格**，不在錯誤層級硬加補丁。

### 2. 網址、Canonical、轉址與改版防呆協議
調整任何網址形狀、參數規則或進行路徑遷移前，執行三步檢查：
- **先核對實際收錄現況**：動 `canonical` 或網址格式前，先以 Search Console 或 `site:` 確認既有收錄格式，避免無謂的大規模重新收斂。
- **守住 Canonical ↔ Redirect 不變量**：`canonical` 指向的網址必須直接回 `200` 且指回自己，不得再觸發 301／302；比對採**逐字比對**（編碼差異如 `,` vs `%2C`、參數順序皆會影響搜尋引擎判定）。
- **連動面盤點**：同步檢查 canonical／`rel=next`、Edge 與應用層轉址（單跳 301、改版不做整批導回首頁）、SPA 站內連結、用戶端儲存的舊網址（如 `localStorage`）、後端組裝網址、XML Sitemap 與 Gateway 路由前綴。

### 3. 可爬取性、快取與爬蟲預算防護（大型站掉分高發區）
- **篩選與參數爆炸（Faceted Navigation）**：控管多選篩選、排序、追蹤參數與任意搜尋字串，避免百萬級低價值組合消耗爬蟲預算。
- **`robots.txt` 雙重雷區**：(1) 被 `robots.txt` 擋掉的網址，爬蟲讀不到頁面內的 `noindex`；(2) 切勿誤擋渲染所需的 JS／CSS 靜態資源路徑，否則搜尋引擎渲染服務（WRS）會看到壞頁。
- **可爬取連結與分頁**：確保重要入口與分頁使用真實 `<a href>`，不依賴純 JS `onClick` 或無降級連結的無限捲動。
- **CDN 快取與多語系（`hreflang` / Geo-Redirect）**：避免快取 5xx／空畫面、避免未依裝置／語系設好 `Vary`、避免用 IP 強制轉址擋住跨區爬蟲，並確保 `hreflang` 雙向互指且皆指向 `200` 的 canonical 網址。

### 4. 發版安全、狀態碼與效能對爬取率的影響
- **防誤放 `noindex`／測試站外洩**：檢查環境變數、`meta robots` 與 HTTP `X-Robots-Tag` header，確保正式站不會誤掛 `noindex`，且 staging／preview 環境有完整隔離。
- **區分「不存在」與「上游故障」**：實體確認不存在或查詢條件不合法時回 `404`／`410`（搭配不混入首頁 meta 的 `noindex` 空頁）；上游 API 逾時或 `5xx` 則回 **`503` ＋ `Retry-After`** 並避免 SSR 重試風暴，防止後端暫時不穩導致整站退索引。
- **保護 SSR 延遲與核心指標（CWV）**：SSR TTFB 飆升或 5xx 比率拉高會直接觸發搜尋引擎調降爬取頻率；同時留意首屏主圖不要誤加 `loading="lazy"`、預留版面尺寸減少 CLS。

### 5. 跨部門規範衝突鎖定與結構化資料／摘要防護
- **衝突鎖定**：遇到通用 SEO 建議與業務規格或 Infra 安全／防爬限制（如 `noreferrer` 與 Referer 偵測、防爬混淆與摘要）衝突時，不靜默覆寫；確認拍板後寫進程式註解或 ADR。
- **結構化資料與摘要防護**：行內 JSON-LD 跳脫 `<` 為 `\u003c`、缺值整欄省略（不輸出 `"null"`／`"undefined"`／未來日期）、防範無主體圖頁面被推薦區塊圖片搶走搜尋縮圖（`max-image-preview:none`）、局部使用 `data-nosnippet` 避免共用頁尾文字汙染詳情頁摘要、防呆 CMS 變數原樣外洩。

### 6. 爬蟲視角驗證與外部稽核單 4 道關卡
處理外部 SEO 報告或跨部門健檢時，載入 `references/audit-triage.md`：
- **分層抽樣**：不對大型站點做不切實際的全站爬取；每類頁抽「資料齊全＋資料稀疏＋失效 ID」。
- **爬蟲視角**：一律檢查原始 HTTP header、狀態碼、轉址鏈與 SSR 原始 HTML，不以瀏覽器 hydration DOM 為準，不對正式站跑自動化掃描。
- **4 道交付關卡**：引用檔案與行號須經讀檔確認（找不到標 `unlocated`）、每條標明歸屬（`fe`／`be`／`infra`／`data`）、區分**模板層問題**與**資料覆蓋率（M/N）**、區分**已確認**與**推論**並明列需另查 GSC／CrUX 的盲區。

---

## 專案結構

```text
multi-layer-seo-governance/
├── SKILL.md                               # AI 載入的核心治理協議
├── README.md                              # 英文說明文件
├── README.zh-TW.md                        # 繁體中文說明文件（本檔）
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 5 分鐘填完的四層歸屬與決策鎖定範本
│   └── audit-triage.md                    # 外部 SEO 稽核單 4 階段排查與交付關卡
└── scripts/
    └── check-seo-url.mjs                  # 無依賴 Node.js 18+ 爬蟲視角驗證腳本
```

---

## 5 分鐘快速導入

### 1. 安裝 Skill 到你的 AI 工具目錄
- **Claude Code（專案層級）**：`.claude/skills/multi-layer-seo-governance/`
- **Claude Code（使用者層級）**：`~/.claude/skills/multi-layer-seo-governance/`
- **Cursor / Codex / Windsurf / Antigravity**：放入各工具的 skills 目錄（皆讀取 `SKILL.md` frontmatter）

### 2. 建立專案自己的責任地圖
複製 `references/ownership-map.template.md` 到你的專案中（例如 `.claude/skills/seo/ownership-map.md` 或 `docs/seo-ownership.md`），填入各層歸屬、既有拍板的跨部門取捨、以及 staging 測試環境設定。

### 3. 每次改完跑一次爬蟲視角檢查

```bash
# 預設打本機開發伺服器（http://localhost:3000）
node scripts/check-seo-url.mjs '/search?category=electronics&page=1' '/products/12345/'

# 打明確列入白名單的 staging 環境（選配防爬測試 header）
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS=staging.example.com \
BYPASS_HEADER_NAME=x-crawl-test-bypass \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
node scripts/check-seo-url.mjs '/products/12345/'
```

`check-seo-url.mjs`（零外部依賴，Node.js 18+）會自動檢查：
- 轉址跳數（超過 1 跳警示）與是否夾雜非 `301` 狀態碼
- 最終 HTTP 狀態碼、TTFB 延遲（ms）與 HTTP `X-Robots-Tag` header
- `<title>`、`meta robots`、H1 數量、`hreflang` 數量、行內 `application/ld+json` 合法性
- `canonical` 逐字比對；若非自指，自動驗證 `canonical` 目標網址是否直接回 `200` 且指回自己（抓出 canonical ↔ 轉址互指）
- `rel="next"` 是否指回自己
- **安全護欄**：預設僅允許 `localhost` / `127.0.0.1`，未透過 `ALLOWED_HOSTS` 明列的主機（避免誤掃正式站）一律拒跑；非本機自動節流，偵測到異常驗證／蜜罐頁立即中止。

---

## 設計原則

- **治理不變量優先於基礎清單**：`SKILL.md` 保持精簡，稽核手冊與歸屬範本採漸進式載入。
- **尊重跨團隊約束**：把業務規格、架構邊界與安全規則視為與搜尋引擎建議同等的一級約束。
- **以證據取代猜測**：以原始 HTTP 回應與實際程式碼行號作為跨部門協作的共同事實基礎。

## 授權條款

[MIT](./LICENSE)
