import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import handler, { STAGING_ENDPOINTS, endpointName } from '../api/staging/[endpoint].js';
import { phaseEnabled, STAGING_PHASES } from '../lib/staging/security.js';

const flags = Object.fromEntries(STAGING_PHASES.map(p => [`QSWIPE_STAGING_${p}_ENABLED`, 'true']));
const preview = { VERCEL_ENV: 'preview', QSWIPE_STAGING_ENABLED: 'true', QSWIPE_STAGING_PROJECT_REF: 'aaaaaaaaaaaaaaaaaaaa', QSWIPE_PRODUCTION_PROJECT_REF: 'bbbbbbbbbbbbbbbbbbbb', QSWIPE_STAGING_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', QSWIPE_STAGING_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fictionalkey', ...flags };
const keys = [...Object.keys(preview), 'VERCEL_PROJECT_PRODUCTION_URL', 'NODE_ENV', 'QSWIPE_STAGING_LOCAL_TEST'];
const response = () => ({ statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(d) { this.body = JSON.parse(d); } });
const request = (method, url, headers = {}) => ({ method, url, headers: { authorization: `Bearer ${'a'.repeat(80)}`, ...headers }, body: {} });

async function withEnv(env, fn) {
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]])), realFetch = globalThis.fetch, calls = [];
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, env);
  globalThis.fetch = async (...args) => { calls.push(args); throw new Error('no upstream call expected'); };
  try { await fn(calls); } finally {
    globalThis.fetch = realFetch;
    for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
}
const call = async (method, url, headers) => { const res = response(); await handler(request(method, url, headers), res); return res; };

test('every endpoint is served by the one dispatcher, and no other staging function exists', () => {
  assert.deepEqual(readdirSync(new URL('../api/staging/', import.meta.url)), ['[endpoint].js']);
  const files = readdirSync(new URL('../lib/staging/endpoints/', import.meta.url)).map(f => f.replace(/\.js$/, '')).sort();
  assert.deepEqual([...STAGING_ENDPOINTS.keys()].sort(), files);
  assert.equal(endpointName({ url: '/api/staging/inbox?workspace_id=1' }), 'inbox');
  assert.equal(endpointName({ url: '/api/staging/config/' }), 'config');
  assert.equal(endpointName({ url: '/api/staging/config/extra' }), '');
  assert.equal(endpointName({ url: '/api/staging/[endpoint]?endpoint=inbox', query: { endpoint: 'inbox' } }), 'inbox', 'the route segment Vercel passes in req.query');
  for (const endpoint of ['__proto__', 'Config', ['me', 'inbox'], undefined]) assert.equal(endpointName({ url: '/api/staging/[endpoint]', query: { endpoint } }), '');
});

test('production refuses every endpoint and method before any endpoint code or upstream call runs', async () => {
  for (const env of [{ ...preview, VERCEL_ENV: 'production' }, { ...preview, VERCEL_ENV: 'development' }, { ...preview, VERCEL_ENV: undefined, NODE_ENV: 'test' }]) {
    if (env.VERCEL_ENV === undefined) delete env.VERCEL_ENV;
    await withEnv(env, async calls => {
      for (const name of [...STAGING_ENDPOINTS.keys(), 'missing', '__proto__'])
        for (const method of ['GET', 'POST', 'OPTIONS', 'HEAD', 'PUT']) {
          const res = await call(method, `/api/staging/${name}`);
          assert.equal(res.statusCode, 503, `${env.VERCEL_ENV} ${method} ${name}`);
          assert.equal(res.body.error, 'STAGING_DISABLED');
        }
      assert.equal(calls.length, 0);
    });
  }
});

test('a preview deployment served on the production domain stays disabled', async () => {
  await withEnv({ ...preview, VERCEL_PROJECT_PRODUCTION_URL: 'qswipe.example' }, async calls => {
    for (const headers of [{ host: 'qswipe.example' }, { host: 'QSwipe.Example' }, { host: 'preview.example', 'x-forwarded-host': 'qswipe.example' }]) {
      const res = await call('GET', '/api/staging/config', headers);
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.error, 'STAGING_DISABLED');
    }
    const ok = await call('GET', '/api/staging/config', { host: 'qswipe-git-staging.example' });
    assert.equal(ok.statusCode, 200);
    assert.equal(calls.length, 0);
  });
});

test('unknown endpoint names are 404 in preview, including prototype keys', async () => {
  await withEnv(preview, async () => {
    for (const path of ['/api/staging/', '/api/staging/missing', '/api/staging/__proto__', '/api/staging/constructor', '/api/staging/toString', '/api/staging/Config', '/api/staging/config.js', '/api/staging/config/extra', '/api/staging/onboarding', '/api/staging/workforce', '/api/staging/advanced']) {
      const res = await call('GET', path);
      assert.equal(res.statusCode, 404, path);
      assert.equal(res.body.error, 'NOT_FOUND');
    }
  });
});

test('phases switch on in rollout order, and the config endpoint reports them through the dispatcher', async () => {
  assert.equal(phaseEnabled('ADAPTER', flags), true);
  assert.equal(phaseEnabled('ADAPTER', { ...flags, QSWIPE_STAGING_P5_ENABLED: 'false' }), false, 'a later phase needs every earlier one');
  assert.equal(phaseEnabled('P4', { ...flags, QSWIPE_STAGING_ADAPTER_ENABLED: 'false' }), true);
  assert.throws(() => phaseEnabled('P9', flags), /Unknown staging phase/);
  for (const removed of ['ONBOARDING', 'WORKFORCE', 'ADVANCED']) assert.throws(() => phaseEnabled(removed, flags), /Unknown staging phase/, `${removed} was removed`);
  await withEnv({ ...preview, QSWIPE_STAGING_ADAPTER_ENABLED: 'false' }, async () => {
    const res = await call('GET', '/api/staging/config');
    assert.equal(res.statusCode, 200);
    assert.deepEqual([res.body.workspaceEnabled, res.body.securityEnabled, res.body.adapterEnabled], [true, true, false]);
    for (const key of ['onboardingEnabled', 'workforceEnabled', 'advancedEnabled']) assert.equal(key in res.body, false, key);
    assert.equal(res.headers['Cache-Control'], 'no-store, private');
  });
});
