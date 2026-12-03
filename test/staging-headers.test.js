import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Vercel compiles a header `source` with path-to-regexp in strict mode, so `/staging/:path*` matched `/staging` and
// every file under it but not `/staging/` itself, the URL the app links to. That page was served without these
// headers. A source with no named parameters compiles to `^source$` (checked against @vercel/routing-utils 5.3.3),
// so the rule below is matched here exactly as Vercel matches it.
const { headers: rules } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const staging = rules.filter(rule => rule.source.startsWith('/staging'));
const pattern = source => {
  assert.doesNotMatch(source, /[:{}]/, `${source}: no named parameters or braces, so Vercel compiles it literally`);
  return new RegExp(`^${source}$`);
};
const headersFor = path => Object.fromEntries(staging.filter(rule => pattern(rule.source).test(path)).flatMap(rule => rule.headers.map(h => [h.key.toLowerCase(), h.value])));

test('every staging URL gets the frame-blocking, no-store security headers', () => {
  const files = readdirSync(new URL('../public/staging/', import.meta.url)).map(file => `/staging/${file}`);
  for (const path of ['/staging', '/staging/', ...files]) {
    const h = headersFor(path);
    assert.equal(h['x-frame-options'], 'DENY', path);
    assert.match(h['content-security-policy'] ?? '', /frame-ancestors 'none'/, path);
    assert.equal(h['cache-control'], 'no-store, private', path);
    assert.equal(h['referrer-policy'], 'no-referrer', path);
    assert.equal(h['x-content-type-options'], 'nosniff', path);
  }
});

test('the staging header rule does not reach the main app', () => {
  for (const path of ['/', '/index.html', '/assets/index.js', '/stagingx', '/stagingx/', '/api/staging/config']) assert.deepEqual(headersFor(path), {}, path);
});
