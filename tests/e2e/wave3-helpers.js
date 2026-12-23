// tests/e2e/wave3-helpers.js
// Wave 3 (Scrapling / visual sync / variables) helpers: a local fixture website read by the REAL Scrapling library, the discovery endpoints
// answered with what Scrapling read (the deployed Beam worker is not started; every other part of the app is real), and the modal steps.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { startFixtureSite } from '../../scripts/speech-live/scrapling/fixtureSite.mjs';

const execFileA = promisify(execFile);
export const PY = process.env.SCRAPLING_PY || '/tmp/claude-0/s/371114032132/scratchpad/scrvenv/bin/python';

/** Reads `<base>/<id>/` with Scrapling and returns the worker-shaped profile. */
export async function scrapeWithScrapling(base, id) {
  const { stdout } = await execFileA(PY, [path.join(process.cwd(), 'scripts/speech-live/scrapling/extract.py'), `${base}/${id}/`], { encoding: 'utf8', env: { ...process.env, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' }, timeout: 60000 });
  return JSON.parse(stdout);
}

export const assetsFromProfile = (p) => [
  ...(p.brand?.logo_variants?.length ? [{ id: 'a-logo', sourceUrl: p.brand.logo_variants[0], previewUrl: p.brand.logo_variants[0], sourceType: 'WEBSITE', category: 'logo', confidence: 0.9, qualityScore: 0.9, relevanceScore: 0.9, selected: false, recommended: true, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: p.about_source_url, extractionMethod: 'jsonld' }] : []),
  ...(p.products || []).map((x, i) => ({ id: `a-prod-${i}`, sourceUrl: x.image_url, previewUrl: x.image_url, sourceType: 'WEBSITE', category: 'product', confidence: 0.9, qualityScore: 0.9, relevanceScore: 0.9, selected: false, recommended: true, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: x.source_url, relatedName: x.name, relatedKind: 'product', extractionMethod: 'jsonld' })),
  ...(p.services || []).map((x, i) => ({ id: `a-svc-${i}`, sourceUrl: x.image_url, previewUrl: x.image_url, sourceType: 'WEBSITE', category: 'service', confidence: 0.9, qualityScore: 0.9, relevanceScore: 0.9, selected: false, recommended: true, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: x.source_url, relatedName: x.name, relatedKind: 'service', extractionMethod: 'jsonld' })),
];

/**
 * Answers the app's discovery and site-shot endpoints for the fixture sites. `profiles` maps a site address to what Scrapling read there.
 * Returns `calls` (what the app asked for) so a check can prove which business each request was for.
 */
export async function routeBackend(context, { base, profiles, shots }) {
  const calls = { discover: [], status: [], shot: [] };
  await context.route('**/api/personalization/research-business', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    calls.research = calls.research || []; calls.research.push(body.websiteUrl);
    const id = /\/(acme|bright)\//.exec(body.websiteUrl || '')?.[1];
    const p = profiles[id];
    if (!p) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'unknown site' }) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ research: { canonicalUrl: body.websiteUrl, finalUrl: body.websiteUrl, reachable: true, statusCode: 200, title: p.name, description: p.about_text, logoUrl: p.brand?.logo_variants?.[0], socialLinks: {}, jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: p.phone ? [p.phone.value] : [], emails: p.email ? [p.email.value] : [], addresses: p.address ? [p.address] : [] }, brandColors: { primary: p.brand?.primary_color } } }) });
  });
  await context.route('**/api/personalization/enrich-business', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not run' }) }));
  await context.route('**/api/personalization/discover-assets', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    calls.discover.push(body.websiteUrl);
    const id = /\/(acme|bright)\//.exec(body.websiteUrl || '')?.[1];
    if (!id) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'unknown site' }) });
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ jobId: `job-${id}`, status: 'processing', discoveredAssets: [] }) });
  });
  await context.route('**/api/personalization/discover-assets/status**', async (route) => {
    const job = new URL(route.request().url()).searchParams.get('jobId') || '';
    calls.status.push(job);
    const id = job.replace('job-', '');
    const p = profiles[id];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'complete', pagesCrawled: 1, result: { providerUsed: 'scrapling', discoveredAssets: assetsFromProfile(p), businessProfile: p } }) });
  });
  await context.route('**/api/outreach/site-shot', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    calls.shot.push(body.url);
    const id = /(acme|bright)/.exec(body.url || '')?.[1];
    if (!id || !shots[id]) return route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'no screenshot' }) });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: body.url, imageUrl: `${base}/${id}/shot.png`, logoUrl: null, cached: false }) });
  });
  return calls;
}

export async function openModalStep1(page, APP) {
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    if (await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false)) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
}

export { startFixtureSite, fs };
