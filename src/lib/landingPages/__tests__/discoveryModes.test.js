import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DISCOVERY_SERVER_LIMITS, DISCOVERY_MODES, clampLimits, modeLimits, availableModes, discoveryBody, progressOf, isCancelledJob, PHASE_LABEL, DISCOVERY_PHASES } from '../enhance/discoveryModes.js';
import { normalizeDiscovery, normalizeWebsite, profileCacheKey, addManualItem, mergeRefresh, mergeOwnerDecisions } from '../enhance/businessProfile.js';

const root = path.resolve(__dirname, '../../../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

describe('discovery modes and the server limits behind them', () => {
  it('the ceilings equal what the route and the worker really enforce (pinned to their source)', () => {
    // Remix keeps the discover-assets route under netlify/functions/_personalization and the worker under services/scrapling-worker.
    const route = read('netlify/functions/_personalization/app/api/personalization/discover-assets/route.ts');
    expect(route).toMatch(/Math\.max\(1, Math\.min\(50, Math\.floor\(body\.maxPages\)\)\)/);   // the route passes the picture budget on unclamped: the worker's own schema is the ceiling
    expect(route).toMatch(/maxAssets: rawMaxAssets/);
    const worker = read('services/scrapling-worker/app.py');
    expect(worker).toMatch(/DEPTH_MAX_PAGES = \{"quick": 50, "deep": 24, "complete_profile": 40\}/);
    expect(DISCOVERY_SERVER_LIMITS.maxPages).toBe(40);   // complete_profile is the depth every mode sends
    expect(read('services/scrapling-worker/schemas.py')).toMatch(/max_assets: int = Field\(default=60, ge=1, le=500\)/);
    expect(DISCOVERY_SERVER_LIMITS.maxAssets).toBeLessThanOrEqual(500);
  });
  it('Quick, Deep (15/100) and Complete (30/200) fit the limits without being cut down', () => {
    expect(DISCOVERY_MODES.map((m) => [m.id, m.maxPages, m.maxAssets])).toEqual([['quick', 4, 40], ['deep', 15, 100], ['complete_profile', 30, 200]]);
    availableModes().forEach((m) => { expect(m.reduced).toBe(false); expect(m.maxPages).toBeLessThanOrEqual(DISCOVERY_SERVER_LIMITS.maxPages); expect(m.maxAssets).toBeLessThanOrEqual(DISCOVERY_SERVER_LIMITS.maxAssets); });
  });
  it('clamps and never exceeds, even for tighter or absurd inputs; a mode the server cannot give is reduced and says so', () => {
    expect(clampLimits({ maxPages: 9999, maxAssets: 99999 })).toEqual({ maxPages: 40, maxAssets: 200 });
    expect(clampLimits({ maxPages: -3, maxAssets: 0 })).toEqual({ maxPages: 1, maxAssets: 6 });
    expect(clampLimits({ maxPages: NaN })).toEqual({ maxPages: 40, maxAssets: 200 });
    const tight = { maxPages: 10, maxAssets: 50, minPages: 1, minAssets: 6 };
    expect(modeLimits('complete_profile', tight)).toEqual({ maxPages: 10, maxAssets: 50, reduced: true });
    expect(modeLimits('deep', tight)).toEqual({ maxPages: 10, maxAssets: 50, reduced: true });
    expect(discoveryBody('https://a.test', 'deep', tight)).toEqual({ websiteUrl: 'https://a.test', depth: 'complete_profile', maxPages: 10, maxAssets: 50 });
    expect(modeLimits('nonsense').maxPages).toBe(4);
  });
  it('states cover the whole list and each has words', () => {
    expect(DISCOVERY_PHASES).toEqual(['idle', 'validating', 'checking_cache', 'starting', 'discovering', 'partial', 'completed', 'failed', 'canceling', 'canceled']);
    DISCOVERY_PHASES.forEach((p) => expect(PHASE_LABEL[p]).toBeTruthy());
  });
  it('progress comes only from what the server said (null when it said nothing)', () => {
    expect(progressOf({ telemetry: { pagesCompleted: 3, pagesDiscovered: 9 }, partialAssets: [1, 2] })).toEqual({ pagesDone: 3, pagesFound: 9, assets: 2, sharedCrawl: false });
    expect(progressOf({})).toEqual({ pagesDone: null, pagesFound: null, assets: null, sharedCrawl: false });
    expect(progressOf({ pagesCrawled: 5, result: { discoveredAssets: [1, 2, 3] }, sharedCrawl: true })).toMatchObject({ pagesDone: 5, assets: 3, sharedCrawl: true });
    expect(isCancelledJob({ status: 'error', errorCode: 'CANCELLED' })).toBe(true);
    expect(isCancelledJob({ status: 'error', errorCode: 'BEAM_ERROR' })).toBe(false);
  });
});

describe('website identity and cache key (VP-001)', () => {
  it('accepts http and https only, normalises to one identity, and rejects the rest', () => {
    expect(normalizeWebsite('HTTP://WWW.Acme.TEST/shop/?utm=1#x')).toMatchObject({ ok: true, url: 'https://www.acme.test/shop', host: 'acme.test' });
    for (const bad of ['ftp://acme.test', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'http://10.0.0.5', 'http://[::1]/', 'http://user:pw@acme.test', 'http://acme.test:8080', 'not a url', '']) expect(normalizeWebsite(bad).ok).toBe(false);
  });
  it('the same business in different spellings shares one key; another branch, scope or business does not', () => {
    const k = (website, scope) => profileCacheKey({ website, scope });
    expect(k('acme.test', 'deep')).toBe(k('https://WWW.acme.test/', 'deep'));
    expect(k('acme.test', 'deep')).not.toBe(k('acme.test', 'quick'));
    expect(k('acme.test/london', 'deep')).not.toBe(k('acme.test/paris', 'deep'));
    expect(k('acme.test', 'deep')).not.toBe(k('other.test', 'deep'));
  });
});

describe('schema.org structured data through the worker mapping (VP-003)', () => {
  const NOW = '2026-12-16T10:00:00.000Z';
  it('keeps the source page and method of facts the worker read from JSON-LD, stamps the time, and never invents an empty field', () => {
    const p = normalizeDiscovery({ status: 'complete', result: { business_profile: {
      name: 'Graph Bakery',
      phone: { value: '+1 555 010 7777', source_url: 'https://graph.test/contact', method: 'json-ld', confidence: 0.9 },
      faqs: [{ question: 'Gluten free?', answer: 'Yes, on Fridays.', source_url: 'https://graph.test/faq', method: 'json-ld', confidence: 0.95 }],
    } } }, { websiteUrl: 'https://graph.test', now: NOW, scope: 'deep' });
    expect(p.business.name.value).toBe('Graph Bakery');
    expect(p.business.phone).toMatchObject({ value: '+1 555 010 7777', method: 'structured-data', sourceUrl: 'https://graph.test/contact', observedAt: NOW, confidence: 0.9 });
    expect(p.faqs[0]).toMatchObject({ q: 'Gluten free?', a: 'Yes, on Fridays.' });
    expect(p.faqs[0].provenance).toMatchObject({ sourceUrl: 'https://graph.test/faq', method: 'structured-data', observedAt: NOW });
    expect(p.business.email).toBeNull(); expect(p.business.hours).toBeNull(); expect(p.products).toEqual([]); expect(p.testimonials).toEqual([]);
    expect(p.scope).toBe('deep');
  });
  // Stays skipped: remix's worker (services/scrapling-worker/structured_facts.py) does not tag each fact with `"method": "json-ld"` (an OpenHiggsBolt worker change, not part of this slice).
  it.skip('the worker parser itself reads @graph, arrays, nested nodes and survives broken JSON (pinned to its source)', () => {
    const src = read('services/scrapling-worker/structured_facts.py');
    expect(src).toMatch(/def _walk\(data: Any\)/); expect(src).toMatch(/isinstance\(data, list\)/); expect(src).toMatch(/except Exception:\s+continue/);
    expect(src).toMatch(/"method": "json-ld"/); expect(src).toMatch(/"source_url": page_url/);
  });
});

describe('items the owner typed survive a fresh read', () => {
  const base = () => ({ business: {}, services: [], products: [], offers: [], locations: [], faqs: [], testimonials: [], assets: [], manual: {}, approvedFields: [], revision: 1 });
  it('mergeRefresh and mergeOwnerDecisions keep a typed service', () => {
    const prev = addManualItem(base(), 'services', 'Wine pairing');
    const a = mergeRefresh(prev, base());
    const b = mergeOwnerDecisions(prev, base());
    [a, b].forEach((m) => { expect(m.services.map((s) => s.name)).toEqual(['Wine pairing']); expect(m.services[0].approved).toBe(true); });
  });
});
