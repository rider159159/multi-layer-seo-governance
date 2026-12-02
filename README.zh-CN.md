# Multi-Layer Technical SEO Governance（大型多层架构项目 SEO 治理 Skill）

[English](./README.md) | [繁體中文](./README.zh-TW.md) | **简体中文** | [日本語](./README.ja.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md)

> 说明：本项目文档以英文版 [README.md](./README.md) 为准，翻译版本可能偶有滞后。

> 一套面向**大型、多团队、多层架构（CDN / Gateway / Nginx + 后端 API + SSR 前端 + CMS 数据层）**网站的 Technical SEO Agent Skill。已在 Claude Code 实测验证，也适用于其他支持 `SKILL.md` 格式的 AI 开发工具。

---

## 为什么需要这个 Skill？

市面上大多数公开的 SEO Skill 侧重基础规范（title 长度、meta 写法、基础内容建议等），这些通用知识现代模型本身就已经掌握。

但在大型项目与跨部门协作的真实环境里，架构层级多、迭代节奏快、各团队关注指标不同，**现实环境的复杂度很容易让 SEO 信号随时间跑偏或互相冲突**：

1. **多层重定向与 URL 规范各自演进，容易产生偏差**
   当 CDN、Gateway/Nginx、SSR middleware、前端 SPA 链接与 Sitemap 分属不同层级时，任一层修改参数或斜线规则而其他层未同步，就容易出现多跳重定向、混用临时重定向（`302`/`307`）与永久重定向（`301`/`308`）、重定向落点不是 canonical，甚至 HTML 与 HTTP `Link` header 给出互相矛盾的 canonical。
2. **新旧系统共存与路由分流，容易出现边界盲区**
   大型网站常处于渐进式迁移（Strangler-Fig）或微前端共存状态，新路由漏加分流前缀会落到旧站 404，过宽的通配符前缀可能覆盖既有静态资源，或者 Edge 与应用层叠加重复重定向却没有清理机制。
3. **跨部门权衡缺乏锁定，容易在不知情下互相覆盖**
   搜索引擎通用建议常与产品/SEO 规格、安全与防爬策略（如 Referer 规则、机器人识别、WAF 限流）产生权衡。缺少决策锁定与正式变更（supersede）流程时，后续开发者或 AI 很容易出于好意“改回标准写法”，导致规则来回拉扯。
4. **状态码误判、缓存与抓取限流，往往比单页 meta 更伤流量**
   将后端所有 `4xx`（含 `401`/`403`/`408`/`429`）一律转成 `404`、发布误带 `noindex`/`none` 或 `X-Robots-Tag`、CDN 缓存错误页、Edge 限流对已验证爬虫返回 `429`，或让用户输入搜索词产生大量可索引 `200` 页，都是大型网站自然流量骤降的高发根因。
5. **审计归属不清与浏览器视角盲区**
   外部 SEO 报告常把 `edge`、`be`、`data` 层问题全部分配给前端；而直接看浏览器 DevTools 看到的是 hydration 后的 DOM，看不到原始 HTTP 状态码、响应头（`Link`、`X-Robots-Tag`、`Retry-After`）、重定向链与 SSR 原始 HTML。

这个 Skill 不重复搜索引擎基础教程，而是固化**四层责任边界、变更前 9 点联动检查、跨团队冲突锁定与正式变更流程、外部审计 4 道交付关卡，以及带回归测试的零依赖校验脚本**。

---

## 核心治理模块

1. **统一四层归属标签（`edge` / `be` / `fe` / `data`）**：改动前先确认信号产出层；默认输出跨团队交接规格，仅在 SEO 损害正在发生时允许临时补丁，且必须记录永久负责层、交接单与移除条件。
2. **URL、Canonical、重定向与迁移防呆**：先查实际收录现状（GSC / `site:`）、每页只保留单一 canonical 来源（`canonical -> 200 -> self-canonical`，规范化后逐字一致）、永久重定向（`301`/`308`）一跳直达 canonical（HSTS preload 的同域名 HTTPS 升级除外），并同步盘点 9 个联动面（canonical、重定向、SPA 站内链接、`localStorage`、后端 URL、Sitemap、Gateway 前缀、`robots.txt`、统计分析与 E2E 地址）。
3. **跨层可抓取性、缓存与限流隐患**：聚焦跨层接缝——`robots.txt`（`edge`）与 `noindex`（`fe`）互斥、渲染所需 JS/CSS/API 被拦截、WAF 对爬虫返回软 200 验证页、Edge 限流对爬虫返回 `429`、CDN 缓存错误页或缺少 `Vary`，以及后端拼入用户输入词时的 `noindex` 规则。
4. **发布安全与状态码纪律**：分三种情况处理：确认不存在的资源（`404`/`410`，公开页面的非法 ID 也返回 `404`，空页不带首页或半成品 metadata）；访客自身未登录、无权限或被限流（保持 `401`/`403`/`429` 及对应响应头，不包装成 `503`）；SSR 服务自身请求上游失败（`408`/`5xx`/超时，或内部的 `401`/`403`/`429`）时，主要内容无法加载才返回短期 **`503` + `Retry-After`**，仅次要模块失败则照常返回 `200` 并省略该模块（不一律转 404，避免整批页面退索引）。
5. **决策锁定、正式变更与溯源记录**：禁止静默改回已锁定的跨部门权衡；规格正式调整时走 supersede 流程，并在会改变爬虫可见行为的 PR/MR 中记录需求方与依据。
6. **外部审计 4 阶段排查与 4 道关卡**：先查未合并分支/MR 避免重复劳动、采用分层抽样（数据全 + 数据缺 + 失效 ID）、以原始 HTTP/SSR 为准、代码引用锚定 `file:line @ commit`（找不到标 `unlocated`），并区分模板层问题与数据覆盖率（`M/N`）。

---

## 项目结构

```text
multi-layer-seo-governance/
├── SKILL.md                               # 核心跨层治理协议
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文（本文件）
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어
├── README.es.md                           # Español
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 四层归属、决策锁定与临时补丁模板
│   └── audit-triage.md                    # 外部 SEO 审计 4 阶段排查与归属流程
└── scripts/
    ├── check-seo-url.mjs                  # 零依赖 Node.js 18+ 爬虫视角校验脚本
    └── check-seo-url.test.mjs             # 内置 node:test 回归测试套件
```

---

## 5 分钟快速接入

### 1. 安装 Skill 到 AI 工具目录
- **Claude Code（项目级）**：`.claude/skills/multi-layer-seo-governance/`
- **Claude Code（用户级）**：`~/.claude/skills/multi-layer-seo-governance/`
- **其他支持 `SKILL.md` 的工具**：放入对应 skills 目录。

> 若仓库已有项目专属的 SEO skill 或归属文档，以项目规则为准，本 skill 仅用于补齐跨层治理缺口。

### 2. 建立项目归属地图
复制 `references/ownership-map.template.md` 到仓库中（如 `.claude/skills/seo/ownership-map.md` 或 `docs/seo-ownership.md`），填入各层负责人、已锁定决策、临时补丁与测试环境参数。

### 3. 从爬虫视角运行校验

```bash
# 本地开发服务（在非 200 URL 前加 --expect 404 / --expect 503）
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# 校验需要 bypass header 的 staging 环境，并检查正式域名 canonical 与可索引性
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# 运行内置回归测试
node --test scripts/check-seo-url.test.mjs
```

`check-seo-url.mjs`（零外部依赖，Node.js 18+）自动检查：
- 重定向跳数（多出的跳数仅警告，`STRICT_REDIRECT_HOPS=1` 改判失败）、永久（`301`/`308`）与临时（`302`/`303`/`307`）区分、重定向环保护，以及落点是否直接为 canonical
- 最终 HTTP 状态码、TTFB（ms）与单次请求超时保护（`AbortSignal.timeout`）
- `--expect 404` / `--expect 503` 预期状态校验（4xx 泄漏首页 `og:url` 判失败；4xx 带 `Organization`/`WebSite` JSON-LD、503 缺少 `Retry-After` 仅警告）
- 仅校验 `<head>` 中的 `<link rel="canonical">` 与 `<title>`（不误算 `<body>` 中的 inline SVG `<title>` 或多余 canonical）、HTML 与 HTTP `Link` header 冲突、`CANONICAL_ORIGIN` 校验（canonical/`og:url` 严格匹配，JSON-LD `url` 仅检出测试/本地环境域名泄漏）、canonical ↔ 重定向互指，以及次要信号 `rel="next"` 自指检查（注：Google 已不再使用 `rel="next"`，保留供其他引擎参考）
- 跨层索引信号精确切分：同时汇总 `<meta name="robots">`、`<meta name="googlebot">` 与 HTTP `X-Robots-Tag`（识别 `noindex` 与 `none`，不会误判 `max-image-preview:none`；开启 `EXPECT_INDEXABLE=1` 直接判失败）
- 重复 meta description、排除注释与 `<template>` 后的 `H1` 数量、JSON-LD 语法与 `"null"`/`"undefined"`/`"Invalid Date"`/未来 `dateModified` 警告
- 安全护栏：默认仅允许 localhost、bypass header **仅发送**给标记 `!bypass`/`REQUIRE_BYPASS_HOSTS` 的主机（绝不发往 `DENY_HOSTS`）、`DENY_HOSTS` 锁定生产域名（仅允许 `ALLOW_PRODUCTION_SAMPLE=<n>` 经批准的小量抽样，最多 10 个 URL 且强制间隔）、非本地拒绝爬虫 UA（自有 staging 可通过 `ALLOW_CRAWLER_UA_HOSTS` 显式放开）、非本地限速，以及命中 `HONEYPOT_MARKER`、WAF challenge 头或非预期非本地 `403`/`429` 时立即整批中止

---

## 许可证

[MIT](./LICENSE)
