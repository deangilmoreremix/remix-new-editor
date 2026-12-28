#!/usr/bin/env node
// One-command check of the deployed Scrapling worker. Run it after a redeploy; it changes nothing and spends almost nothing.
//
//   BEAM_DISCOVERY_SECRET=... node scripts/verify-beam-worker.mjs --url https://<worker>.app.beam.cloud
//   ... --expect-sha $(git rev-parse HEAD)            also check the running build is that commit
//   ... --discover https://example-business.com       also run one small Quick discovery and check the answer
//   ... --discover https://example-business.com --depth deep --cancel   start a Deep run, cancel it, check it stopped
//
// Without a secret it still checks /health and /openapi.json (both public) and that /usage refuses a caller with no token.
// The secret is only sent as the x-internal-service-token header; it is never printed. Exit code 1 if any check fails.
/* global fetch, AbortSignal */
import { pathToFileURL } from 'node:url';

/** What the redeployed worker must publish. Names come from services/scrapling-worker/schemas.py. */
export const EXPECTED = {
  paths: ['/health', '/usage', '/discover', '/discover/status', '/discover/cancel'],
  features: ['usage', 'compute_budget', 'faqs', 'events', 'rating_summary', 'asset_subtype', 'catalog_detail', 'adaptive_elements', 'concurrency_gate', 'job_time_limit', 'product_benefits', 'history', 'background_color', 'offer_season', 'item_videos', 'people', 'page_dedup', 'gallery_subtypes', 'offer_items', 'faq_markup', 'business_category', 'catalog_options', 'buy_book_links', 'asset_ranking', 'secondary_color', 'tagline', 'offer_terms', 'cta_detail', 'selling_reasons', 'meta_summary', 'filename_kinds'],
  fields: {
    BusinessProfile: ['faqs', 'events', 'rating_summary', 'brand', 'products', 'services'],
    BrandProfile: ['heading_font', 'body_font', 'heading_weight', 'body_weight', 'heading_style', 'body_style', 'logo_variants'],
    ProductCatalogItem: ['features', 'benefits', 'amount', 'currency', 'availability', 'variants', 'item_url', 'image_urls'],
    ServiceCatalogItem: ['benefits', 'amount', 'item_url', 'image_urls'],
    FaqItem: ['question', 'answer', 'source_url'],
    PublishedEvent: ['name', 'start_date', 'source_url'],
    RatingSummary: ['value', 'count', 'source_url'],
    DiscoveredAsset: ['subtype', 'width', 'height', 'aspect_ratio', 'source_page', 'extraction_method'],
  },
  /** Asked for but not in the worker yet. Reported as a warning, not a failure, so a known gap is never hidden or blocking. None right now. */
  knownGaps: {},
};

const row = (status, name, detail = '') => ({ status, name, detail });

export function checkHealth(h, expectSha) {
  const rows = [];
  if (h?.status !== 'ok') return [row('FAIL', '/health answers ok', JSON.stringify(h).slice(0, 120))];
  rows.push(row('PASS', '/health answers ok', `version ${h.version ?? 'unknown (old build)'}`));
  if (!h.version) rows.push(row('FAIL', 'build version reported', 'no `version` field: this is the old worker, redeploy it'));
  else rows.push(row('PASS', 'build version reported', `${h.version}, built ${h.built_at ?? 'time unknown'}`));
  const missing = EXPECTED.features.filter((f) => !(h.features ?? []).includes(f));
  rows.push(missing.length ? row('FAIL', 'worker lists every new feature', `missing: ${missing.join(', ')}`) : row('PASS', 'worker lists every new feature'));
  if (expectSha) {
    const sha = String(h.build_sha ?? '');
    rows.push(sha && (sha.startsWith(expectSha) || expectSha.startsWith(sha))
      ? row('PASS', 'running build is the expected commit', sha.slice(0, 12))
      : row('FAIL', 'running build is the expected commit', `running ${sha ? sha.slice(0, 12) : 'no commit recorded'}, expected ${expectSha.slice(0, 12)}`));
  } else rows.push(row('SKIP', 'running build is the expected commit', 'pass --expect-sha <commit> to check'));
  return rows;
}

export function checkSpec(spec) {
  const rows = [];
  const paths = Object.keys(spec?.paths ?? {});
  const noPath = EXPECTED.paths.filter((p) => !paths.includes(p));
  rows.push(noPath.length ? row('FAIL', 'all routes are published', `missing: ${noPath.join(', ')}`) : row('PASS', 'all routes are published', paths.join(' ')));
  const schemas = spec?.components?.schemas ?? {};
  for (const [name, fields] of Object.entries(EXPECTED.fields)) {
    const have = Object.keys(schemas[name]?.properties ?? {});
    const miss = fields.filter((f) => !have.includes(f));
    rows.push(miss.length ? row('FAIL', `${name} has its new fields`, `missing: ${miss.join(', ')}`) : row('PASS', `${name} has its new fields`));
  }
  for (const [name, fields] of Object.entries(EXPECTED.knownGaps)) {
    const have = Object.keys(schemas[name]?.properties ?? {});
    for (const f of fields) rows.push(have.includes(f) ? row('PASS', `${name}.${f}`) : row('WARN', `${name}.${f}`, 'asked for, not in the worker yet (known gap)'));
  }
  return rows;
}

/** What a finished discovery really returned, counted from the answer itself. */
export function summarizeResult(result) {
  const p = result?.business_profile ?? {};
  const brand = p.brand ?? {};
  const assets = result?.discovered_assets ?? [];
  const withProvenance = assets.filter((a) => a.source_page || a.source_url).length;
  return {
    pages_crawled: result?.pages_crawled ?? 0,
    assets: assets.length,
    assets_with_source: withProvenance,
    products: (p.products ?? []).length,
    services: (p.services ?? []).length,
    faqs: (p.faqs ?? []).length,
    events: (p.events ?? []).length,
    rating: p.rating_summary ? `${p.rating_summary.value} from ${p.rating_summary.count ?? '?'}` : null,
    heading_font: brand.heading_font ?? null,
    heading_weight: brand.heading_weight ?? null,
    heading_style: brand.heading_style ?? null,
    body_font: brand.body_font ?? null,
    body_weight: brand.body_weight ?? null,
    body_style: brand.body_style ?? null,
    duration_ms: result?.duration_ms ?? null,
    compute_estimate_cents: result?.compute_estimate_cents ?? null,
    cache_hit: Boolean(result?.cache_hit),
  };
}

const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; };
const flag = (name) => process.argv.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const base = (arg('--url') || process.env.BEAM_DISCOVERY_URL || '').replace(/\/$/, '');
  if (!/^https:\/\//.test(base)) { console.error('Give the worker address: --url https://<worker>.app.beam.cloud (or set BEAM_DISCOVERY_URL).'); process.exit(2); }
  const secret = process.env.BEAM_DISCOVERY_SECRET || '';
  const auth = secret ? { 'x-internal-service-token': secret } : {};
  const get = async (path, headers = {}) => { const r = await fetch(base + path, { headers, signal: AbortSignal.timeout(30_000) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const rows = [];

  const health = await get('/health');
  rows.push(...checkHealth(health.body, arg('--expect-sha')));
  const spec = await get('/openapi.json');
  rows.push(...checkSpec(spec.body));

  const noToken = await get('/usage');
  rows.push(noToken.status === 401 ? row('PASS', '/usage refuses a caller with no token') : row('FAIL', '/usage refuses a caller with no token', `answered ${noToken.status}`));
  if (!secret) {
    rows.push(row('SKIP', '/usage with the secret', 'set BEAM_DISCOVERY_SECRET to check usage, budget and discovery'));
  } else {
    const usage = await get('/usage', auth);
    rows.push(usage.status === 200 ? row('PASS', '/usage with the secret', `active ${usage.body.active_jobs}/${usage.body.max_concurrent_jobs}, job limit ${usage.body.max_job_seconds}s, budget exhausted: ${usage.body.budget_exhausted}`) : row('FAIL', '/usage with the secret', `answered ${usage.status}`));

    const site = arg('--discover');
    if (site) {
      const depth = arg('--depth') || 'quick';
      const started = Date.now();
      const post = await fetch(base + '/discover', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ website_url: site, depth, cache_reuse: false }), signal: AbortSignal.timeout(60_000) });
      const first = await post.json().catch(() => null);
      if (post.status !== 200 || !first?.job_id) rows.push(row('FAIL', `/discover (${depth}) starts`, `answered ${post.status}: ${JSON.stringify(first).slice(0, 140)}`));
      else {
        rows.push(row('PASS', `/discover (${depth}) starts`, `job ${first.job_id}`));
        if (flag('--cancel')) {
          await sleep(3000);
          const c = await fetch(base + '/discover/cancel', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ job_id: first.job_id }) });
          await sleep(2000);
          const s = await get(`/discover/status?job_id=${encodeURIComponent(first.job_id)}`, auth);
          rows.push(c.status === 200 && ['cancelled', 'error'].includes(s.body?.status) ? row('PASS', 'cancel stops the job', `status ${s.body.status}`) : row('FAIL', 'cancel stops the job', `cancel ${c.status}, status ${s.body?.status}`));
        } else {
          let last = first, limit = Number(arg('--timeout') || 240) * 1000;
          while (Date.now() - started < limit && !['complete', 'error', 'cancelled'].includes(last?.status)) {
            await sleep(4000);
            last = (await get(`/discover/status?job_id=${encodeURIComponent(first.job_id)}`, auth)).body;
          }
          if (last?.status !== 'complete') rows.push(row('FAIL', 'discovery finishes', `status ${last?.status ?? 'unknown'} after ${Math.round((Date.now() - started) / 1000)}s`));
          else {
            const sum = summarizeResult(last.result);
            rows.push(row('PASS', 'discovery finishes', `${Math.round((Date.now() - started) / 1000)}s, ${sum.pages_crawled} pages, ${sum.assets} assets`));
            rows.push(sum.assets === 0 || sum.assets_with_source === sum.assets ? row('PASS', 'every asset names its source page') : row('FAIL', 'every asset names its source page', `${sum.assets - sum.assets_with_source} without`));
            console.log('\nWhat this site returned (counts from the answer itself, not a benchmark):');
            console.log(JSON.stringify(sum, null, 2));
          }
        }
      }
    }
  }

  const icon = { PASS: 'PASS', FAIL: 'FAIL', WARN: 'WARN', SKIP: 'SKIP' };
  console.log(`\nWorker check for ${base}\n`);
  for (const r of rows) console.log(`${icon[r.status]}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  const fails = rows.filter((r) => r.status === 'FAIL').length;
  console.log(`\n${rows.filter((r) => r.status === 'PASS').length} passed, ${fails} failed, ${rows.filter((r) => r.status === 'WARN').length} warnings, ${rows.filter((r) => r.status === 'SKIP').length} skipped.`);
  process.exit(fails ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(2); });
