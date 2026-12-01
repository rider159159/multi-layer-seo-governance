#!/usr/bin/env node
/**
 * Zero-dependency crawler-perspective SEO URL checker (Node.js 18+).
 *
 * Checks per input path/URL:
 *   1. Redirect chain: hop count and 301 vs 302/307 status codes
 *   2. Final HTTP status, response TTFB (ms), and HTTP X-Robots-Tag header
 *   3. Canonical invariant: byte-for-byte self-match; if canonical differs,
 *      fetches canonical target to confirm it returns 200 and self-canonicalizes
 *   4. rel="next" self-loop check
 *   5. <title>, meta robots, H1 count, hreflang count, and inline JSON-LD validity
 *
 * Safety guardrails:
 *   - Only allows localhost / 127.0.0.1 / ::1 by default.
 *   - Non-local targets MUST be explicitly allowlisted via ALLOWED_HOSTS
 *     (comma-separated hostnames) to prevent accidental automated scans of prod.
 *   - Enforces request pacing (REQUEST_GAP_MS) on non-local hosts.
 *
 * Usage:
 *   node scripts/check-seo-url.mjs '/search?category=electronics&page=1' '/products/12345/'
 *
 * Environment variables:
 *   BASE_URL             Base origin (default: http://localhost:3000)
 *   ALLOWED_HOSTS        Comma-separated non-local hostnames allowed for testing
 *   BYPASS_HEADER_NAME   Optional staging bot/captcha bypass header name
 *   BYPASS_HEADER_VALUE  Optional staging bot/captcha bypass header value
 *   REQUEST_GAP_MS       Delay between requests on non-local hosts (default: 1500)
 *   MAX_HOPS             Max redirect hops to follow (default: 5)
 *   TTFB_WARN_MS         Warn when a response exceeds this latency in ms (default: 1500)
 *   HONEYPOT_MARKER      Optional substring indicating a bot/honeypot trap page
 *   USER_AGENT           Custom User-Agent header
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const allowedHosts = new Set(
  (process.env.ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);
const bypassHeaderName = (process.env.BYPASS_HEADER_NAME || '').trim();
const bypassHeaderValue = (process.env.BYPASS_HEADER_VALUE || '').trim();
const requestGapMs = Number(process.env.REQUEST_GAP_MS || 1500);
const maxHops = Number(process.env.MAX_HOPS || 5);
const ttfbWarnMs = Number(process.env.TTFB_WARN_MS || 1500);
const honeypotMarker = (process.env.HONEYPOT_MARKER || '').trim();
const userAgent =
  process.env.USER_AGENT ||
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const inputs = process.argv.slice(2);
if (inputs.length === 0) {
  console.error('Usage: node scripts/check-seo-url.mjs <path-or-url> [...]');
  process.exit(2);
}

function isLocalHost(hostname) {
  return LOCAL_HOSTS.has(hostname.toLowerCase());
}

function assertAllowed(url) {
  const host = url.hostname.toLowerCase();
  if (isLocalHost(host)) return;
  if (!allowedHosts.has(host)) {
    throw new Error(
      `Refusing unallowlisted host "${url.origin}". Set ALLOWED_HOSTS="${host}" to explicitly allow staging checks (do not scan production automatically).`,
    );
  }
  if (bypassHeaderName && !bypassHeaderValue) {
    throw new Error(`BYPASS_HEADER_NAME="${bypassHeaderName}" is set without BYPASS_HEADER_VALUE.`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let requestCount = 0;

async function fetchOnce(url) {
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
  const response = await fetch(url, { redirect: 'manual', headers });
  const ttfbMs = Date.now() - startedAt;
  const body = response.status === 200 ? await response.text() : '';
  if (body.length > 3_000_000 || (honeypotMarker && body.includes(honeypotMarker))) {
    throw new Error('Detected honeypot or oversized challenge page — aborting immediately; do not retry.');
  }
  return {
    status: response.status,
    ttfbMs,
    location: response.headers.get('location'),
    xRobotsTag: response.headers.get('x-robots-tag'),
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
  const match = tag.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`, 'i'));
  const raw = match?.[1] ?? match?.[2];
  return raw === undefined ? undefined : decodeHtml(raw);
}

function parseHeadSignals(html) {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtml(titleMatch[1].replace(/\s+/g, ' ').trim()) : undefined;

  const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag);
  const hrefOfRel = (rel) => {
    const tag = linkTags.find((item) => {
      const relAttr = extractAttr(item, 'rel');
      return relAttr?.toLowerCase().split(/\s+/).includes(rel);
    });
    return tag ? extractAttr(tag, 'href') : undefined;
  };
  const hreflangCount = linkTags.filter((item) => {
    const relAttr = extractAttr(item, 'rel');
    return relAttr?.toLowerCase().split(/\s+/).includes('alternate') && extractAttr(item, 'hreflang');
  }).length;

  const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const robotsTag = metaTags.find((item) => extractAttr(item, 'name')?.toLowerCase() === 'robots');
  const robots = robotsTag ? extractAttr(robotsTag, 'content') : undefined;

  const h1Count = (html.match(/<h1\b/gi) ?? []).length;

  const ldJsonBlocks = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const ldJsonErrors = [];
  ldJsonBlocks.forEach(([, raw], index) => {
    const content = raw.trim();
    if (!content) return;
    try {
      JSON.parse(content);
    } catch (error) {
      ldJsonErrors.push(`block #${index + 1}: ${error.message}`);
    }
  });

  return {
    title,
    canonical: hrefOfRel('canonical'),
    next: hrefOfRel('next'),
    hreflangCount,
    robots,
    h1Count,
    ldJsonCount: ldJsonBlocks.length,
    ldJsonErrors,
  };
}

async function followRedirects(startUrl) {
  const hops = [];
  let currentUrl = startUrl;
  for (let i = 0; i <= maxHops; i += 1) {
    const res = await fetchOnce(currentUrl);
    if (res.status < 300 || res.status >= 400 || !res.location) {
      return { hops, finalUrl: currentUrl, ...res };
    }
    const nextUrl = new URL(res.location, currentUrl);
    hops.push({ status: res.status, to: nextUrl.href, ttfbMs: res.ttfbMs });
    currentUrl = nextUrl;
  }
  return { hops, finalUrl: currentUrl, status: 0, ttfbMs: 0, location: null, xRobotsTag: null, body: '' };
}

/**
 * Rebase canonical / rel=next onto the tested origin while preserving exact
 * pathname + search bytes (`,`, `%2C`, and param order remain verbatim).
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

async function checkUrl(input) {
  const startUrl = new URL(input, baseUrl);
  console.log(`\n=== ${startUrl.href} ===`);

  const page = await followRedirects(startUrl);
  for (const hop of page.hops) {
    console.log(`  -> ${hop.status} ${hop.to} (${hop.ttfbMs}ms)`);
  }

  report(page.hops.length <= 1, `redirect hops: ${page.hops.length}`);
  if (page.hops.some((hop) => hop.status !== 301)) {
    console.log('  [WARN] redirect chain contains non-301 status');
  }
  report(page.status === 200, `final HTTP status: ${page.status} (${page.ttfbMs}ms)`);
  if (page.ttfbMs > ttfbWarnMs) {
    console.log(`  [WARN] slow SSR TTFB: ${page.ttfbMs}ms (> ${ttfbWarnMs}ms threshold)`);
  }
  if (page.xRobotsTag) {
    console.log(`  X-Robots-Tag: ${page.xRobotsTag}`);
    if (/noindex/i.test(page.xRobotsTag)) {
      console.log('  [WARN] HTTP X-Robots-Tag contains noindex');
    }
  }
  if (page.status !== 200) return;

  const head = parseHeadSignals(page.body);
  report(Boolean(head.title), `title: ${head.title ?? '(missing)'}`);
  console.log(
    `  meta robots: ${head.robots ?? '(none)'} | H1: ${head.h1Count} | hreflang: ${head.hreflangCount} | JSON-LD: ${head.ldJsonCount}`,
  );
  if (head.h1Count !== 1) {
    console.log(`  [WARN] expected exactly 1 H1, found ${head.h1Count}`);
  }
  if (head.ldJsonErrors.length > 0) {
    report(false, `invalid JSON-LD (${head.ldJsonErrors.join('; ')})`);
  } else if (head.ldJsonCount > 0) {
    report(true, `all ${head.ldJsonCount} JSON-LD block(s) valid JSON`);
  }

  if (!head.canonical) {
    console.log('  canonical: (none)');
    return;
  }

  console.log(`  canonical: ${head.canonical}`);
  const canonicalOnTested = rebaseToTestedOrigin(head.canonical, page.finalUrl);

  if (canonicalOnTested.href === page.finalUrl.href) {
    report(true, 'canonical matches final URL byte-for-byte');
  } else {
    const target = await fetchOnce(canonicalOnTested);
    const redirectNote = target.location ? ` -> ${target.location}` : '';
    report(target.status === 200, `canonical target returns ${target.status}${redirectNote}`);
    if (target.status === 200) {
      const targetOwnCanonical = parseHeadSignals(target.body).canonical;
      const isSelfCanonical =
        targetOwnCanonical !== undefined &&
        rebaseToTestedOrigin(targetOwnCanonical, canonicalOnTested).href === canonicalOnTested.href;
      report(isSelfCanonical, `canonical target's own canonical: ${targetOwnCanonical ?? '(none)'}`);
    }
  }

  if (head.next) {
    const nextOnTested = rebaseToTestedOrigin(head.next, page.finalUrl).href;
    const loopsToSelf = nextOnTested === page.finalUrl.href || nextOnTested === canonicalOnTested.href;
    report(!loopsToSelf, `rel="next": ${head.next}`);
  }
}

try {
  for (const input of inputs) {
    await checkUrl(input);
  }
} catch (error) {
  console.error(`\nAborted: ${error.message}`);
  process.exit(2);
}

console.log(`\nCompleted (${requestCount} HTTP request${requestCount === 1 ? '' : 's'})`);
process.exit(hasProblem ? 1 : 0);
