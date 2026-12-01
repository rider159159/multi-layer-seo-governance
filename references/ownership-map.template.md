# SEO Ownership Map & Decision Lock (Template)

Copy this file into your repository (e.g., `.claude/skills/seo/ownership-map.md` or `docs/seo-ownership.md`) and fill in the placeholders. Keep only project-specific facts here—link to existing code comments and ADRs rather than duplicating them.

## 1. 4-Layer Ownership Map

| Surface / Signal | Owner (`edge` / `be` / `fe` / `cms`) | Repo or System | Notes & Gotchas |
| --- | --- | --- | --- |
| Route split (new SSR app vs. legacy app) | `edge` | `<infra-repo>/gateway/*.yaml` | List prefix rules; watch regexes (`(/.*)?`) shadowing static/legacy paths |
| HTTPS, apex→www, trailing-slash `301` | `edge` or `fe` (pick **one**) | `<nginx-or-middleware>` | Avoid running redirects in both layers; remember SPA links bypass edge |
| CDN caching, `Vary`, Geo-redirects, `X-Robots-Tag` | `edge` | `<cdn-or-ingress-config>` | Confirm 5xx/empty pages are never cached and prod never inherits `noindex` |
| `robots.txt` and XML sitemaps | `edge` / `legacy` | `<path-or-job>` | Confirm JS/CSS assets are allowed and sitemap URLs match canonical format |
| Listing / search meta, JSON-LD, `rel=next` | `be` | `<backend-repo>` | Note any frontend post-processing (e.g., canonical parameter filtering) |
| Editorial title / description templates | `cms` | `<cms-api>` + `<var-replacer>` | List supported template variables and fallback chain |
| Detail-page canonical, JSON-LD, status codes, H1 | `fe` | `<modules-or-composables>` | |
| Backend-generated internal URLs | `be` | `<backend-repo>` | Must stay aligned with canonical URL shape |
| Bot protection, WAF, captcha gate, rate limits | `edge` | `<waf-or-nginx>` | Document frontend constraints (e.g., Referer rules, staging bypass header) |

## 2. Canonical, Redirect & Crawl-Budget Matrix

| Page Type | Canonical Shape | Non-Canonical Handling | Indexability / Crawl Rule |
| --- | --- | --- | --- |
| Detail pages (e.g., `/products/:id/`) | Trailing slash: Yes / No | Single-hop `301` via `<layer>` | `index, follow` (unless missing → `404`/`410` + `noindex`) |
| Search / faceted listing pages | Trailing slash: Yes / No; stripped params: `<sort, utm, ...>` | Single-hop `301` via `<middleware>` | Specify when multi-filter or arbitrary keyword URLs become `noindex` |
| Empty / error states | Self or omitted | `404`/`410` (missing), `503` + `Retry-After` (upstream outage) | `noindex, follow` (no homepage metadata fallback) |

Known byte-level mismatches still pending cleanup (if any):
- Encoding differences (e.g., `,` vs `%2C`): `<status>`
- Query parameter ordering (e.g., `a&b` vs `b&a`): `<status>`
- Multi-locale / `hreflang` policy: `<none | reciprocal rules & x-default>`

## 3. Page Type ↔ Code Entry Points

Keep updated during refactors. Always verify exact paths and line numbers with direct file reads before citing them in audit reports.

| Page Type | Route | SEO Entry File | Notes |
| --- | --- | --- | --- |
| Home | `/` | `<path>` | Note where the single `<h1>` lives |
| Detail | `/<entity>/[id]` | `<path>` | Not-found / status handler: `<path>` |
| Listing / Search | `/search` | `<path>` | Backend SEO payload + frontend canonical helper |
| Non-indexable / internal | `/preview`, `/internal/*` | N/A | Skip in SEO audits; verify `noindex` or auth |

## 4. Locked Cross-Team Decisions (Do Not Silently Revert)

Record deliberate deviations from generic search-engine guidelines so future engineers and AI agents do not bounce them back.

| Topic | Locked Behavior | Reason & Decision Owner | Code / ADR Reference |
| --- | --- | --- | --- |
| `<e.g., Schema description field>` | `<Shares editorial meta template>` | `<Product/SEO spec, Ticket #..., YYYY-MM-DD>` | `<path/to/file>` |
| `<e.g., Breadcrumb hierarchy>` | `<Home → Parent → Detail>` | `<SEO/UX sign-off, Ticket #..., YYYY-MM-DD>` | `<path/to/file>` |
| `<e.g., Internal link rel>` | `<noopener only; no noreferrer>` | `<Infra Referer-based bot scoring>` | `<path/to/lint-rule>` |
| `<e.g., Footer data-nosnippet>` | `<Scoped to detail routes only>` | `<Prevents boilerplate from overriding snippets>` | `<path/to/footer>` |

## 5. Verification Environment Settings

- **Local dev base URL:** `http://localhost:3000`
- **Staging base URL:** `<https://staging.example.com>`
- **Staging bot/captcha bypass header:** `<header-name>` (env var: `<ENV_VAR_NAME>`, request from `<team>`)
- **Production automated requests:** Prohibited (WAF / shared IP block risk)
- **Canonical origin hardcoded in SSR:** `<https://www.example.com>`
