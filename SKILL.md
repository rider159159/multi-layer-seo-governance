---
name: multi-layer-seo-governance
description: Use when modifying URLs, canonicals, redirects, HTTP status codes, robots/noindex/X-Robots-Tag, hreflang, caching/routing, structured data (JSON-LD), breadcrumbs, H1, pagination, or new routes in a large multi-layer or multi-team SSR web application (CDN/Gateway/Nginx + SSR + Backend API + CMS), or when investigating organic traffic drops and triaging external SEO audit reports. Prevents canonical-redirect loops, crawl-budget traps, release noindex leaks, silent reversals of cross-team trade-offs, and misassigned audit tickets.
---

# Multi-Layer Technical SEO Governance

Basic SEO syntax belongs in search-engine documentation—models already know it. This skill enforces the **cross-layer engineering discipline** needed in large, multi-team SSR websites (CDN/Gateway/Nginx + SSR + Backend API + CMS + Legacy coexistence) so SEO signals stay consistent across releases and organizational boundaries.

## 1. Establish 4-Layer Ownership Before Editing

Before writing code or opening tickets, consult the project's ownership map (create one from [references/ownership-map.template.md](./references/ownership-map.template.md) if absent) across four layers:

| Layer | Typical Responsibilities | Common Seam Risks |
| --- | --- | --- |
| **Edge / Infra** (CDN, Gateway, Nginx, WAF) | Path routing (new vs legacy), HTTP→HTTPS & trailing-slash 301s, `X-Robots-Tag`, `robots.txt`, XML sitemaps, cache `Vary`, Geo-redirects, bot/WAF rules | Missing route prefix → legacy 404; wildcard prefix shadows `/sitemap/*`; duplicate edge + app redirects; cached error pages |
| **Backend / API** | Listing/search dynamic meta & JSON-LD, `rel=next`, API-assembled URLs, query validation status codes | Frontend tweaks drift from API URL shape or get overwritten by API payloads |
| **Frontend SSR** | Detail-page canonicals, JSON-LD, HTTP status mapping, H1, crawlable `<a href>` links, snippet/thumbnail controls, SSR performance | Client-only fixes invisible to crawlers; SSR regressions dropping initial HTML content |
| **CMS / Data** | Editorial title/description templates, variable interpolation, entity media/copy completeness | Missing content misfiled as code bugs; unreplaced template tokens leak to HTML |

**Hard rule:** If a signal originates outside the current repository, **produce a cross-team handoff specification** instead of adding a compensating patch in the wrong layer.

## 2. URL, Canonical, Redirect & Migration Integrity

Run this protocol before changing any URL shape, trailing-slash rule, query-parameter handling, or site-migration route:

1. **Check Live Index Reality First**
   Inspect how search engines currently index the affected routes (Search Console or `site:` sampling) before choosing a target canonical format. Avoid unnecessary mass re-consolidation when a stable format is already indexed.
2. **Enforce the Canonical ↔ Redirect Invariant**
   - Every URL declared in `<link rel="canonical">` **must return HTTP `200` directly** and declare itself as canonical.
   - Never let canonical strip parameters (e.g., default sort/page) while a redirect rule adds them back, creating a canonical↔redirect loop.
   - Compare URLs **byte-for-byte**: search engines treat encoding differences (`,` vs `%2C`) and query-parameter order (`a=1&b=2` vs `b=2&a=1`) as separate URLs even if app routers normalize decoded queries.
   - Canonicalization redirects should resolve in **one `301` hop** directly to the canonical shape. During migrations, map removed URLs 1:1 to equivalent targets—bulk-redirecting unrelated pages to the homepage is treated as a soft-404.
3. **Sync All 7 Coupled Surfaces**
   - [ ] Canonical builder (plus `rel=next`, `og:url`, JSON-LD `url`)
   - [ ] Edge (CDN/Nginx) and app-layer redirect middleware (single owner, no overlap)
   - [ ] Internal links (SPA client transitions bypass edge redirects, so `<a href>` must already match canonical)
   - [ ] Persisted client URLs (`localStorage` history/bookmarks—reconstruct from IDs rather than storing raw URLs)
   - [ ] Backend-generated URLs (APIs, recommendations, notifications)
   - [ ] XML sitemaps (keep sitemap URLs 100% canonical to avoid wasted 301 crawl hops)
   - [ ] Gateway / ingress route prefixes (verify new paths are allowlisted and wildcard prefixes like `(/.*)?` will not swallow legacy paths or static files)

## 3. Crawlability, Rendering, Caching & Internationalization

These are leading causes of sudden indexation or organic-traffic drops on large websites:

- **Faceted Navigation & Crawl Budget:** Control combinatorial URLs (multi-select filters, sort variants, tracking parameters, unbounded search keywords) via canonicalization, `noindex`, or parameter rules so low-value permutations do not drain crawl budget from core pages.
- **`robots.txt` vs. `noindex` Contradiction:** Blocking a URL in `robots.txt` prevents crawlers from fetching it and seeing `<meta name="robots" content="noindex">` (it can stay indexed without a snippet). To de-index, allow crawling and serve `noindex`.
- **Never Block Rendering Assets:** Confirm `robots.txt` and WAF rules do not block JS/CSS bundles or SSR-critical endpoints (e.g., `/_next/`, `/_nuxt/`, asset CDNs), or the search engine's rendering service will see broken/blank pages.
- **Crawlable Navigation & Pagination:** Use real `<a href="...">` links for category hubs, breadcrumbs, and pagination (`?page=2`). Never rely exclusively on JS `onClick` handlers or infinite scroll without crawlable fallback links.
- **CDN Caching & `Vary` Safety:** Never cache `5xx` responses or degraded empty SSR shells at the edge; verify `Vary` headers when responses differ by device or locale; ensure bot-protection/WAF challenges do not silently return `200` JS-challenge pages to verified crawlers.
- **Internationalization (`hreflang`) & Geo-Redirects:** Avoid automatic IP-based redirects that force crawlers (often crawling from US IPs) onto a single locale—prefer locale banners or explicit URLs. Ensure `hreflang` annotations are reciprocal, point only to `200` self-canonical URLs, and include `x-default` where appropriate.

## 4. Release Safety, HTTP Status Discipline & Crawl Rate

- **Guard Against `noindex` & Staging Leaks:** Verify both `<meta name="robots">` and HTTP `X-Robots-Tag` headers on release. Ensure staging/preview domains cannot be indexed (`X-Robots-Tag: noindex` or auth), and production env configs can never inherit staging `noindex` flags.
- **Separate Missing Entities (`404`/`410`) from Upstream Outages (`503`):**
  - Confirmed missing entity or invalid query/filter input (`4xx` from backend) → return **`404`** (or `410` if permanently gone) with a `noindex, follow` empty state that does **not** inherit homepage descriptions, `og:url`, or `Organization` schema.
  - Upstream API timeout or `5xx` during SSR → return **`503` + `Retry-After`** and disable SSR retry storms against failing backends. Never return `404` on backend outages (risks mass de-indexing) and never return `200` on error UIs (soft-404).
- **Protect SSR Latency & Rendering Signals:** Elevated SSR TTFB or `5xx` rates directly cause search engines to throttle crawl rate. Also guard core rendering signals during UI changes: never put `loading="lazy"` on above-the-fold LCP hero images, and reserve layout space for dynamic banners/ads to prevent CLS regressions.

## 5. Cross-Team Conflict Resolution & Decision Lock

Large organizations receive competing inputs from search guidelines, product/SEO specs, external agencies, and security/infra teams.

1. **Never silently revert a deliberate trade-off** back to generic SEO best practice. Common real-world trade-offs include:
   - *Search spec vs. Product/SEO PM spec* (custom schema fields, fallback naming, breadcrumb hierarchy).
   - *Link attributes vs. Infra bot detection* (e.g., `rel="noreferrer"` stripping `Referer` headers and causing bot-scoring false positives on internal clicks).
   - *Anti-scraping vs. Search snippets* (obfuscated contact info causing crawlers to pull unrelated boilerplate into snippets).
2. **Check code comments and ADRs first** to see if an unusual pattern is already a locked decision.
3. **If undocumented, surface the trade-off before editing** and lock the agreed decision in an inline comment or ADR (including owner, reason, and date) so future contributors and agents do not bounce it back.

## 6. Structured Data, Snippets & Thumbnail Integrity

- **Harden Inline JSON-LD:** Escape `<` as `\u003c` inside `<script type="application/ld+json">` to prevent `</script>` injection from CMS/user text; omit missing/invalid properties rather than outputting `"null"`, `"undefined"`, `"Invalid Date"`, or future `dateModified`; validate with a strict JSON parser.
- **Prevent Thumbnail Hijacking:** Crawlers select search thumbnails from the *rendered page*, treating `og:image` / schema `image` only as hints. When an indexable detail page lacks entity-owned imagery (logo/photos) but renders related/recommended cards containing other entities' logos (even lazy-loaded or client-only), output `<meta name="robots" content="max-image-preview:none">`.
- **Scope `data-nosnippet` Narrowly:** Apply `data-nosnippet` to global footer contact info or boilerplate only on detail routes where it pollutes entity snippets—never site-wide, or brand-support searches lose snippets.
- **Guard CMS Template Variables:** Ensure unresolved template placeholders (e.g., `${VarName}`) never leak verbatim into rendered `<title>` or meta descriptions.

## 7. Crawler-Perspective Verification & External Audit Triage

Browser DevTools show hydrated client DOM and hide redirect chains, `X-Robots-Tag` headers, status codes, and SSR vs. CSR gaps. Always verify from the raw HTTP/SSR layer.

### Quick Verification After Any Change

Run the bundled zero-dependency checker against localhost or an explicitly allowlisted staging host:

```bash
node scripts/check-seo-url.mjs '/search?category=electronics&page=1' '/products/12345/'
```

For staging hosts behind bot/captcha protection:

```bash
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS=staging.example.com \
BYPASS_HEADER_NAME=x-crawl-test-bypass \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
node scripts/check-seo-url.mjs '/products/12345/'
```

The script checks redirect hops (`301` vs `302`), final HTTP status, TTFB (`ms`), HTTP `X-Robots-Tag`, `<title>`, `meta robots`, `H1` count, `hreflang` count, JSON-LD parse validity, byte-for-byte `canonical` self-match (and verifies non-self canonical targets return `200` + self-canonical), and `rel="next"` loops. It refuses unallowlisted hosts by default to prevent accidental production scans.

### Handling External Audit Reports or Traffic Drops

Load and follow [references/audit-triage.md](./references/audit-triage.md) end-to-end before delivering findings or creating cross-team tickets.
