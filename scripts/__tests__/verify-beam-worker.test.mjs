import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { checkHealth, checkSpec, summarizeResult, EXPECTED } from '../verify-beam-worker.mjs';

const fails = (rows) => rows.filter((r) => r.status === 'FAIL');

// What the worker deployed on 2026-12-13 really served (main build): four routes, none of the new fields.
const OLD_SPEC = {
  paths: { '/health': {}, '/discover': {}, '/discover/status': {}, '/discover/cancel': {} },
  components: { schemas: { BusinessProfile: { properties: { products: {}, services: {} } }, ProductCatalogItem: { properties: { name: {}, price: {} } } } },
};

test('the old live build fails the spec check and says what is missing', () => {
  const rows = checkSpec(OLD_SPEC);
  assert.ok(fails(rows).length >= 5);
  assert.match(rows[0].detail, /\/usage/);
  assert.match(rows.find((r) => r.name.startsWith('BusinessProfile')).detail, /faqs.*events.*rating_summary/);
  assert.match(rows.find((r) => r.name.startsWith('BrandProfile')).detail, /heading_weight/);
});

test('the old live /health (no version) fails and is told to redeploy', () => {
  const rows = checkHealth({ status: 'ok', worker: 'scrapling_beam', cpu_only: true }, undefined);
  assert.equal(rows.find((r) => r.name === 'build version reported').status, 'FAIL');
  assert.match(rows.find((r) => r.name === 'build version reported').detail, /redeploy/);
});

test('the expected commit must match the running build', () => {
  const h = { status: 'ok', version: '2026.12.10', build_sha: 'abcdef1234567890', features: EXPECTED.features };
  assert.equal(fails(checkHealth(h, 'abcdef1')).length, 0);
  assert.equal(fails(checkHealth(h, '1111111')).length, 1);
  assert.equal(fails(checkHealth({ ...h, build_sha: undefined }, 'abcdef1')).length, 1);
  assert.equal(checkHealth(h, undefined).find((r) => r.name.includes('expected commit')).status, 'SKIP');
});

test('the worker in this repo passes the spec and health checks, with no known gap left', () => {
  const py = spawnSync('python3', ['-c', "import sys,json;sys.path.insert(0,'services/scrapling-worker');import app;print(json.dumps({'spec':app.app.openapi(),'health':{'status':'ok',**app.build_info()}}))"], { encoding: 'utf8' });
  if (py.status !== 0) return test.skip?.('worker Python dependencies are not installed here');
  const { spec, health } = JSON.parse(py.stdout);
  const rows = [...checkSpec(spec), ...checkHealth(health, undefined)];
  assert.deepEqual(fails(rows).map((r) => r.name), []);
  assert.deepEqual(rows.filter((r) => r.status === 'WARN').map((r) => r.name), []);
});

test('summarizeResult counts what the answer holds and never invents a value', () => {
  const s = summarizeResult({ pages_crawled: 3, duration_ms: 900, discovered_assets: [{ source_page: 'https://a.example/x' }, { source_url: 'https://a.example/y' }, {}], business_profile: { products: [{}], faqs: [{}, {}], rating_summary: { value: 4.8, count: 31 }, brand: { heading_weight: 700, heading_font: 'Oswald' } } });
  assert.deepEqual([s.assets, s.assets_with_source, s.products, s.services, s.faqs, s.events], [3, 2, 1, 0, 2, 0]);
  assert.equal(s.rating, '4.8 from 31');
  assert.deepEqual([s.heading_font, s.heading_weight, s.body_font], ['Oswald', 700, null]);
  assert.equal(summarizeResult(undefined).assets, 0);
});
