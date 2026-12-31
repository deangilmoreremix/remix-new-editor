// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { prepareVariants, readinessReport, assignVideos, createBatch, nextChunk, markRunning, markDone, markFailed, cancelBatch, resumeBatch, retryFailed, counts, saveBatch, loadBatch, clearBatches, campaignCsv, MAX_BATCH, businessKey, profileFromCustomer, profilesByBusinessKey } from '../enhance/campaign.js';
import { responsiveImage, imageAttrs, videoPreload, observeNear, fitWithin, outputType, optimiseImage, probeAsset, probeAll, measureDiagnostics, compareDiagnostics } from '../enhance/performance.js';
import { compareRevisions, nextAutosaveState, retryDelay, statusText, saveRecovery, loadRecovery, clearAllRecovery, recoveryKey, makeVersion, pruneVersions, isNewVersion } from '../enhance/drafts.js';

// remix's src/test/setup.js replaces localStorage with a vi.fn mock whose keys are not the stored keys; the ported drafts/campaign code
// enumerates Object.keys(storage) like a real Storage, so use a Storage-like store with enumerable stored keys and hidden methods.
const localStorage = (() => {
  const s = {};
  const def = (k, f) => Object.defineProperty(s, k, { value: f, enumerable: false });
  def('getItem', (k) => (Object.prototype.hasOwnProperty.call(s, k) ? s[k] : null));
  def('setItem', (k, v) => { s[k] = String(v); });
  def('removeItem', (k) => { delete s[k]; });
  def('clear', () => { Object.keys(s).forEach((k) => delete s[k]); });
  return s;
})();

const contacts = [
  { id: 'c1', fields: { firstname: 'Joe', company: "Joe's Pizza", email: 'joe@x.co' } },
  { id: 'c2', fields: { firstname: 'Sam', company: 'Sam Autos', email: 'sam@x.co' } },
  { id: 'c3', fields: { firstname: '=HYPERLINK("x")', company: '@evil', email: 'z@x.co' } },
];
const profile = { revision: 3, business: { name: { value: "Joe's Pizza" } }, brand: { logoId: 'l' }, services: [{ name: 'Catering', description: 'x', approved: true }, { name: 'Hidden', approved: false }], products: [], assets: [{ id: 'l', url: 'https://c/logo.png', type: 'image', isSiteLogo: true, approved: true, rights: 'owned' }, { id: 'p', url: 'https://c/pizza.jpg', type: 'image', category: 'product', approved: true, rights: 'owned' }, { id: 'q', url: 'https://c/other.jpg', type: 'image', approved: true, rights: 'unreviewed' }] };

describe('campaign preparation (VP-056, 115..120)', () => {
  const items = prepareVariants(contacts, { [businessKey(contacts[0])]: profile });
  it('prepares one variant per contact from that contact\'s own profile; others are flagged, never borrowed', () => {
    expect(items[0]).toMatchObject({ status: 'ready', profileRevision: 3 });
    expect(items[0].variant).toMatchObject({ heroImage: 'https://c/pizza.jpg', logo: 'https://c/logo.png' });
    expect(items[0].variant.services.map((s) => s.name)).toEqual(['Catering']);    // unapproved service never included
    expect(JSON.stringify(items[0])).not.toMatch(/other\.jpg/);                    // unreviewed rights never used
    expect(items[1]).toMatchObject({ status: 'needs-attention' }); expect(items[1].warnings[0]).toMatch(/No business profile/);
    expect(JSON.stringify(items[1].variant)).not.toMatch(/pizza/i);
  });
  it('bounds the batch size', () => {
    expect(prepareVariants(Array.from({ length: 500 }, (_, i) => ({ id: `c${i}`, fields: { company: 'A' } })), {})).toHaveLength(MAX_BATCH);
  });
  it('readiness report measures completeness only', () => {
    const r = readinessReport(items);
    expect(r).toMatchObject({ total: 3, ready: 1, needsAttention: 2 }); expect(r.missing['hero picture or video']).toBe(2); expect(r.note).toMatch(/nothing about whether/);
  });
  it('assigns videos by explicit business key and rejects mismatches', () => {
    const videos = [{ id: 'v1', url: 'https://c/joe.mp4', businessKey: businessKey(contacts[0]) }, { id: 'v9', url: 'https://c/none.mp4', businessKey: 'nobody' }];
    const r = assignVideos(contacts, videos);
    expect(r.assigned).toEqual({ c1: 'https://c/joe.mp4' }); expect(r.rejected).toEqual([{ videoId: 'v9', reason: expect.stringMatching(/No contact/) }]);
    expect(assignVideos(contacts, videos, { c2: 'v1' }).assigned.c2).toBe('https://c/joe.mp4');     // explicit manual override
    expect(assignVideos(contacts, videos, { c2: 'nope' }).rejected[0].contactId).toBe('c2');
  });
  it('library videos (no business key) are manual-only: never matched by company, never to a blank company, no noise (VP-118)', () => {
    const blank = { id: 'c9', fields: { firstname: 'Ann', company: '', email: 'a@x.co' } };
    const lib = [{ id: 'lib-0', url: 'https://c/lib.mp4', businessKey: '', label: 'My video' }];
    const r = assignVideos([...contacts, blank], lib);
    expect(r.assigned).toEqual({}); expect(r.rejected).toEqual([]);
    expect(assignVideos([...contacts, blank], lib, { c2: 'lib-0' }).assigned).toEqual({ c2: 'https://c/lib.mp4' });
    expect(assignVideos([...contacts, blank], lib, { c9: 'lib-0' }).assigned.c9).toBe('https://c/lib.mp4');
  });
  it('shows a reason when an auto-matched or chosen video is not https', () => {
    const insecure = [{ id: 'v1', url: 'http://c/joe.mp4', businessKey: businessKey(contacts[0]) }];
    const r = assignVideos(contacts, insecure);
    expect(r.assigned).toEqual({});
    expect(r.rejected).toEqual([{ contactId: 'c1', videoId: 'v1', reason: 'the video link is not secure (https)' }]);
    expect(assignVideos(contacts, insecure, { c2: 'v1' }).rejected).toContainEqual({ contactId: 'c2', reason: 'the video link is not secure (https)' });
  });
});

describe('durable batch (VP-121..123)', () => {
  const base = () => createBatch({ id: 'b1', pageId: 'p1', ownerId: 'u1', itemIds: ['a', 'b', 'c', 'd'], now: 1 });
  it('runs in chunks with real counts; reload resumes where it stopped', () => {
    let b = base(); expect(counts(b)).toMatchObject({ total: 4, queued: 4 });
    const ids = nextChunk(b, 2); b = markRunning(b, ids); expect(counts(b)).toMatchObject({ running: 2, queued: 2 });
    b = markDone(b, 'a'); expect(counts(b).done).toBe(1);
    const reloaded = JSON.parse(JSON.stringify(b));                               // a closed tab leaves 'b' running
    const resumed = resumeBatch(reloaded);
    expect(resumed.items.find((i) => i.id === 'b').status).toBe('queued'); expect(resumed.items.find((i) => i.id === 'a').status).toBe('done');
  });
  it('cancel keeps finished work; resume continues; completes when nothing is left', () => {
    let b = markDone(markRunning(base(), ['a']), 'a');
    b = cancelBatch(b); expect(b.state).toBe('cancelled'); expect(counts(b)).toMatchObject({ done: 1, cancelled: 3 }); expect(nextChunk(b, 5)).toEqual([]);
    b = resumeBatch(b); expect(b.state).toBe('running'); expect(nextChunk(b, 9)).toEqual(['b', 'c', 'd']);
    ['b', 'c', 'd'].forEach((id) => { b = markDone(markRunning(b, [id]), id); }); expect(b.state).toBe('complete');
  });
  it('retries only failed items, a bounded number of times, leaving done items untouched', () => {
    let b = base();
    b = markDone(markRunning(b, ['a']), 'a'); b = markFailed(markRunning(b, ['b']), 'b', 'boom'.repeat(100));
    expect(b.items[1].error.length).toBeLessThanOrEqual(160);
    b = retryFailed(b); expect(b.items.map((i) => i.status)).toEqual(['done', 'queued', 'queued', 'queued']); expect(b.items[0].attempts).toBe(1);
    b = markFailed(markRunning(b, ['b']), 'b', 'x'); b = markFailed(markRunning(retryFailed(b), ['b']), 'b', 'x');
    expect(retryFailed(b, 3).items[1].status).toBe('failed');                      // out of attempts
  });
  it('persists per owner and ignores another owner\'s batch', () => {
    const store = (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; })();
    saveBatch(store, base());
    expect(loadBatch(store, 'u1', 'p1').id).toBe('b1'); expect(loadBatch(store, 'u2', 'p1')).toBeNull(); expect(loadBatch(store, 'u1', 'p2')).toBeNull();
    const bad = { getItem: () => '{not json', setItem: () => { throw new Error('quota'); } };
    expect(loadBatch(bad, 'u1', 'p1')).toBeNull(); expect(saveBatch(bad, base())).toBe(false);
    localStorage.clear(); saveBatch(localStorage, base()); clearBatches(localStorage, 'u1'); expect(loadBatch(localStorage, 'u1', 'p1')).toBeNull();
  });
});

describe('campaign export (VP-124)', () => {
  const items = prepareVariants(contacts, {});
  it('exports approved links only, neutralises formulas, omits email by default', () => {
    const csv = campaignCsv(items, contacts, 'page1234', 'https://go.example');
    expect(csv.split('\r\n')[0]).toBe('firstname,lastname,company,link,status');
    expect(csv).toContain("'=HYPERLINK"); expect(csv).toContain("'@evil");
    expect(csv).not.toMatch(/@x\.co/); expect(csv).toContain('https://go.example/p/page1234?c=c1');
    expect(campaignCsv(items, contacts, 'page1234', 'https://go.example', { includeEmail: true })).toContain('joe@x.co');
  });
});

describe('images and video loading (VP-125..128)', () => {
  it('responsive images only where the host really resizes', () => {
    const r = responsiveImage('https://images.pexels.com/photos/1/x.jpeg'); expect(r.srcSet).toMatch(/320w/); expect(r.srcSet.split(',')).toHaveLength(6);
    expect(responsiveImage('https://abc.supabase.co/storage/v1/object/public/b/x.png').src).toContain('/render/image/public/');
    expect(responsiveImage('https://other.example/x.jpg')).toEqual({ src: 'https://other.example/x.jpg', srcSet: '', sizes: '' });
    const live = { location: { hostname: 'smartvid.app' } };
    const cdn = responsiveImage('https://upload.wikimedia.org/a/b.jpg', { win: live });
    expect(cdn.src).toBe('/.netlify/images?url=' + encodeURIComponent('https://upload.wikimedia.org/a/b.jpg') + '&w=960&q=80'); expect(cdn.srcSet.split(',')).toHaveLength(6);
    expect(responsiveImage('https://upload.wikimedia.org/a/b.jpg', { win: { location: { hostname: 'localhost' } } }).srcSet).toBe('');
    expect(responsiveImage('https://evil.example/x.jpg', { win: live }).srcSet).toBe('');
    expect(responsiveImage('http://x/y.jpg').src).toBe(''); expect(responsiveImage('nope').src).toBe('');
  });
  it('hero is eager, the rest lazy, with dimensions to avoid layout shift', () => {
    expect(imageAttrs({ index: 0, width: 800, height: 450 })).toEqual({ loading: 'eager', decoding: 'sync', fetchPriority: 'high', width: 800, height: 450 });
    expect(imageAttrs({ index: 3 })).toEqual({ loading: 'lazy', decoding: 'async', fetchPriority: 'auto' });
    expect(videoPreload({ index: 0 })).toBe('metadata'); expect(videoPreload({ index: 2 })).toBe('none'); expect(videoPreload({ index: 2, nearViewport: true })).toBe('metadata');
  });
  it('loads near the viewport, or immediately without IntersectionObserver', () => {
    const cb = vi.fn(); observeNear({}, cb, { win: {} }); expect(cb).toHaveBeenCalledTimes(1);
    let trigger; const disconnect = vi.fn();
    class IO { constructor(f) { trigger = f; } observe() {} disconnect() { disconnect(); } }
    const cb2 = vi.fn(); const stop = observeNear({}, cb2, { win: { IntersectionObserver: IO } });
    expect(cb2).not.toHaveBeenCalled(); trigger([{ isIntersecting: false }]); expect(cb2).not.toHaveBeenCalled(); trigger([{ isIntersecting: true }]); expect(cb2).toHaveBeenCalledTimes(1); stop();
  });
  it('optimisation keeps aspect and alpha, and falls back on CORS', async () => {
    expect(fitWithin(4000, 2000)).toEqual({ width: 2000, height: 1000, scaled: true }); expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600, scaled: false });
    expect(outputType({ type: 'image/png', hasAlpha: true })).toBe('image/png'); expect(outputType({ type: 'image/jpeg' })).toBe('image/jpeg'); expect(outputType({ type: 'image/png', webp: true })).toBe('image/webp');
    expect(await optimiseImage({ type: 'image/jpeg', size: 10 }, { win: {} })).toEqual({ changed: false, reason: 'unsupported' });
    expect((await optimiseImage({}, { win: { createImageBitmap: () => Promise.reject(Object.assign(new Error('The canvas has been tainted'), { name: 'SecurityError' })) } })).reason).toBe('cors');
    const ok = await optimiseImage({ type: 'image/jpeg', size: 1000 }, { win: { createImageBitmap: async () => ({ width: 4000, height: 3000 }) }, doc: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: (cb) => cb({ size: 100 }), toDataURL: () => 'data:image/png' }) } });
    expect(ok).toMatchObject({ changed: true, width: 2000, height: 1500, type: 'image/jpeg' });
  });
});

describe('broken asset detection (VP-132)', () => {
  it('never probes non-https URLs; probes with a bound on concurrency', async () => {
    expect(await probeAsset('http://x/y.jpg')).toEqual({ ok: false, status: 'blocked' }); expect(await probeAsset('javascript:1')).toEqual({ ok: false, status: 'blocked' });
    let inflight = 0; let peak = 0;
    const probe = async (u) => { inflight += 1; peak = Math.max(peak, inflight); await new Promise((r) => setTimeout(r, 2)); inflight -= 1; return { ok: !/bad/.test(u), status: /bad/.test(u) ? 'broken' : 'ok' }; };
    const res = await probeAll(Array.from({ length: 10 }, (_, i) => ({ url: `https://x/${i === 3 ? 'bad' : i}.jpg`, type: 'image' })), { limit: 3, probe });
    expect(peak).toBeLessThanOrEqual(3); expect(res['https://x/bad.jpg'].status).toBe('broken'); expect(Object.keys(res)).toHaveLength(10);
  });
  it('times out an asset that never answers', async () => {
    const r = await probeAsset('https://x/slow.jpg', { timeoutMs: 20, doc: { createElement: () => ({}) } });
    expect(['timeout', 'broken']).toContain(r.status); expect(r.ok).toBe(false);
  });
});

describe('diagnostics (VP-130)', () => {
  it('reports only what the browser measured and says what it could not', () => {
    expect(measureDiagnostics({}).supported).toBe(false);
    const win = { performance: { getEntriesByType: (t) => ({ navigation: [{ domContentLoadedEventEnd: 800.4, loadEventEnd: 1500.2, responseStart: 120 }], paint: [{ name: 'first-contentful-paint', startTime: 600.6 }], resource: [{ initiatorType: 'img', name: 'https://a/x.jpg', transferSize: 1000 }, { initiatorType: 'video', name: 'https://a/v.mp4', transferSize: 0 }], 'largest-contentful-paint': [], 'layout-shift': [] }[t] || []) } };
    const d = measureDiagnostics(win);
    expect(d).toMatchObject({ supported: true, navigation: { load: 1500 }, paint: { 'first-contentful-paint': 601 }, lcp: null, cls: null, resources: { count: 2, images: 1, videos: 1, bytes: 1000 } });
    expect(d.limitations.join(' ')).toMatch(/Largest-paint/);
    expect(compareDiagnostics(d, { ...d, navigation: { load: 1200 } }).load).toEqual({ before: 1500, after: 1200, delta: -300 });
    expect(compareDiagnostics(d, {}).lcp.delta).toBeNull();
  });
});

describe('autosave, recovery, versions (VP-035, 036, 131)', () => {
  it('status machine: edit -> save -> saved; failure retries with backoff; conflict is explicit', () => {
    let s = nextAutosaveState(undefined, { type: 'edit', at: 1 }); expect(statusText(s)).toBe('Unsaved changes');
    s = nextAutosaveState(s, { type: 'start' }); expect(s.status).toBe('saving');
    s = nextAutosaveState(s, { type: 'failed', error: 'offline' }); expect(s).toMatchObject({ status: 'error', attempts: 1 });
    s = nextAutosaveState(s, { type: 'start' }); s = nextAutosaveState(s, { type: 'failed' }); expect(s.attempts).toBe(2);
    expect([retryDelay(1), retryDelay(2), retryDelay(3), retryDelay(20)]).toEqual([2000, 4000, 8000, 60000]);
    s = nextAutosaveState(s, { type: 'saved', at: 9 }); expect(statusText(s)).toBe('Draft saved');
    expect(statusText(nextAutosaveState(s, { type: 'conflict' }))).toMatch(/changed somewhere else/); expect(nextAutosaveState(s, { type: 'nonsense' })).toBe(s);
  });
  it('detects a newer server revision (second tab)', () => {
    expect(compareRevisions({ baseUpdatedAt: '2026-12-01T00:00:00Z', serverUpdatedAt: '2026-12-02T00:00:00Z' })).toBe('conflict');
    expect(compareRevisions({ baseUpdatedAt: '2026-12-02T00:00:00Z', serverUpdatedAt: '2026-12-02T00:00:00Z' })).toBe('current');
    expect(compareRevisions({ baseUpdatedAt: '', serverUpdatedAt: '2026-12-02T00:00:00Z' })).toBe('conflict'); expect(compareRevisions({})).toBe('unknown');
  });
  it('recovers a crashed draft for the same user and page only, and clears at sign-out', () => {
    localStorage.clear(); const puck = { content: [{ type: 'Hero', props: { id: 'h', headline: 'Draft' } }], root: { props: {} } };
    expect(saveRecovery(localStorage, { userId: 'u1', pageId: 'p1', puck, title: 'T', baseUpdatedAt: '2026-12-01T00:00:00Z' })).toBe(true);
    const server = { content: [{ type: 'Hero', props: { id: 'h', headline: 'Saved' } }], root: { props: {} } };
    expect(loadRecovery(localStorage, { userId: 'u1', pageId: 'p1', serverUpdatedAt: '2026-12-03T00:00:00Z', serverPuck: server })).toMatchObject({ title: 'T', serverIsNewer: true });
    expect(loadRecovery(localStorage, { userId: 'u2', pageId: 'p1', serverPuck: server })).toBeNull(); expect(loadRecovery(localStorage, { userId: 'u1', pageId: 'p1', serverPuck: puck })).toBeNull();
    localStorage.setItem(recoveryKey('u1', 'p9'), 'garbage'); expect(loadRecovery(localStorage, { userId: 'u1', pageId: 'p9', serverPuck: server })).toBeNull();
    localStorage.setItem('other', 'keep'); clearAllRecovery(localStorage, 'u1');
    expect(loadRecovery(localStorage, { userId: 'u1', pageId: 'p1', serverPuck: server })).toBeNull(); expect(localStorage.getItem('other')).toBe('keep');
    expect(saveRecovery(localStorage, { userId: 'u1', pageId: 'p1', puck: { content: ['x'.repeat(300000)] }, title: 'T' })).toBe(false);
  });
  it('versions are bounded, newest first, and skip no-op saves', () => {
    const vs = Array.from({ length: 30 }, (_, i) => ({ at: new Date(2026, 0, i + 1).toISOString(), puck: { n: i } }));
    expect(pruneVersions(vs)).toHaveLength(20); expect(pruneVersions(vs)[0].puck.n).toBe(29);
    expect(isNewVersion(pruneVersions(vs), { n: 29 })).toBe(false); expect(isNewVersion(pruneVersions(vs), { n: 1 })).toBe(true); expect(isNewVersion([], {})).toBe(true);
    expect(makeVersion({ puck: null })).toBeNull(); expect(makeVersion({ puck: { a: 1 }, title: 'x', label: 'before publish' })).toMatchObject({ label: 'before publish' });
  });
});

describe('bulk personalized pages from saved business profiles (Task 09)', () => {
  const cust = (name, extra = {}) => ({
    id: name, label: name, tokens: { company: name }, business: { name, offer: '', description: '' },
    brand: { accent: '#0b7285', logoUrl: `https://img.test/${name}-logo.png` }, image: `https://img.test/${name}.png`,
    profile: {
      slogan: `${name} slogan`,
      products: [{ name: `${name} loaf`, price: '$5', image: `https://img.test/${name}-loaf.png`, source: 'https://x.test/p' }],
      services: [{ name: `${name} catering`, source: 'https://x.test/s' }],
      offers: [{ text: `${name} 10% off`, validUntil: '2999-01-01' }, { text: 'old offer', validUntil: '2001-01-01' }],
      ctas: [{ url: `https://calendly.com/${name.toLowerCase()}/30`, text: 'Book' }, { url: `https://buy.stripe.com/${name.toLowerCase()}`, text: 'Buy' }, { url: 'https://evil.test/pay', text: 'Pay' }],
    }, ...extra,
  });
  const contacts = ['Acme', 'Beta'].map((n, i) => ({ id: `c${i}`, fields: { firstname: 'Ann', company: n } }));
  const profiles = profilesByBusinessKey([cust('Acme'), cust('Beta')]);

  it('fills name, logo, colour, picture, products, services, subheading and a live offer from that business only', () => {
    const [a, b] = prepareVariants(contacts, profiles);
    expect(a.status).toBe('ready');
    expect(a.variant).toMatchObject({ headline: expect.stringContaining('Acme'), logo: 'https://img.test/Acme-logo.png', accent: '#0b7285', heroImage: 'https://img.test/Acme.png', subhead: 'Acme slogan', offer: { name: 'Acme 10% off' } });
    expect(a.variant.products.map((p) => p.name)).toEqual(['Acme loaf']); expect(a.variant.services.map((p) => p.name)).toEqual(['Acme catering']);
    expect(JSON.stringify(a.variant)).not.toMatch(/Beta|old offer/);      // no cross-business content, no ended offer
    expect(JSON.stringify(b.variant)).not.toMatch(/Acme/);
  });
  it('uses booking and checkout links only when asked, and only calendar and hosted-checkout links', () => {
    expect(prepareVariants(contacts, profiles)[0].variant.bookingUrl).toBeUndefined();
    const on = prepareVariants(contacts, profiles, { useBusinessLinks: true });
    expect(on[0].variant).toMatchObject({ bookingUrl: 'https://calendly.com/acme/30', purchaseUrl: 'https://buy.stripe.com/acme' });
    expect(on[1].variant).toMatchObject({ bookingUrl: 'https://calendly.com/beta/30', purchaseUrl: 'https://buy.stripe.com/beta' });
    expect(profileFromCustomer({ ...cust('Zed'), profile: { ctas: [{ url: 'https://evil.test/pay', text: 'Pay' }] } })).toMatchObject({ bookingUrl: '', purchaseUrl: '' });
  });
  it('two saved businesses with the same name fill neither page (never one business on another\'s page)', () => {
    const both = profilesByBusinessKey([cust('Luna Trattoria'), { ...cust('Luna  Trattoria'), id: 'other-city' }, cust('Beta')]);
    expect(both[businessKey({ fields: { company: 'Luna Trattoria' } })].ambiguous).toBe(true);
    const [luna] = prepareVariants([{ id: 'c', fields: { company: 'Luna Trattoria' } }], both);
    expect(luna.status).toBe('needs-attention'); expect(Object.keys(luna.variant)).toEqual(['headline']); expect(JSON.stringify(luna.variant)).not.toMatch(/img\.test|slogan|loaf/); expect(luna.warnings[0]).toMatch(/More than one saved business/);
    expect(prepareVariants([{ id: 'b', fields: { company: 'Beta' } }], both)[0].status).toBe('ready');
  });
  it('does no discovery: building profiles and variants makes no network call', () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    prepareVariants(contacts, profilesByBusinessKey([cust('Acme'), cust('Beta')]), { useBusinessLinks: true });
    expect(f).not.toHaveBeenCalled(); vi.unstubAllGlobals();
  });
});
