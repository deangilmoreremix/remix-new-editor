/* global window, document, localStorage, process, URL */
// A Lottie file is JSON, but lottie-web runs a property's "x" as JavaScript (After Effects expressions). The author of a video chooses the file
// (animated sticker, custom button), so on /watch that code would run on the site's origin as whoever is watching.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, BASE, CLIP } from './support/fixtures.js';
import { closeServerModules, SUPABASE_URL } from './support/backend.js';

let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const SECRET = 'visitor-session-secret';
const attack = (name) => `(function(){var w=[]['constructor']['constructor']('return this')();(w.__RAN=w.__RAN||[]).push('${name}:'+w.localStorage.getItem('visitor-session'));w.document.title='PWNED'})();var $bm_rt=value`;
/** A square that moves from left to right, coloured; `x` is put on every property lottie-web would evaluate it on. */
const animation = (x, rgb) => {
  const e = x ? { x } : {};
  const still = (k) => ({ a: 0, k, ...e });
  const ks = { o: still(100), r: still(0), a: still([0, 0, 0]), s: still([100, 100, 100]), p: { a: 1, k: [{ t: 0, s: [50, 100, 0], i: { x: [0.67], y: [1] }, o: { x: [0.33], y: [0] } }, { t: 60, s: [150, 100, 0] }], ...e } };
  return { v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 200, assets: [], layers: [
    { ty: 4, ind: 1, ip: 0, op: 60, st: 0, sr: 1, bm: 0, ks, shapes: [{ ty: 'gr', it: [{ ty: 'rc', s: still([80, 80]), p: still([0, 0]), r: still(0) }, { ty: 'fl', c: { a: 0, k: [...rgb, 1] }, o: still(100), r: 1 }, { ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100) }] }] }] };
};
const files = {
  'string.json': animation(attack('string'), [1, 0, 0]),
  'array.json': animation([attack('array')], [0, 1, 0]),   // concatenated into the same eval, but not a string
  'button.json': animation(attack('button'), [0, 0, 1]),
};

async function visitor(browser) {
  const ctx = await visitorContext({ newContext: (o) => browser.newContext({ ...o, bypassCSP: true }) }, backend);   // production sends no script policy for /watch
  await ctx.route('https://lottie.test/**', (r) => { const f = files[new URL(r.request().url()).pathname.slice(1)]; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(f) }); });
  await ctx.addInitScript((s) => { try { localStorage.setItem('visitor-session', s); } catch { /* opaque frame */ } }, SECRET);
  return ctx;
}
const FILLS = ['rgb(255,0,0)', 'rgb(0,255,0)', 'rgb(0,0,255)'];

test('TP24 /watch: expressions in an animated sticker or a custom button never run, and the animations still draw and move', async ({ browser }) => {
  const ctx = await visitor(browser);
  const sticker = (id, file) => ({ id, type: 'overlay-sticker', start: 0, end: 2, addon: { kind: 'lottie', src: `https://lottie.test/${file}` } });
  const project = { title: 'Watch', timelineSeconds: 2, width: 1280, height: 720, tracks: [
    { id: 1, type: 'video', items: [{ id: 1, type: 'video', url: CLIP, src: CLIP, start: 0, end: 2 }] },
    { id: 2, type: 'text', items: [sticker(2, 'string.json')] }, { id: 3, type: 'text', items: [sticker(3, 'array.json')] },
    { id: 4, type: 'text', items: [{ id: 4, type: 'click-to-call', start: 0, end: 2, animation: 'custom', lottieSrc: 'https://lottie.test/button.json', style: {} }] }] };
  await ctx.route(`${SUPABASE_URL}/rest/v1/rpc/get_published_video`, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 'watchVid01', title: 'Watch', project }) }));
  const v = await ctx.newPage();
  await v.goto(`${BASE}/watch/watchVid01`);
  for (const f of FILLS) await expect.poll(() => v.evaluate((c) => [...document.querySelectorAll('svg path')].some((p) => (p.getAttribute('fill') || '').replace(/\s/g, '') === c), f), { timeout: 60_000 }).toBe(true);
  await v.waitForTimeout(1000);
  expect([...new Set(await v.evaluate(() => window.__RAN || []))]).toEqual([]);
  expect(await v.title()).not.toBe('PWNED');
  await ctx.close();
});

test('TP24 editor preview: the sticker renderer moves the animation but runs none of its expressions', async ({ browser }) => {
  const ctx = await visitor(browser);
  const v = await ctx.newPage();
  await v.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const got = await v.evaluate(async () => {
    await import('/src/lib/editor/addons/index.js'); const { buildOverlayElement, finishOverlayElement } = await import('/src/lib/editor/addons/overlayRender.js');
    const out = {};
    for (const file of ['string.json', 'array.json']) {
      const el = buildOverlayElement({ type: 'overlay-sticker', addon: { kind: 'lottie', src: `https://lottie.test/${file}` } }, {});
      document.body.append(el); await finishOverlayElement(el, { playing: false });
      const at = (f) => { el._lottie.goToAndStop(f, true); return el.querySelector('svg g g')?.getAttribute('transform'); };
      out[file] = { a: at(0), b: at(30) };
    }
    return { out, ran: [...new Set(window.__RAN || [])] };
  });
  expect(got.ran).toEqual([]);
  for (const f of Object.values(got.out)) { expect(f.a).toContain(',50,100)'); expect(f.b).toContain(',100,100)'); }
  await ctx.close();
});
