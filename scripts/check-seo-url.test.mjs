#!/usr/bin/env node
/**
 * Zero-dependency regression test suite for scripts/check-seo-url.mjs (Node.js 18+).
 * Covers both localhost behavior and simulated remote behavior via TREAT_LOOPBACK_AS_REMOTE=1
 * (works identically on Linux and macOS without binding 127.0.0.2).
 *
 * Run:
 *   node --test scripts/check-seo-url.test.mjs
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(new URL('./check-seo-url.mjs', import.meta.url));
const page = (head, body = '<h1>Title</h1>') =>
  `<!doctype html><html><head><title>Page Title</title>${head}</head><body>${body}</body></html>`;

let server;
let baseUrl;
let lastSeenHeaders = {};
let requestedPaths = [];

function runChecker(args, extraEnv = {}) {
  requestedPaths = [];
  lastSeenHeaders = {};
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      env: {
        ...process.env,
        BASE_URL: baseUrl,
        REQUEST_GAP_MS: '0',
        ...extraEnv,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stdout, stderr, output: `${stdout}\n${stderr}` }));
  });
}

before(async () => {
  server = http.createServer((req, res) => {
    const port = server.address().port;
    const origin = `http://127.0.0.1:${port}`;
    const url = req.url;
    requestedPaths.push(url);
    lastSeenHeaders = { ...req.headers };

    if (url === '/hang') {
      // Intentionally never responds to test timeout handling
      return;
    }

    const routes = {
      '/ok/': [
        200,
        {},
        page(
          `<link rel="canonical" href="https://www.example.com/ok/"><meta property="og:url" content="https://www.example.com/ok/"><script type="application/ld+json">{"@type":"WebPage","url":"https://www.example.com/ok/"}</script>`,
          '<!-- <h1>commented</h1> --><template><h1>templated</h1></template><h1>Real</h1>',
        ),
      ],
      '/ok?ref=user@200': [
        200,
        {},
        page(`<link rel="canonical" href="https://www.example.com/ok?ref=user@200">`),
      ],
      '/ok': [301, { location: '/ok/' }, ''],
      '/perm308': [308, { location: '/ok/' }, ''],
      '/temp302': [302, { location: '/ok/' }, ''],
      '/log-headers': [200, {}, page('<link rel="canonical" href="https://www.example.com/log-headers">')],
      '/forbidden': [403, {}, 'blocked'],
      '/ratelimited': [429, {}, 'slow down'],
      '/ratelimited-with-retry': [429, { 'retry-after': '60' }, 'slow down'],
      '/auth-with-hdr': [401, { 'www-authenticate': 'Bearer realm="account"' }, 'login required'],
      '/auth-no-hdr': [401, {}, 'login required'],
      '/two-hop-non-hsts': [301, { location: '/ok' }, ''],
      '/waf-challenge': [200, { 'cf-mitigated': 'challenge' }, page('')],
      '/img-preview': [
        200,
        {},
        page(
          '<meta name="robots" content="max-image-preview:none"><link rel="canonical" href="https://www.example.com/img-preview">',
        ),
      ],
      '/img-preview-header': [
        200,
        { 'x-robots-tag': 'max-image-preview:none' },
        page('<link rel="canonical" href="https://www.example.com/img-preview-header">'),
      ],
      '/x-robots-googlebot-noindex': [
        200,
        { 'x-robots-tag': 'max-image-preview:none, googlebot: noindex' },
        page('<link rel="canonical" href="https://www.example.com/x-robots-googlebot-noindex">'),
      ],
      '/x-robots-googlebot-img': [
        200,
        { 'x-robots-tag': 'googlebot: max-image-preview:none' },
        page('<link rel="canonical" href="https://www.example.com/x-robots-googlebot-img">'),
      ],
      '/gone-img-only': [404, {}, page('<meta name="robots" content="max-image-preview:none">')],
      '/svg-title': [
        200,
        {},
        page(
          '<link rel="canonical" href="https://www.example.com/svg-title">',
          '<h1>Real</h1><svg role="img"><title>Close</title><path d=""/></svg>',
        ),
      ],
      '/body-canonical': [
        200,
        {},
        page('', '<h1>Body Canonical</h1><link rel="canonical" href="https://www.example.com/body-canonical">'),
      ],
      '/omitted-head': [
        200,
        {},
        '<!doctype html><title>Omitted Head</title><link rel="canonical" href="https://www.example.com/omitted-head"><body><h1>Hi</h1><svg><title>Icon</title></svg></body>',
      ],
      '/ld-cdn-logo': [
        200,
        {},
        page(
          '<link rel="canonical" href="https://www.example.com/ld-cdn-logo"><script type="application/ld+json">{"@type":"Product","url":"https://www.example.com/ld-cdn-logo","brand":{"@type":"Organization","url":"https://www.partner-brand.com/","logo":{"@type":"ImageObject","url":"https://img.example-cdn.com/logo.png"}}}</script>',
        ),
      ],
      '/ld-env-leak': [
        200,
        {},
        page(
          `<link rel="canonical" href="https://www.example.com/ld-env-leak"><script type="application/ld+json">{"@type":"Product","url":"https://staging.example.com/ld-env-leak","sameAs":"https://www.partner-brand.com/","offers":{"url":"${origin}/offer"}}</script>`,
        ),
      ],
      '/two-canonicals': [
        200,
        {},
        page(
          `<link rel="canonical" href="${origin}/two-canonicals"><link rel="canonical" href="${origin}/other">`,
        ),
      ],
      '/link-header': [
        200,
        { link: '<https://www.example.com/elsewhere>; rel="canonical"' },
        page(`<link rel="canonical" href="${origin}/link-header">`),
      ],
      '/robots-none': [
        200,
        {},
        page(`<meta name="robots" content="none"><link rel="canonical" href="${origin}/robots-none">`),
      ],
      '/googlebot-noindex': [
        200,
        {},
        page(`<meta name="googlebot" content="noindex"><link rel="canonical" href="${origin}/googlebot-noindex">`),
      ],
      '/x-robots-none': [
        200,
        { 'x-robots-tag': 'none' },
        page(`<link rel="canonical" href="${origin}/x-robots-none">`),
      ],
      '/staging-origin': [
        200,
        {},
        page('<link rel="canonical" href="https://staging.example.com/staging-origin">'),
      ],
      '/unquoted': [200, {}, page(`<link rel=canonical href=${origin}/ok/>`)],
      '/data-rel': [
        200,
        {},
        page(`<link data-rel="canonical" href="${origin}/wrong"><link rel="canonical" href="${origin}/data-rel">`),
      ],
      '/gone-leak': [
        404,
        {},
        page(
          '<meta property="og:url" content="https://www.example.com/"><script type="application/ld+json">{"@type":"Organization"}</script>',
        ),
      ],
      '/gone-clean': [404, {}, page('<meta name="robots" content="noindex, follow">')],
      '/gone-sitewide-ld': [
        404,
        {},
        page('<script type="application/ld+json">{"@type":"WebSite","name":"Example"}</script>'),
      ],
      '/outage-no-retry': [503, {}, page('')],
      '/outage-with-retry': [503, { 'retry-after': '120' }, page('')],
      '/null-ld': [
        200,
        {},
        page(
          `<link rel="canonical" href="${origin}/null-ld"><script type="application/ld+json">{"@type":"Organization","logo":"null","note":"undefined","dateModified":"Invalid Date"}</script>`,
        ),
      ],
      '/future-date-ld': [
        200,
        {},
        page(
          `<link rel="canonical" href="${origin}/future-date-ld"><script type="application/ld+json">{"@type":"WebPage","dateModified":"2099-01-01"}</script>`,
        ),
      ],
      '/bad-json': [
        200,
        {},
        page(`<link rel="canonical" href="${origin}/bad-json"><script type="application/ld+json">{bad}</script>`),
      ],
      '/redirect-to-noncanonical': [301, { location: '/landing' }, ''],
      '/landing': [200, {}, page(`<link rel="canonical" href="${origin}/the-real-one">`)],
      '/the-real-one': [200, {}, page(`<link rel="canonical" href="${origin}/the-real-one">`)],
      '/canonical-loop?sort=asc': [200, {}, page(`<link rel="canonical" href="${origin}/canonical-loop">`)],
      '/canonical-loop': [302, { location: '/canonical-loop?sort=asc' }, ''],
      '/hop-a': [301, { location: '/hop-b' }, ''],
      '/hop-b': [301, { location: '/hop-a' }, ''],
      '/big': [
        200,
        {},
        page(`<link rel="canonical" href="${origin}/big">`, `<h1>Big</h1>${'a'.repeat(3_100_000)}`),
      ],
      '/honeypot': [200, {}, page('', '<h1>Trap</h1><div>__TRAP_MARKER__</div>')],
      '/dup-meta': [
        200,
        {},
        '<!doctype html><html><head><title>A</title><title>B</title><meta name="description" content="1"><meta name="description" content="2"><link rel="canonical" href="https://www.example.com/dup-meta"></head><body><h1>One</h1></body></html>',
      ],
    };

    const hit = routes[url];
    if (!hit) {
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end('not found');
      return;
    }
    res.writeHead(hit[0], { 'content-type': 'text/html', ...hit[1] });
    res.end(hit[2]);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe('check-seo-url.mjs safety guardrails (offline + simulated remote)', () => {
  it('refuses unallowlisted non-local host', async () => {
    const r = await runChecker(['https://staging.example.com/']);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Refusing unallowlisted host/);
  });

  it('refuses host marked !bypass when bypass header is missing', async () => {
    const r = await runChecker(['https://staging.example.com/'], {
      ALLOWED_HOSTS: 'staging.example.com!bypass',
    });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /requires a bypass header/);
  });

  it('refuses DENY_HOSTS even when listed in ALLOWED_HOSTS', async () => {
    const r = await runChecker(['https://www.example.com/'], {
      ALLOWED_HOSTS: 'www.example.com',
      DENY_HOSTS: 'www.example.com',
    });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Refusing denied\/production host/);
  });

  it('refuses DENY_HOSTS batch even with ALLOW_PRODUCTION_SINGLE_URL=1', async () => {
    const r = await runChecker(['https://www.example.com/a', 'https://www.example.com/b'], {
      DENY_HOSTS: 'www.example.com',
      ALLOW_PRODUCTION_SINGLE_URL: '1',
    });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Refusing denied\/production host/);
  });

  it('allows a DENY_HOSTS batch up to ALLOW_PRODUCTION_SAMPLE, refuses a larger one, and rejects out-of-range values', async () => {
    const env = { TREAT_LOOPBACK_AS_REMOTE: '1', DENY_HOSTS: '127.0.0.1' };

    const startedAt = Date.now();
    const within = await runChecker(['/log-headers', '/log-headers'], { ...env, ALLOW_PRODUCTION_SAMPLE: '2' });
    assert.equal(within.code, 0, within.output);
    assert.equal(requestedPaths.length, 2);
    // REQUEST_GAP_MS=0 from the harness must not disable pacing against DENY_HOSTS.
    assert.ok(Date.now() - startedAt >= 1400, 'production sample requests must stay paced');

    const over = await runChecker(['/log-headers', '/log-headers', '/log-headers'], {
      ...env,
      ALLOW_PRODUCTION_SAMPLE: '2',
    });
    assert.equal(over.code, 2);
    assert.match(over.stderr, /Refusing denied\/production host/);
    assert.deepEqual(requestedPaths, []);

    for (const bad of ['0x', '11', '-1', '1.5']) {
      const r = await runChecker(['/log-headers'], { ...env, ALLOW_PRODUCTION_SAMPLE: bad });
      assert.equal(r.code, 2, `Expected usage error for ALLOW_PRODUCTION_SAMPLE=${bad}`);
      assert.match(r.stderr, /ALLOW_PRODUCTION_SAMPLE must be an integer from 1 to 10/);
    }
  });

  it('does NOT send bypass header to DENY_HOSTS single-URL mode or non-!bypass ALLOWED_HOSTS, and DOES send to !bypass host', async () => {
    const denySingle = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      DENY_HOSTS: '127.0.0.1',
      ALLOW_PRODUCTION_SINGLE_URL: '1',
      BYPASS_HEADER_NAME: 'x-crawl-test-bypass',
      BYPASS_HEADER_VALUE: 'TEST_BYPASS_TOKEN',
    });
    assert.equal(denySingle.code, 0, denySingle.output);
    assert.equal(lastSeenHeaders['x-crawl-test-bypass'], undefined);

    const plainAllowed = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
      BYPASS_HEADER_NAME: 'x-crawl-test-bypass',
      BYPASS_HEADER_VALUE: 'TEST_BYPASS_TOKEN',
    });
    assert.equal(plainAllowed.code, 0, plainAllowed.output);
    assert.equal(lastSeenHeaders['x-crawl-test-bypass'], undefined);

    const bypassHost = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1!bypass',
      BYPASS_HEADER_NAME: 'x-crawl-test-bypass',
      BYPASS_HEADER_VALUE: 'TEST_BYPASS_TOKEN',
    });
    assert.equal(bypassHost.code, 0, bypassHost.output);
    assert.equal(lastSeenHeaders['x-crawl-test-bypass'], 'TEST_BYPASS_TOKEN');
  });

  it('refuses spoofed crawler User-Agents (Googlebot, AdsBot-Google, Google-InspectionTool, Applebot, etc.) on non-local hosts', async () => {
    const spoofedUas = [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'AdsBot-Google (+http://www.google.com/adsbot.html)',
      'Mozilla/5.0 (compatible; Google-InspectionTool/1.0)',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)',
    ];
    for (const ua of spoofedUas) {
      const r = await runChecker(['/log-headers'], {
        TREAT_LOOPBACK_AS_REMOTE: '1',
        DENY_HOSTS: '127.0.0.1',
        ALLOW_PRODUCTION_SINGLE_URL: '1',
        USER_AGENT: ua,
      });
      assert.equal(r.code, 2, `Expected refusal for UA: ${ua}`);
      assert.match(r.stderr, /Refusing spoofed crawler User-Agent/);
      assert.deepEqual(requestedPaths, []);
    }
  });

  it('sends a crawler User-Agent only to hosts in both ALLOWED_HOSTS and ALLOW_CRAWLER_UA_HOSTS, never to DENY_HOSTS', async () => {
    const ua = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

    const optedIn = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
      ALLOW_CRAWLER_UA_HOSTS: '127.0.0.1',
      USER_AGENT: ua,
    });
    assert.equal(optedIn.code, 0, optedIn.output);
    assert.equal(lastSeenHeaders['user-agent'], ua);

    const notAllowlisted = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOW_CRAWLER_UA_HOSTS: '127.0.0.1',
      USER_AGENT: ua,
    });
    assert.equal(notAllowlisted.code, 2);
    assert.match(notAllowlisted.stderr, /Refusing spoofed crawler User-Agent/);

    const denied = await runChecker(['/log-headers'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
      DENY_HOSTS: '127.0.0.1',
      ALLOW_CRAWLER_UA_HOSTS: '127.0.0.1',
      ALLOW_PRODUCTION_SAMPLE: '1',
      USER_AGENT: ua,
    });
    assert.equal(denied.code, 2);
    assert.match(denied.stderr, /Refusing spoofed crawler User-Agent/);
    assert.deepEqual(requestedPaths, []);
  });

  it('allows IPv6 loopback http://[::1] as localhost by default', async () => {
    const ipv6Server = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(page('<link rel="canonical" href="https://www.example.com/ok/">'));
    });
    let started = false;
    try {
      await new Promise((resolve, reject) => {
        ipv6Server.once('error', reject);
        ipv6Server.listen(0, '::1', resolve);
      });
      started = true;
    } catch {
      // Skip if host kernel disables IPv6 loopback
      return;
    }
    try {
      const port = ipv6Server.address().port;
      const r = await runChecker([`http://[::1]:${port}/ok/`], {
        CANONICAL_ORIGIN: 'https://www.example.com',
      });
      assert.equal(r.code, 0, r.output);
      assert.match(r.stdout, /canonical matches final URL verbatim/);
    } finally {
      if (started) await new Promise((resolve) => ipv6Server.close(resolve));
    }
  });

  it('aborts batch immediately on remote 403, 429, WAF challenge header, and HONEYPOT_MARKER', async () => {
    const r403 = await runChecker(['/forbidden', '/ok/'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
    });
    assert.equal(r403.code, 2);
    assert.match(r403.stderr, /Received HTTP 403/);
    assert.deepEqual(requestedPaths, ['/forbidden']);

    const r429 = await runChecker(['/ratelimited', '/ok/'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
    });
    assert.equal(r429.code, 2);
    assert.match(r429.stderr, /Received HTTP 429/);
    assert.deepEqual(requestedPaths, ['/ratelimited']);

    const rChallenge = await runChecker(['/waf-challenge', '/ok/'], {
      TREAT_LOOPBACK_AS_REMOTE: '1',
      ALLOWED_HOSTS: '127.0.0.1',
    });
    assert.equal(rChallenge.code, 2);
    assert.match(rChallenge.stderr, /Detected WAF\/bot challenge header/);
    assert.deepEqual(requestedPaths, ['/waf-challenge']);

    const rTrap = await runChecker(['/honeypot', '/ok/'], {
      HONEYPOT_MARKER: '__TRAP_MARKER__',
    });
    assert.equal(rTrap.code, 2);
    assert.match(rTrap.stderr, /Detected honeypot marker/);
    assert.deepEqual(requestedPaths, ['/honeypot']);
  });
});

describe('check-seo-url.mjs canonical, redirect, head-scoping & robots checks', () => {
  it('passes clean 200, 301, and 308 permanent redirects without warnings and ignores commented/template H1', async () => {
    const r = await runChecker(['/ok/', '/ok', '/perm308'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
    });
    assert.equal(r.code, 0, r.output);
    assert.doesNotMatch(r.stdout, /\[WARN\]/);
    assert.match(r.stdout, /H1: 1/);
  });

  it('preserves literal URLs ending with @200 and validates --expect CLI errors', async () => {
    const literal = await runChecker(['/ok?ref=user@200'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
    });
    assert.equal(literal.code, 0, literal.output);
    assert.deepEqual(requestedPaths, ['/ok?ref=user@200']);

    const badExpect = await runChecker(['--expect', 'abc', '/ok/']);
    assert.equal(badExpect.code, 2);
    assert.match(badExpect.stderr, /Invalid --expect value/);
  });

  it('does NOT treat max-image-preview:none as noindex/none, while catching googlebot: noindex', async () => {
    const okPreview = await runChecker(['/img-preview', '/img-preview-header', '/x-robots-googlebot-img'], {
      EXPECT_INDEXABLE: '1',
    });
    assert.equal(okPreview.code, 0, okPreview.output);
    assert.doesNotMatch(okPreview.stdout, /index-blocking directive/);

    const blocked = await runChecker(['/x-robots-googlebot-noindex'], {
      EXPECT_INDEXABLE: '1',
    });
    assert.equal(blocked.code, 1);
    assert.match(blocked.stdout, /\[NG\] index-blocking directive/);

    const goneImgOnly = await runChecker(['--expect', '404', '/gone-img-only']);
    assert.equal(goneImgOnly.code, 0);
    assert.match(goneImgOnly.stdout, /\[INFO\] 4xx page has no noindex\/none directive/);
    assert.doesNotMatch(goneImgOnly.stdout, /4xx indexability guard present/);
  });

  it('scopes <title> and <link rel="canonical"> to <head> (ignoring inline SVG <title> and body canonical) and handles omitted <head>', async () => {
    const svg = await runChecker(['/svg-title'], { CANONICAL_ORIGIN: 'https://www.example.com' });
    assert.equal(svg.code, 0, svg.output);
    assert.match(svg.stdout, /\[OK\] title: Page Title/);

    const bodyCanon = await runChecker(['/body-canonical']);
    assert.equal(bodyCanon.code, 0, bodyCanon.output);
    assert.match(bodyCanon.stdout, /canonical: \(none\)/);

    const omittedHead = await runChecker(['/omitted-head'], { CANONICAL_ORIGIN: 'https://www.example.com' });
    assert.equal(omittedHead.code, 0, omittedHead.output);
    assert.match(omittedHead.stdout, /\[OK\] title: Omitted Head/);
  });

  it('allows legitimate external URLs in JSON-LD while flagging staging/loopback origin leaks', async () => {
    const externalOk = await runChecker(['/ld-cdn-logo'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
    });
    assert.equal(externalOk.code, 0, externalOk.output);
    assert.doesNotMatch(externalOk.stdout, /\[NG\]/);

    const envLeak = await runChecker(['/ld-env-leak'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
      ALLOWED_HOSTS: 'staging.example.com',
    });
    assert.equal(envLeak.code, 1);
    assert.match(envLeak.stdout, /\[NG\] JSON-LD block#1\.url leaks non-production origin "https:\/\/staging\.example\.com"/);
    assert.match(envLeak.stdout, /\[NG\] JSON-LD block#1\.offers\.url leaks non-production origin "http:\/\/127\.0\.0\.1:/);
  });

  it('warns on temporary 302 redirect', async () => {
    const r = await runChecker(['/temp302']);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /\[WARN\] redirect chain contains temporary status \(302\)/);
  });

  it('flags duplicate HTML canonicals and conflicting HTML vs HTTP Link header canonical', async () => {
    const dup = await runChecker(['/two-canonicals']);
    assert.equal(dup.code, 1);
    assert.match(dup.stdout, /\[NG\] duplicate HTML <link rel="canonical"> tags \(2\)/);

    const linkHdr = await runChecker(['/link-header']);
    assert.equal(linkHdr.code, 1);
    assert.match(linkHdr.stdout, /\[NG\] conflicting canonicals/);
  });

  it('warns on meta robots=none, googlebot=noindex, and X-Robots-Tag=none, and upgrades to NG with EXPECT_INDEXABLE=1', async () => {
    const warnRun = await runChecker(['/robots-none', '/googlebot-noindex', '/x-robots-none']);
    assert.equal(warnRun.code, 0);
    assert.equal((warnRun.stdout.match(/\[WARN\] index-blocking directive/g) || []).length, 3);

    const strictRun = await runChecker(['/googlebot-noindex'], { EXPECT_INDEXABLE: '1' });
    assert.equal(strictRun.code, 1);
    assert.match(strictRun.stdout, /\[NG\] index-blocking directive/);
  });

  it('flags staging origin leak in canonical when CANONICAL_ORIGIN is set', async () => {
    const r = await runChecker(['/staging-origin'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
    });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] canonical origin mismatch/);
  });

  it('parses unquoted HTML attributes and ignores data-rel', async () => {
    const unquoted = await runChecker(['/unquoted']);
    assert.equal(unquoted.code, 0, unquoted.output);
    assert.match(unquoted.stdout, /canonical: http:\/\/127\.0\.0\.1:\d+\/ok\//);

    const dataRel = await runChecker(['/data-rel']);
    assert.equal(dataRel.code, 0, dataRel.output);
    assert.match(dataRel.stdout, /canonical matches final URL verbatim/);
  });

  it('flags redirect landing on non-canonical, canonical<->redirect loops, and MAX_HOPS loops', async () => {
    const nonCanon = await runChecker(['/redirect-to-noncanonical']);
    assert.equal(nonCanon.code, 1);
    assert.match(nonCanon.stdout, /\[NG\] redirect landed on non-canonical URL/);

    const canonicalLoop = await runChecker(['/canonical-loop?sort=asc']);
    assert.equal(canonicalLoop.code, 1);
    assert.match(canonicalLoop.stdout, /\[NG\] canonical target returns 302/);

    const maxHopsLoop = await runChecker(['/hop-a'], { MAX_HOPS: '2' });
    assert.equal(maxHopsLoop.code, 1);
    assert.match(maxHopsLoop.stdout, /\[NG\] exceeded max redirects \(2\)/);
  });

  it('flags duplicate title and meta description tags', async () => {
    const r = await runChecker(['/dup-meta']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] duplicate <title> tags found \(2\)/);
    assert.match(r.stdout, /\[NG\] duplicate <meta name="description"> tags found \(2\)/);
  });
});

describe('check-seo-url.mjs non-200 expectations, JSON-LD, body size & timeout', () => {
  it('validates --expect 404 pages: fails homepage og:url leak, only warns on Organization/WebSite JSON-LD, passes clean 404', async () => {
    const leaky = await runChecker(['--expect', '404', '/gone-leak']);
    assert.equal(leaky.code, 1);
    assert.match(leaky.stdout, /\[OK\] final HTTP status: 404/);
    assert.match(leaky.stdout, /\[NG\] 4xx page leaks homepage og:url/);
    assert.match(leaky.stdout, /\[WARN\] 4xx page carries Organization JSON-LD/);

    // Site-wide layout schema on a real 404 is harmless: warn, do not fail; missing noindex is informational.
    const sitewide = await runChecker(['--expect', '404', '/gone-sitewide-ld']);
    assert.equal(sitewide.code, 0, sitewide.output);
    assert.match(sitewide.stdout, /\[WARN\] 4xx page carries WebSite JSON-LD/);
    assert.match(sitewide.stdout, /\[INFO\] 4xx page has no noindex\/none directive/);
    assert.doesNotMatch(sitewide.stdout, /\[NG\]/);

    const clean = await runChecker(['--expect=404', '/gone-clean']);
    assert.equal(clean.code, 0, clean.output);
    assert.match(clean.stdout, /\[OK\] 4xx indexability guard present/);
  });

  it('validates --expect 503 pages: warns (not fails) on missing Retry-After, passes when Retry-After present', async () => {
    const missing = await runChecker(['--expect', '503', '/outage-no-retry']);
    assert.equal(missing.code, 0, missing.output);
    assert.match(missing.stdout, /\[WARN\] 503 response has no Retry-After header/);

    const ok = await runChecker(['--expect', '503', '/outage-with-retry']);
    assert.equal(ok.code, 0, ok.output);
    assert.match(ok.stdout, /\[OK\] 503 Retry-After header: 120/);
  });

  it('validates --expect 401, 403, and 429 visitor responses with their applicable headers', async () => {
    const authOk = await runChecker(['--expect', '401', '/auth-with-hdr']);
    assert.equal(authOk.code, 0, authOk.output);
    assert.match(authOk.stdout, /\[OK\] 401 WWW-Authenticate header: Bearer realm="account"/);
    assert.doesNotMatch(authOk.stdout, /4xx page has no noindex/);

    const authWarn = await runChecker(['--expect', '401', '/auth-no-hdr']);
    assert.equal(authWarn.code, 0, authWarn.output);
    assert.match(authWarn.stdout, /\[WARN\] 401 response has no WWW-Authenticate header/);

    const forbiddenOk = await runChecker(['--expect', '403', '/forbidden']);
    assert.equal(forbiddenOk.code, 0, forbiddenOk.output);
    assert.match(forbiddenOk.stdout, /\[OK\] final HTTP status: 403/);
    assert.doesNotMatch(forbiddenOk.stdout, /4xx page has no noindex/);

    const rateOk = await runChecker(['--expect', '429', '/ratelimited-with-retry']);
    assert.equal(rateOk.code, 0, rateOk.output);
    assert.match(rateOk.stdout, /\[OK\] 429 Retry-After header: 60/);
    assert.doesNotMatch(rateOk.stdout, /4xx page has no noindex/);

    const rateWarn = await runChecker(['--expect', '429', '/ratelimited']);
    assert.equal(rateWarn.code, 0, rateWarn.output);
    assert.match(rateWarn.stdout, /\[WARN\] 429 response has no Retry-After header/);
  });

  it('warns on non-HSTS 2-hop redirect chains and fails them with STRICT_REDIRECT_HOPS=1', async () => {
    const r = await runChecker(['/two-hop-non-hsts']);
    assert.equal(r.code, 0, r.output);
    assert.match(r.stdout, /\[WARN\] redirect hops: 2/);

    const strict = await runChecker(['/two-hop-non-hsts'], { STRICT_REDIRECT_HOPS: '1' });
    assert.equal(strict.code, 1);
    assert.match(strict.stdout, /\[NG\] redirect hops: 2/);
  });

  it('warns on JSON-LD null/undefined/Invalid Date and future dateModified, and fails invalid JSON', async () => {
    const nullLd = await runChecker(['/null-ld']);
    assert.equal(nullLd.code, 0);
    assert.match(nullLd.stdout, /\[WARN\] JSON-LD suspicious placeholder value: block#1\.logo="null"/);
    assert.match(nullLd.stdout, /\[WARN\] JSON-LD suspicious placeholder value: block#1\.note="undefined"/);
    assert.match(nullLd.stdout, /\[WARN\] JSON-LD suspicious placeholder value: block#1\.dateModified="Invalid Date"/);

    const futureLd = await runChecker(['/future-date-ld']);
    assert.equal(futureLd.code, 0);
    assert.match(futureLd.stdout, /\[WARN\] JSON-LD future dateModified: block#1\.dateModified="2099-01-01"/);

    const badJson = await runChecker(['/bad-json']);
    assert.equal(badJson.code, 1);
    assert.match(badJson.stdout, /\[NG\] invalid JSON-LD/);
  });

  it('warns on >3MB page without aborting batch', async () => {
    const r = await runChecker(['/big', '/ok/']);
    assert.equal(r.code, 0, r.output);
    assert.match(r.stdout, /\[WARN\] large HTML body/);
    assert.match(r.stdout, /=== http:\/\/127\.0\.0\.1:\d+\/ok\/ ===/);
  });

  it('times out hung request as NG and continues to next URL', async () => {
    const r = await runChecker(['/hang', '/ok/'], { REQUEST_TIMEOUT_MS: '300' });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] request timed out after 300ms/);
    assert.match(r.stdout, /=== http:\/\/127\.0\.0\.1:\d+\/ok\/ ===/);
  });
});
