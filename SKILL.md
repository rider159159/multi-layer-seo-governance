---
name: multi-layer-seo-governance
description: Use when a change spans two or more layers (edge/CDN/gateway, backend API, SSR frontend, or CMS/data) for URLs, redirects, canonicals, HTTP status codes, or robots/indexability; or when triaging external SEO audit reports and investigating organic traffic drops. Prevents canonical-redirect loops, blanket 4xx->404 de-indexing, duplicate edge/app redirects, silent reversals of locked cross-team decisions, and misassigned audit tickets.
---

# Multi-Layer Technical SEO Governance

Basic SEO syntax belongs in search-engine documentation—models already know it. This skill enforces **cross-layer engineering governance** for large, multi-team SSR websites (CDN/Gateway/Nginx + Backend API + SSR Frontend + CMS/Data).

**Precedence:** If the repository already has its own project-specific SEO skill or ownership map, treat the project's rules as authoritative and use this skill only to fill gaps.

## 1. Establish 4-Layer Ownership Before Editing

Use one consistent 4-layer taxonomy across ownership maps, PRs, and audit reports:

| Layer | Typical Responsibilities | Common Cross-Layer Risks |
| --- | --- | --- |
| `edge` | CDN caching/`Vary`, Gateway/Ingress/Nginx routing (including legacy coexistence), HTTPS & trailing-slash 301s, `Link` canonical headers, `X-Robots-Tag`, `robots.txt`, XML sitemaps, WAF/rate limits | Missing route prefix → legacy 404; wildcard prefix shadows `/sitemap/*`; edge + app duplicate 301s; edge `Link` header conflicts with SSR HTML canonical |
| `be` | Listing/search dynamic meta & JSON-LD, API-generated URLs, query validation status codes | Frontend edits drift from API URL shape or get overwritten by API payloads |
| `fe` | Detail-page canonicals, JSON-LD, SSR HTTP status mapping, H1, internal link formatting, snippet/thumbnail controls | Client-only patches invisible to crawlers; SPA links bypass edge redirects |
| `data` | CMS/backstage title & description templates, variable placeholders, entity images/copy | Missing content misfiled as code bugs; unreplaced `${Var}` placeholders leak to HTML |

Check the project's ownership map before editing. **If none exists, mention it in your summary and ask whether to create one from [references/ownership-map.template.md](./references/ownership-map.template.md)—do not generate new repo docs unsolicited during a small fix.**

**Cross-layer patching rule:**
- Default: if a signal originates in another layer/repo, write a **cross-team handoff specification** instead of patching the wrong layer.
- Exception (active SEO damage): a temporary workaround in the current layer is allowed **only** if accompanied by an inline comment and an entry in the ownership map's **Temporary Patches** table recording: (1) which layer owns the permanent fix, (2) the handoff ticket, and (3) the exact removal condition.

## 2. URL, Canonical, Redirect & Migration Integrity

Run this protocol before changing any URL shape, trailing-slash rule, query-parameter rule, or migration route:

1. **Check Live Index Reality First**
   Inspect what search engines currently index (Search Console or `site:` sampling) before picking a target canonical format. Avoid triggering unnecessary mass re-consolidation when a stable format is already indexed.
2. **Enforce the Canonical ↔ Redirect Invariant**
   - Every URL declared in `rel="canonical"` (HTML or HTTP `Link` header) **must return HTTP `200` directly** and declare itself as canonical. Use only **one** canonical declaration per page (never duplicate `<link rel="canonical">` or conflicting HTML vs. HTTP `Link` canonicals).
   - Never let canonical strip parameters (e.g., default sort/page) while redirect middleware adds them back, creating a canonical↔redirect loop.
   - Keep canonical signals **verbatim-consistent after URL normalization** (preserving `,` vs. `%2C` and query-parameter order), since search engines may treat those variations as separate URLs.
   - Permanent canonicalization redirects (`301` or `308`) should resolve in **one hop directly to the canonical URL** (with the standard 2-hop exception for HSTS preload, which requires upgrading `http://host` to `https://host` on the same host before redirecting to a canonical host/path)—never land on a non-canonical URL that points elsewhere. During migrations, map removed URLs 1:1 to equivalent targets rather than bulk-redirecting unrelated pages to the homepage (soft-404).
3. **Sync All 9 Coupled Surfaces**
   - [ ] Canonical builder (plus `og:url`, JSON-LD `url`, and `rel="next"` if used for non-Google engines)
   - [ ] `edge` (CDN/Nginx) and `fe` redirect middleware (single owner; if temporary overlap exists, log sunset condition)
   - [ ] Internal links (SPA transitions bypass `edge` redirects, so `<a href>` must already match canonical)
   - [ ] Persisted client URLs (`localStorage` browsing history/bookmarks—reconstruct from entity IDs)
   - [ ] `be`-generated URLs (APIs, recommendations, notifications)
   - [ ] XML sitemaps (keep sitemap URLs canonical to avoid wasted 301 hops)
   - [ ] Gateway / ingress route prefixes (allowlist new routes; verify wildcard prefixes like `(/.*)?` will not shadow legacy paths or static files)
   - [ ] `robots.txt` path rules (update allow/disallow patterns when routes move)
   - [ ] Analytics, monitoring, and E2E test URLs (prevent split metrics or false failures after URL changes)

## 3. Cross-Layer Crawlability, Caching & Rate-Limit Hazards

Focus on failures that occur **between layers** (for single-layer fundamentals such as `hreflang` syntax or Core Web Vitals markup, consult Google Search Central):

- **`robots.txt` (`edge`) vs. `noindex` (`fe`):** Blocking a URL in `robots.txt` prevents crawlers from fetching the page and reading `<meta name="robots" content="noindex">`. To de-index, keep crawling allowed and serve `noindex` (or HTTP `X-Robots-Tag: noindex`).
- **Blocked Rendering Assets (`edge` vs. `fe`):** Confirm `robots.txt` and WAF rules do not block JS/CSS bundles (`/_next/`, `/_nuxt/`, asset CDNs) or browser-fetched APIs required to render page content.
- **WAF / Bot-Challenge Soft-200 (`edge`):** Ensure bot protection does not silently serve `200` JS-challenge or honeypot pages to verified crawlers.
- **Edge Rate Limiting Returning `429` (`edge`):** Search engines treat `429` as a server error and throttle crawl rate. Coordinate crawl-rate allowlists/limits with `edge` owners rather than silently letting verified bots hit `429`.
- **CDN Caching Errors or Wrong `Vary` (`edge` vs. `fe`):** Avoid caching `5xx` responses or degraded empty SSR shells at the edge (except deliberate short-TTL origin-protection or `stale-if-error` policies explicitly documented in the ownership map); verify `Vary` headers whenever responses differ by device or locale.
- **User-Input Search Queries in Indexable Pages (`be` vs. `fe`):** When `be` injects user-entered keywords into `<title>` or `<h1>` (or allows arbitrary/combinatorial filter permutations), explicitly define `noindex` / canonical rules so spam or unbounded query strings do not return `200` + self-canonical and waste crawl budget.

## 4. Release Safety & HTTP Status Discipline

- **Guard Against `noindex` & Staging Leaks:** Check `<meta name="robots">`, `<meta name="googlebot">`, and HTTP `X-Robots-Tag` (watching for both `noindex` and `none`, since `none` = `noindex, nofollow`). Confirm production never inherits staging `noindex` flags and staging/preview domains stay blocked from indexing.
- **Distinguish Confirmed Missing (`404`/`410`), Visitor-Facing `401`/`403`/`429`, and SSR Upstream Dependency Failures (`503`):**
  - **Confirmed missing resources (`404`, `410`) or malformed entity IDs on public SSR routes (`400`):** Return **`404`** (or `410` if permanently removed) with a `noindex, follow` empty state that does **not** inherit homepage `og:url`, descriptions, or `Organization`/`WebSite` JSON-LD. Keep HTTP **`400 Bad Request`** for genuine malformed client/API requests rather than blanket-rewriting all `400`s, and pair any SSR `400 → 404` mapping with post-release `404`-rate monitoring so an SSR request-building bug cannot silently turn valid URLs into mass `404`s.
  - **Genuine visitor-facing auth or per-client rate limits (`401`, `403`, `429`):** When the *visitor/caller* lacks authentication, lacks permission for a restricted resource, or triggers per-client rate limiting, **preserve the genuine `401`, `403`, or `429` status and its applicable headers** (`WWW-Authenticate`, `Retry-After`, etc.)—do not mask visitor-facing responses as `503` or `404`.
  - **SSR service's own upstream credential or dependency failures on a valid caller request (`408`, `5xx`, network timeout, or internal service-to-service `401`/`403`/`429`):** When the caller's request is valid (e.g., an indexable public page) but the SSR server's own backend token expired, internal WAF/auth rejected the SSR service, or shared SSR-to-API quotas hit `429`, return short-term **`503` + `Retry-After`** and disable SSR retry storms. Never blanket-map all backend `4xx` to `404` (which tells crawlers valid pages no longer exist), and alert on internal `401`/`403` as config/infra incidents. Never return `200` on error UIs (soft-404).
  - **Note on duration:** `503` protects rankings only during **short-term** outages; sustained `5xx` responses eventually lead to de-indexing.

## 5. Cross-Team Conflicts, Decision Locks & Provenance

Large organizations receive competing inputs from search guidelines, product/SEO specs, external audits, and security/infra rules (e.g., custom schema/breadcrumb specs, `rel="noreferrer"` vs. Referer-based bot detection, anti-scraping vs. search snippets).

1. **Check Existing Locks First:** Read inline comments, ADRs, and the ownership map before modifying unusual SEO behavior. Never silently revert a locked trade-off back to generic SEO advice.
2. **Formal Supersede Workflow (When Specs Legitimately Change):**
   - Before editing a locked decision, share the previous decision's rationale with the requester **and** confirm the change with the existing owner (both sides must stay aligned).
   - Once confirmed, append/update the Decision Lock table with the new owner, date, and rationale **linking to the superseded entry** rather than silently erasing history.
   - If the same decision flips twice within a short period, pause implementation and ask stakeholders for a single finalized spec first.
3. **Commit & PR/MR Provenance:** Every SEO commit and PR/MR description must state **who requested the change and on what basis** (ticket ID, search-engine doc, audit finding, or live index check) so future maintainers know whether it can safely be changed.

## 6. Structured Data, Snippets & Thumbnail Integrity

- **Harden Inline JSON-LD:** Escape `<` as `\u003c` inside `<script type="application/ld+json">` to prevent `</script>` injection; omit missing/invalid properties instead of serializing `"null"`, `"undefined"`, `"Invalid Date"`, or future `dateModified`; parse-validate every block.
- **Prevent Thumbnail Hijacking:** Crawlers select search thumbnails from the *rendered page*, treating `og:image` / schema `image` only as hints. When an indexable detail page has no entity-owned image (logo/banner/photos) but renders related/recommended cards containing other entities' logos (even lazy-loaded or client-only), choose deliberately between providing an entity/category fallback image or outputting `<meta name="robots" content="max-image-preview:none">` (note: `max-image-preview:none` also suppresses rich image previews and Google Discover eligibility, so treat it as a documented product/SEO trade-off rather than a universal default).
- **Scope `data-nosnippet` Selectively:** Apply `data-nosnippet` only on pages where shared boilerplate (e.g., global footer contact blocks) pollutes entity snippets—do not suppress it on pages where that text itself is the primary answer (e.g., dedicated support/contact pages).
- **Guard CMS Template Variables:** Ensure unsupported or missing placeholders (e.g., `${VarName}`) never render verbatim into `<title>` or meta descriptions.

## 7. Crawler-Perspective Verification & Audit Triage

Browser DevTools show hydrated client DOM and hide redirect chains, HTTP `Link` / `X-Robots-Tag` headers, status codes, and SSR vs. CSR gaps. Always verify at the raw HTTP/SSR layer.

### Quick Verification After Any Change

Run the bundled zero-dependency checker against localhost or an explicitly allowlisted staging host:

```bash
# Localhost (prefix non-200 URLs with --expect <status> for 404/503 verification)
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# Staging host requiring bot/captcha bypass header, verifying production canonical origin
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'
```

The script verifies: redirect hops (`301`/`308` permanent vs. temporary), final status (or `--expect 404`/`--expect 503` including `Retry-After` and empty-page metadata leakage checks), TTFB, `<head>`-scoped `<title>` and canonicals (ignoring inline SVG `<title>` in `<body>`), duplicate canonicals, HTML vs. HTTP `Link` canonical conflicts, `CANONICAL_ORIGIN` leaks (strict on canonical/`og:url`, environment-origin leak detection on JSON-LD `url`), canonical↔redirect loops, exact robots directive parsing across `robots`/`googlebot`/`X-Robots-Tag` (never misreading `max-image-preview:none` as `none`), `H1` count, JSON-LD syntax + `"null"`/`"undefined"`/`"Invalid Date"` warnings, and secondary `rel="next"` self-loops (Google no longer uses `rel="next"`/`"prev"`, though other crawlers may). Bypass headers are only sent to hosts marked `!bypass`/`REQUIRE_BYPASS_HOSTS` (never `DENY_HOSTS`), and spoofed crawler User-Agents are refused on non-local hosts.

### External Audits & Organic Traffic Drops

Load and follow [references/audit-triage.md](./references/audit-triage.md) end-to-end before delivering findings or creating cross-team tickets.
