# Multi-Layer Technical SEO Governance (Agent Skill)

**English** | [繁體中文](./README.zh-TW.md)

> A Technical SEO Agent Skill for **large, multi-team, multi-layer SSR websites** (CDN/Gateway/Nginx + SSR + Backend API + CMS). Works with Claude Code, Codex, Cursor, Windsurf, Antigravity, and other `SKILL.md`-compatible coding agents.

---

## Why This Skill Exists

Most public SEO skills focus on foundational checklists (title lengths, meta tags, copywriting basics) that modern coding agents already know.

In large, fast-moving organizations with layered infrastructure and multiple teams, **real-world architectural complexity naturally causes SEO signals to drift or collide over time**. Common failure points include:

1. **Multi-layer URL & redirect drift:** When CDNs, gateways/Nginx, SSR middleware, SPA links, and XML sitemaps evolve across different teams, small changes easily introduce multi-hop chains, `302` vs `301` mismatches, or canonical URLs that redirect elsewhere.
2. **Legacy coexistence & routing seams:** During gradual migrations (Strangler-Fig) or micro-frontend splits, missing route prefixes send new pages to legacy 404s, broad regex prefixes shadow static assets like sitemaps, or edge and app layers duplicate redirects.
3. **Cross-team trade-offs getting silently reverted:** Search-engine recommendations frequently interact with product/SEO specs and security/infra rules (Referer policies, bot protection, WAF rate limits). Without explicit decision locks, well-meaning "fixes" repeatedly undo agreed trade-offs.
4. **High-impact crawlability, caching & release regressions:** Faceted filter explosions, staging/prod `noindex` or `X-Robots-Tag` leaks, bulk-to-homepage redirects turning into soft-404s, Geo-IP auto-redirects trapping crawlers, wrong status codes during upstream outages (`404`/`200` instead of `503`), and SSR TTFB spikes throttling crawl rate often hurt organic traffic far more than meta tweaks.
5. **Misassigned audits & browser blind spots:** External audits often attribute edge, backend, or CMS-data issues to frontend teams—while inspecting SEO in browser DevTools shows hydrated client DOM instead of raw HTTP status codes, headers, redirect chains, and initial SSR HTML.

This skill encodes **layer ownership governance, pre-change blast-radius checks, large-site SEO regression guardrails, cross-team conflict locks, external audit triage gates, and a safe zero-dependency verification script**.

---

## Core Governance Modules

1. **4-Layer Ownership First (`edge` / `be` / `fe` / `cms`):** Map which layer and repository owns each SEO signal before editing; produce cross-team handoffs instead of patching the wrong layer.
2. **URL, Canonical, Redirect & Migration Integrity:** Verify live index format before changing URL shape, enforce the byte-for-byte `canonical -> 200 -> self-canonical` invariant, avoid bulk-to-homepage soft-404s, and check all linked surfaces (canonical, edge/app redirects, SPA links, client storage, backend URLs, sitemaps, gateway prefixes).
3. **Crawlability, Rendering, Caching & Crawl Budget:** Guard against combinatorial faceted-filter URLs, `robots.txt` vs `noindex` contradictions, accidentally blocking JS/CSS assets needed for rendering, JS-only navigation/pagination without `<a href>`, CDN caching of errors or unvaried responses, and Geo-IP / `hreflang` pitfalls.
4. **Release Safety, Status Discipline & Crawl-Rate Protection:** Guard `X-Robots-Tag` and staging/prod `noindex` boundaries, distinguish missing entities (`404`/`410`) from upstream outages (`503` + `Retry-After`, no SSR retry storms), and monitor SSR TTFB and core rendering signals (e.g., no `loading="lazy"` on LCP hero images).
5. **Cross-Team Conflict Lock & Structured Data / Snippet Safety:** Never silently revert documented product or infra trade-offs; harden inline JSON-LD (`\u003c` escaping, omit null/invalid/future fields), prevent related-item thumbnail hijacking (`max-image-preview:none`), scope `data-nosnippet` carefully, and guard CMS placeholders.
6. **Crawler-Perspective Verification & 4-Gate Audit Triage:** Stratified sampling (data-rich + data-sparse + invalid ID), raw HTTP/SSR verification, verified file/line citations (`unlocated` over guessing), and clear separation of template defects vs data-coverage ratios (`M/N`).

---

## Structure

```text
multi-layer-seo-governance/
├── SKILL.md                               # Core governance protocol (loaded by agents)
├── README.md                              # English documentation (this file)
├── README.zh-TW.md                        # Traditional Chinese documentation
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 5-minute template for 4-layer ownership & decision locks
│   └── audit-triage.md                    # 4-stage workflow for external SEO audits & cross-team tickets
└── scripts/
    └── check-seo-url.mjs                  # Zero-dependency Node.js 18+ HTTP/SSR SEO verifier
```

---

## Installation & Setup (5 Minutes)

### 1. Copy the skill into your agent's skills directory

- **Claude Code (project-level):** `.claude/skills/multi-layer-seo-governance/`
- **Claude Code (user-level):** `~/.claude/skills/multi-layer-seo-governance/`
- **Cursor / Codex / Windsurf / Antigravity:** place in the tool's skills directory (all read `SKILL.md` frontmatter).

### 2. Instantiate your project's ownership map

Copy `references/ownership-map.template.md` into your repo (e.g., `.claude/skills/seo/ownership-map.md` or `docs/seo-ownership.md`) and fill in layer owners, locked cross-team decisions, and staging verification settings.

### 3. Verify changes from the crawler's perspective

```bash
# Against local dev server (default: http://localhost:3000)
node scripts/check-seo-url.mjs '/search?category=electronics&page=1' '/products/12345/'

# Against an explicitly allowlisted staging host
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS=staging.example.com \
BYPASS_HEADER_NAME=x-crawl-test-bypass \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
node scripts/check-seo-url.mjs '/products/12345/'
```

What `check-seo-url.mjs` verifies automatically (zero dependencies, Node.js 18+):
- Redirect hop count (flags `> 1` hop) and warns on non-`301` hops
- Final HTTP status (`200`), response TTFB (`ms`), and `X-Robots-Tag` HTTP header
- `<title>`, `meta robots`, `H1` count, `hreflang` count, and inline `application/ld+json` parse validity
- Byte-for-byte `canonical` match; if non-self, fetches the canonical URL to confirm it returns `200` and self-canonicalizes (catches canonical↔redirect loops)
- `rel="next"` self-loop detection
- Built-in safety: refuses unallowlisted non-local hosts by default, paces non-local requests, and aborts on honeypot/challenge pages

---

## Design Philosophy

- **Governance invariants over basic checklists:** Keeps `SKILL.md` focused and progressively discloses the triage manual and ownership template when needed.
- **Respect cross-team constraints:** Treats product specs, architecture boundaries, and security rules as first-class constraints alongside search guidelines.
- **Evidence before tickets:** Uses raw HTTP responses and verified source lines as the shared source of truth across teams.

## License

[MIT](./LICENSE)
