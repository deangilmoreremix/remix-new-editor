#!/usr/bin/env node
/**
 * Checks a deployed Scrapling discovery worker against what the apps expect. Read-only: it never starts a crawl.
 *
 *   node scripts/verify-scrapling-worker.mjs https://<id>-8000.app.beam.cloud [--expect-sha <commit>]
 *
 * Public checks (no secret): /health, /openapi.json (routes and response fields).
 * With BEAM_DISCOVERY_SECRET in the environment it also reads /usage (token-protected) and checks /discover/status answers for an
 * unknown job without crawling anything. The secret is only sent to the address you pass, and is never printed.
 * Exit code 1 when anything the apps rely on is missing, so it can gate a deploy.
 */
const REQUIRED_ROUTES = ['/health', '/usage', '/discover', '/discover/status', '/discover/cancel'];
const REQUIRED_FIELDS = {
  BusinessProfile: ['faqs', 'events', 'rating_summary'],
  DiscoveredAsset: ['subtype', 'width', 'height', 'aspect_ratio'],
  ProductCatalogItem: ['amount', 'currency', 'availability', 'variants', 'category', 'item_url', 'image_urls'],
};
const REQUIRED_FEATURES = ['usage', 'faqs', 'events', 'rating_summary', 'concurrency_gate'];
const BEAM = /^https:\/\/[a-z0-9-]+\.app\.beam\.cloud$/;

export function checkOpenApi(doc) {
  const results = [];
  const paths = Object.keys(doc?.paths ?? {});
  for (const r of REQUIRED_ROUTES) results.push({ name: `route ${r}`, ok: paths.includes(r) });
  const schemas = doc?.components?.schemas ?? {};
  for (const [model, fields] of Object.entries(REQUIRED_FIELDS)) {
    const props = Object.keys(schemas[model]?.properties ?? {});
    for (const f of fields) results.push({ name: `${model}.${f}`, ok: props.includes(f) });
  }
  return results;
}

export function checkHealth(health, expectSha) {
  const results = [{ name: '/health status ok', ok: health?.status === 'ok' }];
  results.push({ name: 'reports a version', ok: typeof health?.version === 'string' });
  for (const f of REQUIRED_FEATURES) results.push({ name: `feature ${f}`, ok: Array.isArray(health?.features) && health.features.includes(f) });
  results.push({ name: 'reports a build commit', ok: Boolean(health?.build_sha) });
  if (expectSha) results.push({ name: `build commit is ${expectSha.slice(0, 8)}`, ok: String(health?.build_sha || '').startsWith(expectSha.slice(0, 40)) || String(expectSha).startsWith(String(health?.build_sha || 'x')) });
  return results;
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(90_000) });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body };
}

async function main() {
  const args = process.argv.slice(2);
  const base = (args.find((a) => a.startsWith('https://')) || '').replace(/\/$/, '');
  const i = args.indexOf('--expect-sha');
  const expectSha = i >= 0 ? args[i + 1] : '';
  if (!BEAM.test(base)) { console.error('Pass the worker address, like https://<id>-8000.app.beam.cloud'); process.exit(2); }
  const all = [];
  const add = (rs) => { for (const r of rs) all.push(r); };
  const h = await getJson(`${base}/health`);
  add([{ name: '/health answers', ok: h.status === 200 }]);
  add(checkHealth(h.body, expectSha));
  const o = await getJson(`${base}/openapi.json`);
  add([{ name: '/openapi.json answers', ok: o.status === 200 }]);
  add(checkOpenApi(o.body));
  const secret = process.env.BEAM_DISCOVERY_SECRET || '';
  if (secret) {
    const u = await getJson(`${base}/usage`, { 'x-internal-service-token': secret });
    add([{ name: '/usage with the service token', ok: u.status === 200 && typeof u.body === 'object' }]);
    const noToken = await getJson(`${base}/usage`);
    add([{ name: '/usage refuses a caller without the token', ok: noToken.status === 401 || noToken.status === 403 }]);
    const s = await getJson(`${base}/discover/status?job_id=verify-unknown-job`, { 'x-internal-service-token': secret });
    add([{ name: '/discover/status answers for an unknown job', ok: s.status === 200 || s.status === 404 }]);
  } else {
    console.log('(BEAM_DISCOVERY_SECRET not set: /usage and /discover/status were not checked)');
  }
  for (const r of all) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
  const failed = all.filter((r) => !r.ok).length;
  console.log(`\n${all.length - failed}/${all.length} checks passed`);
  console.log(`version=${h.body?.version ?? '?'} build=${(h.body?.build_sha || '?').slice(0, 12)} features=${(h.body?.features || []).length}`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
