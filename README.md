# Multi-Layer Technical SEO Governance (Agent Skill)

**English** | [繁體中文](./README.zh-TW.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md)

> A Technical SEO Agent Skill for **large, multi-team, multi-layer SSR websites** (CDN/Gateway/Nginx + Backend API + SSR Frontend + CMS/Data). Tested with Claude Code and designed for other tools that support the `SKILL.md` format.

---

## Why This Skill Exists

Most public SEO skills focus on foundational checklists (title lengths, meta tags, basic copywriting) that modern coding agents already know.

In large, fast-moving organizations with layered infrastructure and multiple teams, **real-world architectural complexity naturally causes SEO signals to drift or collide over time**:

1. **Multi-layer URL & redirect drift:** When CDNs, gateways/Nginx, SSR middleware, SPA links, and XML sitemaps evolve across different teams, small changes easily introduce multi-hop chains, temporary `302`/`307` redirects instead of `301`/`308`, redirects landing on non-canonical URLs, or conflicting HTML vs. HTTP `Link` canonicals.
2. **Legacy coexistence & routing seams:** During gradual migrations (Strangler-Fig) or micro-frontend splits, missing route prefixes route new pages to legacy 404s, broad regex prefixes shadow static assets like sitemaps, or edge and app layers stack duplicate redirects without a sunset plan.
3. **Cross-team trade-offs silently reverted:** Search-engine guidance often interacts with product/SEO specs and security/infra rules (Referer policies, bot protection, WAF rate limits). Without formal decision locks and a supersede workflow, well-meaning "fixes" repeatedly bounce back and forth.
4. **High-impact status, caching & crawl-rate regressions:** Blanket-mapping all backend `4xx` responses (including `401`/`403`/`408`/`429`) to `404`, leaking `noindex`/`none` or `X-Robots-Tag` in releases, caching error pages at the CDN, letting edge rate limits return `429` to verified bots, or exposing unbounded user-input search URLs to crawlers can hurt organic traffic far more than meta tweaks.
5. **Misassigned audits & browser blind spots:** External audits often assign `edge`, `be`, or `data` issues to `fe` teams—while inspecting SEO in browser DevTools shows hydrated client DOM instead of raw HTTP status codes, headers (`Link`, `X-Robots-Tag`, `Retry-After`), redirect chains, and initial SSR HTML.

This skill encodes **4-layer ownership governance, pre-change blast-radius checks, cross-team conflict locks, external audit triage gates, and a tested zero-dependency verification script**.

---

## Core Governance Modules

1. **Unified 4-Layer Taxonomy (`edge` / `be` / `fe` / `data`):** Map which layer owns each signal before editing; write cross-team handoffs by default, and allow temporary cross-layer workarounds only with a documented ticket and removal condition.
2. **URL, Canonical, Redirect & Migration Integrity:** Verify live index reality first, enforce a single canonical source per page (`canonical -> 200 -> self-canonical`, verbatim-consistent after URL normalization), ensure permanent redirects (`301`/`308`) land directly on canonical in one hop (HSTS-preload same-host HTTPS upgrade excepted), and walk all 9 coupled surfaces (canonicals, redirects, SPA links, `localStorage`, backend URLs, sitemaps, gateway prefixes, `robots.txt`, and analytics/E2E URLs).
3. **Cross-Layer Crawlability, Caching & Rate-Limit Hazards:** Guard `robots.txt` (`edge`) vs. `noindex` (`fe`) contradictions, blocked JS/CSS rendering assets, WAF soft-200 challenges, bot `429` throttling, CDN error caching / `Vary`, and user-input query pages returning `200` + self-canonical.
4. **Release Safety & Status Discipline:** Separate three cases: confirmed missing resources (`404`/`410`, or malformed public entity IDs → `404`, with an empty state free of homepage or half-built metadata); the visitor's own auth or rate limits (stay `401`/`403`/`429` with their headers—never a `503`); and the SSR service's own upstream failures on a valid request (`408`/`5xx`/timeouts or internal `401`/`403`/`429` → short-term `503` + `Retry-After` when the primary content cannot load, `200` without the module when only a secondary one fails).
5. **Decision Locks, Supersede Workflow & Provenance:** Never silently undo locked cross-team trade-offs; follow a formal supersede workflow when specs legitimately change, and document requester + basis in the PR/MR of every crawler-visible change.
6. **External Audit Triage & 4-Gate Verification:** Check unmerged branches/MRs first, use stratified sampling (data-rich + data-sparse + invalid ID), verify raw HTTP/SSR responses, pin code citations to `file:line @ commit` (`unlocated` over guessing), and separate template defects from data-coverage ratios (`M/N`).

---

## Structure

```text
multi-layer-seo-governance/
├── SKILL.md                               # Core cross-layer governance protocol
├── README.md                              # English (this file)
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어
├── README.es.md                           # Español
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 4-layer ownership, decision locks & temporary patches template
│   └── audit-triage.md                    # 4-stage external SEO audit triage & attribution workflow
└── scripts/
    ├── check-seo-url.mjs                  # Zero-dependency Node.js 18+ HTTP/SSR SEO verifier
    └── check-seo-url.test.mjs             # Built-in node:test regression suite
```

---

## Installation & Setup (5 Minutes)

### 1. Install the skill

**Option A — One-line CLI install (recommended, works with Claude Code and other `SKILL.md`-compatible agents):**

```bash
npx skills add rider159159/multi-layer-seo-governance
```

**Option B — Manual copy:**

- **Claude Code (project-level):** `.claude/skills/multi-layer-seo-governance/`
- **Claude Code (user-level):** `~/.claude/skills/multi-layer-seo-governance/`
- **Other `SKILL.md`-compatible tools:** place in the tool's configured skills directory.

> If your repository already has a project-specific SEO skill, it takes precedence—this skill fills cross-layer governance gaps without overriding local conventions.

> Paths below are relative to the skill folder. If you installed it with npx for Claude Code, run `cd .claude/skills/multi-layer-seo-governance` first. In step 2, copy the template to your own repo.

### 2. Instantiate your project's ownership map

Copy `references/ownership-map.template.md` into your repo (e.g., `.claude/skills/seo/ownership-map.md` or `docs/seo-ownership.md`) and fill in layer owners, locked decisions, temporary patches, and staging verification settings.

### 3. Verify changes from the crawler's perspective

```bash
# Local dev server (use --expect 404 / --expect 503 before non-200 URLs)
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# Staging host requiring bypass header + production canonical-origin check
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# Run the built-in regression test suite
node --test scripts/check-seo-url.test.mjs
```

Example output (`node scripts/check-seo-url.mjs '/products/12345' --expect 404 '/products/missing' --expect 503 '/search?bad=1'`):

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

What `check-seo-url.mjs` verifies automatically (zero dependencies, Node.js 18+):
- Redirect hops (extra hops are warnings; `STRICT_REDIRECT_HOPS=1` fails them), permanent (`301`/`308`) vs. temporary (`302`/`303`/`307`), redirect-loop protection, and ensuring redirects land directly on canonical
- Final HTTP status, TTFB (`ms`), and per-request timeout (`AbortSignal.timeout`)
- Non-200 assertions via `--expect 404` / `--expect 503` (a 4xx homepage `og:url` leak fails; `Organization`/`WebSite` JSON-LD on a 4xx and a `503` without `Retry-After` are warnings)
- `<head>`-scoped `<link rel="canonical">` & `<title>` (ignoring inline SVG `<title>` or stray canonicals in `<body>`), HTML vs. HTTP `Link` header canonical conflicts, `CANONICAL_ORIGIN` leak checks (strict on canonical/`og:url`; environment-origin leak check on JSON-LD `url`), canonical↔redirect loops, and secondary `rel="next"` self-loops (Google no longer uses `rel="next"`, kept for other crawlers)
- Exact robots directive parsing across `<meta name="robots">`, `<meta name="googlebot">`, and HTTP `X-Robots-Tag` (catches `noindex` and `none` without false-flagging `max-image-preview:none`; upgradeable to failure with `EXPECT_INDEXABLE=1`)
- Duplicate meta description, `H1` count (ignoring comments and `<template>`), and JSON-LD syntax + `"null"`/`"undefined"`/`"Invalid Date"`/future `dateModified` warnings
- Safety guardrails: localhost-only by default, mandatory bypass headers sent **only** to `!bypass`/`REQUIRE_BYPASS_HOSTS` (never `DENY_HOSTS`), `DENY_HOSTS` production lock (only a small user-approved sample via `ALLOW_PRODUCTION_SAMPLE=<n>`, max 10 URLs, always paced), refusal of crawler User-Agents on non-local hosts (a staging host you control can opt in via `ALLOW_CRAWLER_UA_HOSTS`), non-local pacing, and immediate batch abort on `HONEYPOT_MARKER`, WAF challenge headers, or unexpected non-local `403`/`429`

---

## License

[MIT](./LICENSE)
