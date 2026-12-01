#!/usr/bin/env node
/**
 * Zero-dependency crawler-perspective SEO URL checker (Node.js 18+).
 *
 * Checks per input path/URL (append `@<status>` e.g. `/gone@404` or `/err@503`
 * to validate non-200 pages instead of flagging them as failures):
 *   1. Redirect chain: hop count, permanent (301/308) vs temporary (302/303/307),
 *      loop detection, and verifying redirect lands directly on canonical
 *   2. Final HTTP status, TTFB (ms), and timeout handling
 *   3. Cross-layer canonical checks: duplicate HTML canonicals, HTTP `Link`
 *      header canonical conflicts, `CANONICAL_ORIGIN` leak checks, normalized
 *      verbatim self-match (preserving `,` vs `%2C` & query order), and
 *      fetching non-self canonicals to catch canonical<->redirect loops
 *   4. Indexability signals across layers: `<meta name="robots">`,
 *      `<meta name="googlebot">`, and HTTP `X-Robots-Tag` (both `noindex` & `none`)
 *   5. 4xx / 503 assertions: 4xx homepage `og:url` & `Organization`/`WebSite`
 *      JSON-LD leakage checks; 503 `Retry-After` header presence
 *   6. `<title>`, duplicate meta description, H1 count (excluding comments &
 *      `<template>`), JSON-LD syntax + `"null"`/`"undefined"`/`"Invalid Date"`
 *      / future `dateModified` checks, and secondary `rel="next"` loop check
 *
 * Safety guardrails:
 *   - Only allows localhost / 127.0.0.1 / ::1 by default.
 *   - Non-local hosts MUST be in `ALLOWED_HOSTS` (suffix `!bypass` or list in
 *     `REQUIRE_BYPASS_HOSTS` to refuse running without bypass headers).
 *   - `DENY_HOSTS` always refuses listed hosts (even if in `ALLOWED_HOSTS`),
 *     unless `ALLOW_PRODUCTION_SINGLE_URL=1` is set with exactly 1 input URL.
 *   - Non-local 403/429 (unless expected), WAF challenge headers, or
 *     `HONEYPOT_MARKER` abort the batch immediately (exit 2).
 *
 * Usage:
 *   node scripts/check-seo-url.mjs '/products/123/' '/products/missing@404'
 *
 * Environment variables:
 *   BASE_URL                     Base origin (default: http://localhost:3000)
 *   ALLOWED_HOSTS                Comma-separated non-local hosts (append `!bypass` to require bypass header)
 *   REQUIRE_BYPASS_HOSTS         Comma-separated hosts that refuse to run without bypass headers
 *   DENY_HOSTS                   Comma-separated hosts always refused (e.g. production domain)
 *   ALLOW_PRODUCTION_SINGLE_URL  Set to `1` to allow exactly 1 URL against a DENY_HOSTS target
 *   CANONICAL_ORIGIN             Expected canonical origin (e.g. https://www.example.com)
 *   ALLOW_CROSS_ORIGIN_HREFLANG  Set to `1` to skip CANONICAL_ORIGIN check on hreflang URLs
 *   EXPECT_INDEXABLE             Set to `1` to treat noindex/none on 200 pages as NG instead of WARN
 *   BYPASS_HEADER_NAME           Bot/captcha bypass header name for staging
 *   BYPASS_HEADER_VALUE          Bot/captcha bypass header value for staging
 *   REQUEST_GAP_MS               Delay between non-local requests in ms (default: 1500)
 *   REQUEST_TIMEOUT_MS           Per-request timeout in ms (default: 15000)
 *   MAX_HOPS                     Max redirect hops to follow (default: 5)
 *   TTFB_WARN_MS                 Latency warning threshold in ms (default: 1500)
 *   MAX_BODY_WARN_BYTES          Large body warning threshold in bytes (default: 3000000)
 *   HONEYPOT_MARKER              Optional body substring triggering immediate abort
 *   CHALLENGE_HEADER_PATTERN     Optional regex matching response header names/values to abort on
 *   USER_AGENT                   Custom User-Agent header (never spoof Googlebot against prod)
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const PERMANENT_REDIRECTS = new Set([301, 308]);
const TEMPORARY_REDIRECTS = new Set([302, 303, 307]);
const DEFAULT_CHALLENGE_HEADERS = ['cf-mitigated', 'x-amzn-waf-action'];

const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const allowedHosts = new Set();
const requireBypassHosts = new Set(
  (process.env.REQUIRE_BYPASS_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
);
for (const entry of (process.env.ALLOWED_HOSTS || '').split(',')) {
  const trimmed = entry.trim().toLowerCase();
  if (!trimmed) continue;
  if (trimmed.endsWith('!bypass')) {
    const host = trimmed.slice(0, -'!bypass'.length);
    if (host) {
      allowedHosts.add(host);
      requireBypassHosts.add(host);
    }
  } else {
    allowedHosts.add(trimmed);
  }
}

const denyHosts = new Set(
  (process.env.DENY_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
);
const allowProdSingleUrl = process.env.ALLOW_PRODUCTION_SINGLE_URL === '1';
const expectedCanonicalOrigin = process.env.CANONICAL_ORIGIN
  ? new URL(process.env.CANONICAL_ORIGIN).origin
  : undefined;
const allowCrossOriginHreflang = process.env.ALLOW_CROSS_ORIGIN_HREFLANG === '1';
const expectIndexable = process.env.EXPECT_INDEXABLE === '1';
const bypassHeaderName = (process.env.BYPASS_HEADER_NAME || '').trim();
const bypassHeaderValue = (process.env.BYPASS_HEADER_VALUE || '').trim();
const requestGapMs = Number(process.env.REQUEST_GAP_MS ?? 1500);
const requestTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS ?? 15000);
const maxHops = Number(process.env.MAX_HOPS ?? 5);
const ttfbWarnMs = Number(process.env.TTFB_WARN_MS ?? 1500);
const maxBodyWarnBytes = Number(process.env.MAX_BODY_WARN_BYTES ?? 3_000_000);
const honeypotMarker = (process.env.HONEYPOT_MARKER || '').trim();
const challengeHeaderRegex = process.env.CHALLENGE_HEADER_PATTERN
  ? new RegExp(process.env.CHALLENGE_HEADER_PATTERN, 'i')
  : undefined;
const userAgent =
  process.env.USER_AGENT ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const rawInputs = process.argv.slice(2);
if (rawInputs.length === 0) {
  console.error('Usage: node scripts/check-seo-url.mjs <path-or-url[@status]> [...]');
  process.exit(2);
}

function parseInputSpec(raw) {
  const match = raw.match(/^(.*)@(\d{3})$/);
  if (match && match[1]) {
    return { target: match[1], expectedStatus: Number(match[2]) };
  }
  return { target: raw, expectedStatus: 200 };
}

const inputSpecs = rawInputs.map(parseInputSpec);

function isLocalHost(hostname) {
  return LOCAL_HOSTS.has(hostname.toLowerCase());
}

function assertAllowed(url) {
  const host = url.hostname.toLowerCase();
  if (isLocalHost(host)) return;

  if (denyHosts.has(host)) {
    if (!allowProdSingleUrl || inputSpecs.length !== 1) {
      throw new Error(
        `Refusing denied/production host "${url.origin}". Automated scans of denied hosts are blocked (for a single manual check, pass 1 URL with ALLOW_PRODUCTION_SINGLE_URL=1).`,
      );
    }
  } else if (!allowedHosts.has(host)) {
    throw new Error(
      `Refusing unallowlisted host "${url.origin}". Set ALLOWED_HOSTS="${host}" (or "${host}!bypass") to explicitly allow staging checks.`,
    );
  }

  if (requireBypassHosts.has(host) && (!bypassHeaderName || !bypassHeaderValue)) {
    throw new Error(
      `Host "${host}" requires a bypass header. Set both BYPASS_HEADER_NAME and BYPASS_HEADER_VALUE before running.`,
    );
  }
  if (bypassHeaderName && !bypassHeaderValue) {
    throw new Error(`BYPASS_HEADER_NAME="${bypassHeaderName}" is set without BYPASS_HEADER_VALUE.`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let requestCount = 0;

function detectChallengeHeader(headers) {
  for (const name of DEFAULT_CHALLENGE_HEADERS) {
    const val = headers.get(name);
    if (val) return `${name}: ${val}`;
  }
  if (challengeHeaderRegex) {
    for (const [k, v] of headers.entries()) {
      if (challengeHeaderRegex.test(`${k}: ${v}`)) return `${k}: ${v}`;
    }
  }
  return undefined;
}

async function fetchOnce(url, expectedStatus = 200) {
  assertAllowed(url);
  if (requestCount > 0 && !isLocalHost(url.hostname) && requestGapMs > 0) {
    await sleep(requestGapMs);
  }
  requestCount += 1;

  const headers = { 'user-agent': userAgent };
  if (!isLocalHost(url.hostname) && bypassHeaderName && bypassHeaderValue) {
    headers[bypassHeaderName] = bypassHeaderValue;
  }

  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(url, {
      redirect: 'manual',
      headers,
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return { timedOut: true, ttfbMs: Date.now() - startedAt };
    }
    throw error;
  }
  const ttfbMs = Date.now() - startedAt;

  // Always consume body to release keep-alive connections and enable 4xx/5xx inspection
  let body = '';
  try {
    body = await response.text();
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return { timedOut: true, ttfbMs: Date.now() - startedAt };
    }
    throw error;
  }

  if (honeypotMarker && body.includes(honeypotMarker)) {
    throw new Error('Detected honeypot marker in response — aborting batch immediately; do not retry.');
  }

  if (!isLocalHost(url.hostname)) {
    const challengeHit = detectChallengeHeader(response.headers);
    if (challengeHit) {
      throw new Error(`Detected WAF/bot challenge header (${challengeHit}) — aborting batch immediately.`);
    }
    if ((response.status === 403 || response.status === 429) && response.status !== expectedStatus) {
      throw new Error(
        `Received HTTP ${response.status} from non-local host "${url.origin}" — aborting batch to avoid escalating WAF/IP blocks.`,
      );
    }
  }

  return {
    timedOut: false,
    status: response.status,
    ttfbMs,
    bodyBytes: Buffer.byteLength(body, 'utf8'),
    location: response.headers.get('location'),
    xRobotsTag: response.headers.get('x-robots-tag'),
    retryAfter: response.headers.get('retry-after'),
    linkHeader: response.headers.get('link') || '',
    body,
  };
}

const decodeHtml = (value) =>
  value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');

function extractAttr(tag, name) {
  const regex = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\\\`]+))`, 'i');
  const match = tag.match(regex);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
  return raw === undefined ? undefined : decodeHtml(raw);
}

function parseLinkHeaderCanonicals(linkHeader) {
  if (!linkHeader) return [];
  const results = [];
  const pattern = /<([^>]+)>([^,]*)/g;
  for (const match of linkHeader.matchAll(pattern)) {
    const href = match[1].trim();
    const params = match[2] || '';
    if (/;\s*rel\s*=\s*(?:"[^"]*\bcanonical\b[^"]*"|'[^']*\bcanonical\b[^']*'|canonical\b)/i.test(params)) {
      results.push(href);
    }
  }
  return results;
}

function inspectJsonLdNode(node, findings, path = '$') {
  if (Array.isArray(node)) {
    node.forEach((item, idx) => inspectJsonLdNode(item, findings, `${path}[${idx}]`));
    return;
  }
  if (!node || typeof node !== 'object') return;

  if (typeof node['@type'] === 'string') {
    findings.types.add(node['@type']);
  } else if (Array.isArray(node['@type'])) {
    for (const t of node['@type']) {
      if (typeof t === 'string') findings.types.add(t);
    }
  }

  for (const [key, value] of Object.entries(node)) {
    const fieldPath = `${path}.${key}`;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^(?:null|undefined|invalid date)$/i.test(trimmed)) {
        findings.suspiciousValues.push(`${fieldPath}="${trimmed}"`);
      }
      if (key === 'dateModified' && trimmed) {
        const parsedMs = Date.parse(trimmed);
        // Allow +24h buffer for timezone differences
        if (!Number.isNaN(parsedMs) && parsedMs > Date.now() + 86_400_000) {
          findings.futureDates.push(`${fieldPath}="${trimmed}"`);
        }
      }
      if (key === 'url' && /^https?:\/\//i.test(trimmed)) {
        findings.urls.push({ fieldPath, url: trimmed });
      }
    } else if (value && typeof value === 'object') {
      inspectJsonLdNode(value, findings, fieldPath);
    }
  }
}

function parseHeadSignals(html) {
  const htmlWithoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  const htmlForH1 = htmlWithoutComments.replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, '');

  const titleMatches = [...htmlWithoutComments.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  const titles = titleMatches.map((m) => decodeHtml(m[1].replace(/\s+/g, ' ').trim()));

  const linkTags = [...htmlWithoutComments.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag);
  const hrefsOfRel = (rel) =>
    linkTags
      .filter((item) => extractAttr(item, 'rel')?.toLowerCase().split(/\s+/).includes(rel))
      .map((item) => extractAttr(item, 'href'))
      .filter((href) => href !== undefined);

  const canonicals = hrefsOfRel('canonical');
  const nextLinks = hrefsOfRel('next');
  const hreflangs = linkTags
    .filter(
      (item) =>
        extractAttr(item, 'rel')?.toLowerCase().split(/\s+/).includes('alternate') && extractAttr(item, 'hreflang'),
    )
    .map((item) => ({ hreflang: extractAttr(item, 'hreflang'), href: extractAttr(item, 'href') }));

  const metaTags = [...htmlWithoutComments.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const descriptions = metaTags
    .filter((item) => extractAttr(item, 'name')?.toLowerCase() === 'description')
    .map((item) => extractAttr(item, 'content'));

  const robotsMetas = [];
  for (const tag of metaTags) {
    const name = extractAttr(tag, 'name')?.toLowerCase();
    if (name === 'robots' || name === 'googlebot') {
      const content = extractAttr(tag, 'content');
      if (content !== undefined) robotsMetas.push({ name, content });
    }
  }

  const ogUrls = metaTags
    .filter((item) => extractAttr(item, 'property')?.toLowerCase() === 'og:url')
    .map((item) => extractAttr(item, 'content'))
    .filter(Boolean);

  const h1Count = (htmlForH1.match(/<h1\b/gi) ?? []).length;

  const ldJsonBlocks = [
    ...htmlWithoutComments.matchAll(/<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/gi),
  ];
  const ldJsonErrors = [];
  const ldJsonFindings = { types: new Set(), suspiciousValues: [], futureDates: [], urls: [] };
  ldJsonBlocks.forEach(([, raw], index) => {
    const content = raw.trim();
    if (!content) return;
    try {
      const parsed = JSON.parse(content);
      inspectJsonLdNode(parsed, ldJsonFindings, `block#${index + 1}`);
    } catch (error) {
      ldJsonErrors.push(`block #${index + 1}: ${error.message}`);
    }
  });

  return {
    titles,
    descriptions,
    canonicals,
    next: nextLinks[0],
    hreflangs,
    robotsMetas,
    ogUrls,
    h1Count,
    ldJsonCount: ldJsonBlocks.length,
    ldJsonErrors,
    ldJsonFindings,
  };
}

async function followRedirects(startUrl, expectedStatus) {
  const hops = [];
  let currentUrl = startUrl;
  for (let i = 0; i <= maxHops; i += 1) {
    const res = await fetchOnce(currentUrl, expectedStatus);
    if (res.timedOut) {
      return { hops, finalUrl: currentUrl, timedOut: true, ttfbMs: res.ttfbMs };
    }
    if (res.status < 300 || res.status >= 400 || !res.location) {
      return { hops, finalUrl: currentUrl, exceededMaxHops: false, ...res };
    }
    if (i === maxHops) {
      return { hops, finalUrl: currentUrl, exceededMaxHops: true, ...res };
    }
    const nextUrl = new URL(res.location, currentUrl);
    hops.push({ status: res.status, to: nextUrl.href, ttfbMs: res.ttfbMs });
    currentUrl = nextUrl;
  }
  return { hops, finalUrl: currentUrl, exceededMaxHops: true, timedOut: false, status: 0, body: '' };
}

/**
 * Rebase a URL onto the tested origin while preserving pathname + search after
 * WHATWG URL normalization (preserving `,` vs `%2C` and query parameter order).
 */
function rebaseToTestedOrigin(href, testedBase) {
  const parsed = new URL(href, testedBase);
  return new URL(`${parsed.pathname}${parsed.search}`, testedBase);
}

let hasProblem = false;
const report = (ok, message) => {
  if (!ok) hasProblem = true;
  console.log(`  [${ok ? 'OK' : 'NG'}] ${message}`);
};
const warn = (message) => {
  console.log(`  [WARN] ${message}`);
};

function hasBlockingRobotDirective(value) {
  return /\b(?:noindex|none)\b/i.test(value || '');
}

function checkOriginMatch(label, href, base) {
  if (!expectedCanonicalOrigin || !href) return;
  try {
    const parsed = new URL(href, base);
    if (parsed.origin !== expectedCanonicalOrigin) {
      report(false, `${label} origin mismatch: got "${parsed.origin}", expected "${expectedCanonicalOrigin}" (${href})`);
    }
  } catch {
    report(false, `${label} is not a valid URL: "${href}"`);
  }
}

async function checkUrl({ target, expectedStatus }) {
  const startUrl = new URL(target, baseUrl);
  const labelSuffix = expectedStatus !== 200 ? ` (expect HTTP ${expectedStatus})` : '';
  console.log(`\n=== ${startUrl.href}${labelSuffix} ===`);

  const page = await followRedirects(startUrl, expectedStatus);
  for (const hop of page.hops) {
    console.log(`  -> ${hop.status} ${hop.to} (${hop.ttfbMs}ms)`);
  }

  if (page.timedOut) {
    report(false, `request timed out after ${requestTimeoutMs}ms`);
    return;
  }
  if (page.exceededMaxHops) {
    report(false, `exceeded max redirects (${maxHops}) — possible redirect loop`);
    return;
  }

  report(page.hops.length <= 1, `redirect hops: ${page.hops.length}`);
  const tempHops = page.hops.filter((hop) => TEMPORARY_REDIRECTS.has(hop.status));
  if (tempHops.length > 0) {
    warn(`redirect chain contains temporary status (${tempHops.map((h) => h.status).join(', ')}); prefer 301/308 for canonicalization`);
  } else if (page.hops.some((hop) => !PERMANENT_REDIRECTS.has(hop.status))) {
    warn(`redirect chain contains non-301/308 status`);
  }

  report(page.status === expectedStatus, `final HTTP status: ${page.status} (expected ${expectedStatus}, ${page.ttfbMs}ms)`);
  if (page.ttfbMs > ttfbWarnMs) {
    warn(`slow SSR TTFB: ${page.ttfbMs}ms (> ${ttfbWarnMs}ms threshold)`);
  }
  if (page.bodyBytes > maxBodyWarnBytes) {
    warn(`large HTML body: ${(page.bodyBytes / 1_000_000).toFixed(2)} MB (> ${(maxBodyWarnBytes / 1_000_000).toFixed(2)} MB threshold)`);
  }

  const head = parseHeadSignals(page.body || '');

  // Aggregate all indexability signals across HTML meta (robots + googlebot) and HTTP X-Robots-Tag
  const robotSources = [
    ...head.robotsMetas.map((m) => `<meta name="${m.name}">=${m.content}`),
    ...(page.xRobotsTag ? [`X-Robots-Tag=${page.xRobotsTag}`] : []),
  ];
  const blockingSignals = robotSources.filter((s) => hasBlockingRobotDirective(s.split('=').slice(1).join('=')));

  // Non-200 dedicated validation paths (4xx / 503)
  if (expectedStatus === 503) {
    report(Boolean(page.retryAfter), `503 Retry-After header: ${page.retryAfter ?? '(missing)'}`);
    return;
  }
  if (expectedStatus >= 400 && expectedStatus < 500) {
    if (page.status !== expectedStatus) return;
    if (blockingSignals.length === 0) {
      warn('4xx page has no noindex/none directive in meta robots or X-Robots-Tag');
    } else {
      report(true, `4xx indexability guard present (${blockingSignals.join('; ')})`);
    }
    for (const ogUrl of head.ogUrls) {
      try {
        const parsed = new URL(ogUrl, page.finalUrl);
        if (parsed.pathname === '/' && !parsed.search) {
          report(false, `4xx page leaks homepage og:url (${ogUrl})`);
        }
      } catch {
        // ignore invalid og:url
      }
    }
    const leakedTypes = [...head.ldJsonFindings.types].filter((t) => t === 'Organization' || t === 'WebSite');
    if (leakedTypes.length > 0) {
      report(false, `4xx page leaks homepage JSON-LD (@type: ${leakedTypes.join(', ')})`);
    }
    return;
  }

  if (page.status !== 200) return;

  // 200 OK checks
  if (head.titles.length === 0 || !head.titles[0]) {
    report(false, 'title: (missing)');
  } else if (head.titles.length > 1) {
    report(false, `duplicate <title> tags found (${head.titles.length})`);
  } else {
    report(true, `title: ${head.titles[0]}`);
  }

  if (head.descriptions.length > 1) {
    report(false, `duplicate <meta name="description"> tags found (${head.descriptions.length})`);
  }

  console.log(
    `  robots: ${robotSources.length > 0 ? robotSources.join(' | ') : '(none)'} | H1: ${head.h1Count} | hreflang: ${head.hreflangs.length} | JSON-LD: ${head.ldJsonCount}`,
  );

  if (blockingSignals.length > 0) {
    const msg = `index-blocking directive on 200 page (${blockingSignals.join('; ')})`;
    if (expectIndexable) {
      report(false, msg);
    } else {
      warn(msg);
    }
  }

  if (head.h1Count !== 1) {
    warn(`expected exactly 1 H1 (excluding comments/templates), found ${head.h1Count}`);
  }

  if (head.ldJsonErrors.length > 0) {
    report(false, `invalid JSON-LD (${head.ldJsonErrors.join('; ')})`);
  } else if (head.ldJsonCount > 0) {
    report(true, `all ${head.ldJsonCount} JSON-LD block(s) valid JSON`);
  }
  for (const badVal of head.ldJsonFindings.suspiciousValues) {
    warn(`JSON-LD suspicious placeholder value: ${badVal}`);
  }
  for (const futureDate of head.ldJsonFindings.futureDates) {
    warn(`JSON-LD future dateModified: ${futureDate}`);
  }

  // Canonical checks (HTML + HTTP Link header)
  const linkHeaderCanonicals = parseLinkHeaderCanonicals(page.linkHeader);
  if (head.canonicals.length > 1) {
    report(false, `duplicate HTML <link rel="canonical"> tags (${head.canonicals.length}): ${head.canonicals.join(', ')}`);
  }
  if (linkHeaderCanonicals.length > 1) {
    report(false, `duplicate HTTP Link canonical headers (${linkHeaderCanonicals.length})`);
  }

  const htmlCanonical = head.canonicals[0];
  const headerCanonical = linkHeaderCanonicals[0];
  if (htmlCanonical && headerCanonical) {
    const htmlNorm = new URL(htmlCanonical, page.finalUrl).href;
    const headerNorm = new URL(headerCanonical, page.finalUrl).href;
    if (htmlNorm !== headerNorm) {
      report(false, `conflicting canonicals: HTML "${htmlCanonical}" vs HTTP Link header "${headerCanonical}"`);
    } else {
      warn('canonical declared in both HTML and HTTP Link header (prefer a single source)');
    }
  }

  // Origin leakage checks when CANONICAL_ORIGIN is configured
  if (expectedCanonicalOrigin) {
    for (const ogUrl of head.ogUrls) checkOriginMatch('og:url', ogUrl, page.finalUrl);
    for (const item of head.ldJsonFindings.urls) checkOriginMatch(`JSON-LD ${item.fieldPath}`, item.url, page.finalUrl);
    if (!allowCrossOriginHreflang) {
      for (const hl of head.hreflangs) checkOriginMatch(`hreflang(${hl.hreflang})`, hl.href, page.finalUrl);
    }
  }

  const effectiveCanonical = htmlCanonical || headerCanonical;
  if (!effectiveCanonical) {
    console.log('  canonical: (none)');
    return;
  }

  console.log(`  canonical: ${effectiveCanonical}`);
  checkOriginMatch('canonical', effectiveCanonical, page.finalUrl);

  const canonicalOnTested = rebaseToTestedOrigin(effectiveCanonical, page.finalUrl);
  const matchesFinal = canonicalOnTested.href === page.finalUrl.href;

  if (matchesFinal) {
    report(true, 'canonical matches final URL verbatim (normalized)');
  } else {
    if (page.hops.length > 0) {
      report(
        false,
        `redirect landed on non-canonical URL "${page.finalUrl.pathname}${page.finalUrl.search}" (canonical is "${canonicalOnTested.pathname}${canonicalOnTested.search}")`,
      );
    }
    const target = await fetchOnce(canonicalOnTested, 200);
    if (target.timedOut) {
      report(false, `canonical target timed out after ${requestTimeoutMs}ms`);
    } else {
      const redirectNote = target.location ? ` -> ${target.location}` : '';
      report(target.status === 200, `canonical target returns ${target.status}${redirectNote}`);
      if (target.status === 200) {
        const targetHead = parseHeadSignals(target.body);
        const targetOwn = targetHead.canonicals[0] || parseLinkHeaderCanonicals(target.linkHeader)[0];
        const isSelfCanonical =
          targetOwn !== undefined &&
          rebaseToTestedOrigin(targetOwn, canonicalOnTested).href === canonicalOnTested.href;
        report(isSelfCanonical, `canonical target's own canonical: ${targetOwn ?? '(none)'}`);
      }
    }
  }

  if (head.next) {
    const nextOnTested = rebaseToTestedOrigin(head.next, page.finalUrl).href;
    const loopsToSelf = nextOnTested === page.finalUrl.href || nextOnTested === canonicalOnTested.href;
    report(!loopsToSelf, `rel="next" (secondary signal): ${head.next}`);
  }
}

try {
  for (const spec of inputSpecs) {
    await checkUrl(spec);
  }
} catch (error) {
  console.error(`\nAborted: ${error.message}`);
  process.exit(2);
}

console.log(`\nCompleted (${requestCount} HTTP request${requestCount === 1 ? '' : 's'})`);
process.exit(hasProblem ? 1 : 0);
