#!/usr/bin/env node
/**
 * Zero-dependency regression test suite for scripts/check-seo-url.mjs (Node.js 18+).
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

function runChecker(args, extraEnv = {}) {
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
      '/ok': [301, { location: '/ok/' }, ''],
      '/perm308': [308, { location: '/ok/' }, ''],
      '/temp302': [302, { location: '/ok/' }, ''],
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

describe('check-seo-url.mjs safety guardrails', () => {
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

  it('aborts batch immediately on HONEYPOT_MARKER', async () => {
    const r = await runChecker(['/honeypot', '/ok/'], {
      HONEYPOT_MARKER: '__TRAP_MARKER__',
    });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Detected honeypot marker/);
  });
});

describe('check-seo-url.mjs canonical, redirect & cross-layer checks', () => {
  it('passes clean 200, 301, and 308 permanent redirects without warnings and ignores commented/template H1', async () => {
    const r = await runChecker(['/ok/', '/ok', '/perm308'], {
      CANONICAL_ORIGIN: 'https://www.example.com',
    });
    assert.equal(r.code, 0, r.output);
    assert.doesNotMatch(r.stdout, /\[WARN\]/);
    assert.match(r.stdout, /H1: 1/);
  });

  it('warns on temporary 302 redirect', async () => {
    const r = await runChecker(['/temp302']);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /\[WARN\] redirect chain contains temporary status \(302\)/);
  });

  it('flags duplicate HTML canonicals as NG', async () => {
    const r = await runChecker(['/two-canonicals']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] duplicate HTML <link rel="canonical"> tags \(2\)/);
  });

  it('flags conflicting HTML vs HTTP Link header canonical as NG', async () => {
    const r = await runChecker(['/link-header']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] conflicting canonicals/);
  });

  it('warns on meta robots=none, googlebot=noindex, and X-Robots-Tag=none, and upgrades to NG with EXPECT_INDEXABLE=1', async () => {
    const warnRun = await runChecker(['/robots-none', '/googlebot-noindex', '/x-robots-none']);
    assert.equal(warnRun.code, 0);
    assert.equal((warnRun.stdout.match(/\[WARN\] index-blocking directive/g) || []).length, 3);

    const strictRun = await runChecker(['/googlebot-noindex'], { EXPECT_INDEXABLE: '1' });
    assert.equal(strictRun.code, 1);
    assert.match(strictRun.stdout, /\[NG\] index-blocking directive/);
  });

  it('flags staging origin leak when CANONICAL_ORIGIN is set', async () => {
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

  it('flags redirect landing on a non-canonical URL as NG', async () => {
    const r = await runChecker(['/redirect-to-noncanonical']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\[NG\] redirect landed on non-canonical URL/);
  });

  it('catches canonical<->redirect loop and redirect max-hops loop', async () => {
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
  it('validates @404 pages: flags homepage og:url & Organization leakage, passes clean 404', async () => {
    const leaky = await runChecker(['/gone-leak@404']);
    assert.equal(leaky.code, 1);
    assert.match(leaky.stdout, /\[OK\] final HTTP status: 404/);
    assert.match(leaky.stdout, /\[NG\] 4xx page leaks homepage og:url/);
    assert.match(leaky.stdout, /\[NG\] 4xx page leaks homepage JSON-LD/);

    const clean = await runChecker(['/gone-clean@404']);
    assert.equal(clean.code, 0, clean.output);
    assert.match(clean.stdout, /\[OK\] 4xx indexability guard present/);
  });

  it('validates @503 pages: flags missing Retry-After, passes when Retry-After present', async () => {
    const missing = await runChecker(['/outage-no-retry@503']);
    assert.equal(missing.code, 1);
    assert.match(missing.stdout, /\[NG\] 503 Retry-After header: \(missing\)/);

    const ok = await runChecker(['/outage-with-retry@503']);
    assert.equal(ok.code, 0, ok.output);
    assert.match(ok.stdout, /\[OK\] 503 Retry-After header: 120/);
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
