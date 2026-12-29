// The other screens: the market scan, the Browser AI screen (lazy) and the video screen's loader, in a jsdom host page.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mountSmartReports } from '../index.js';
import { API, buttonByText, hostPage, startPod, tick, until } from './helpers.mjs';

const EVIL = '<script>window.__pwn=1</script>';
const fakeMarket = (input) => ({
  version: 1, kind: 'market', startedAt: '2026-12-17T12:00:00.000Z', place: { label: 'Austin', short: input.place, lat: 30.27, lon: -97.74 }, industry: { plural: 'plumbers', tag: input.industry }, radiusKm: input.radiusKm,
  businesses: [{ name: EVIL, website: 'https://acme.example/', phone: '555', distanceM: 120, lat: 30.27, lon: -97.74 }, { name: 'No Site Plumbing', website: '', phone: '', distanceM: 900, lat: 30.28, lon: -97.75 }],
  density: null, opportunity: { score: 61, label: 'Moderate opportunity', factors: [{ points: 5, label: 'Few listed', note: 'n' }], scored: true }, recommendations: [{ area: 'Websites', text: 'Offer a site to the ones with none.' }], skipped: [], notes: ['A note.'],
});

describe('the market scan screen', () => {
  let pod;
  before(async () => { pod = await startPod({ marketRun: async (input, o) => { o.onProgress('Working', 0.5); return fakeMarket(input); } }); });
  after(async () => { await pod.close(); });

  it('runs a scan, draws the report as text, downloads the prospect list with cfg.fetch and hands a business to the audit screen', async () => {
    const h = hostPage(); const fetch = pod.apiFetch();
    const moves = [];
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'market', onNavigate: (v, p, k) => { moves.push([v, k]); } });
    await until(() => h.root.querySelector('#sr-m-kind option[value="craft=plumber"]'), 'the industries');
    h.root.querySelector('#sr-m-place').value = 'Austin, Texas';
    h.root.querySelector('#sr-m-kind').value = 'craft=plumber';
    h.root.querySelector('form').dispatchEvent(new h.win.Event('submit', { cancelable: true, bubbles: true }));
    await until(() => h.root.querySelector('.hero h2'), 'the scan report');
    assert.match(h.text(), /Plumbers near Austin, Texas/);
    assert.match(h.text(), /Moderate opportunity/);
    assert.ok(h.text().includes(EVIL) && h.root.querySelectorAll('script').length === 0, 'the business name is text');
    const n = h.saved.length; buttonByText(h.root, 'Download prospect list (CSV)').click();
    await until(() => h.saved.length > n, 'the CSV');
    assert.match(h.saved.at(-1).download, /\.csv$/); assert.match(h.saved.at(-1).href, /^blob:/);
    assert.ok(fetch.calls.some((c) => /market\/[a-f0-9]{32}\/prospects\.csv$/.test(c.url)));
    buttonByText(h.root, 'Audit site').click();
    await until(() => h.root.querySelector('#sr-url'), 'the audit screen');
    assert.equal(h.root.querySelector('#sr-url').value, 'https://acme.example/');
    assert.deepEqual(moves.filter((m) => m[1] === 'go').pop(), ['audit', 'go']);
    handle.destroy();
  });

  it('keeps one person\'s scans from another', async () => {
    const h = hostPage();
    mountSmartReports(h.root, { api: API, fetch: pod.apiFetch({ user: 'stranger' }), view: 'market' });
    await until(() => /Scans you run appear here/.test(h.text()), 'an empty history');
  });
});

describe('Browser AI and the video report (loaded only when opened)', () => {
  let pod;
  before(async () => { pod = await startPod(); });
  after(async () => { await pod.close(); });

  it('opens Browser AI from a finished audit, says plainly that it is off on this server, and loads no model library', async () => {
    const h = hostPage(); const fetch = pod.apiFetch(); const id = pod.store.list('me')[0].id;
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'ai', params: { id }, aiLoadEngine: () => { throw new Error('should not load'); } });
    await until(() => /Not available/.test(h.text()), 'the "not available" card');
    assert.match(h.text(), /Browser AI \(optional\)/);
    assert.ok(fetch.calls.some((c) => c.url === `${API}/ai-config`) && fetch.calls.some((c) => c.url === `${API}/jobs/${id}/browser-ai`));
    buttonByText(h.root, '← Back to the audit').click();
    await until(() => h.root.querySelector('#sr-url'), 'the audit screen');
    handle.destroy();
  });

  it('does not ask for Browser AI at all when the host turned it off', async () => {
    const h = hostPage(); const fetch = pod.apiFetch(); const id = pod.store.list('me')[0].id;
    mountSmartReports(h.root, { api: API, fetch, view: 'audit', ai: false, params: { id } });
    await until(() => h.root.querySelector('.report'), 'the report');
    assert.ok(!fetch.calls.some((c) => /ai-config/.test(c.url)));
    assert.ok(!buttonByText(h.root, 'Browser AI (optional)'));
  });

  it('opens the video screen through its loader; where React or Remotion are not available it says so instead of breaking', async () => {
    const h = hostPage(); const id = pod.store.list('me')[0].id;
    const handle = mountSmartReports(h.root, { api: API, fetch: pod.apiFetch(), view: 'video', params: { id } });
    await until(() => /not available in this build|Loading the video maker/.test(h.text()), 'the loader');
    await tick(100);
    handle.destroy();
    assert.equal(h.root.children.length, 0);
  });
});
