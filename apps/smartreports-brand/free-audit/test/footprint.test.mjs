import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { clearPublicCache, createPublicApi, nameMatch } from '../src/public/api.mjs';
import { researchLinks } from '../src/checks/footprint.mjs';
import * as src from '../src/public/sources.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};

/** A fake of the public sources, keyed by host, recording every call. */
function fakeApi(over = {}) {
  const calls = [];
  const answers = {
    'nominatim.openstreetmap.org': () => [{ lat: '30.2672', lon: '-97.7431', display_name: '1 Main St, Austin, Texas, United States' }],
    'overpass-api.de': () => ({ elements: [
      { type: 'node', lat: 30.27, lon: -97.74, tags: { name: 'Acme Plumbing', website: 'http://127.0.0.1:1/' } },
      { type: 'node', lat: 30.28, lon: -97.75, tags: { name: 'Rival Pipes Co', website: 'https://rival.example', phone: '+1 512 555 0111' } },
      { type: 'way', center: { lat: 30.30, lon: -97.70 }, tags: { name: 'Budget Plumbers' } },
      { type: 'node', lat: 30.3, lon: -97.7, tags: {} },
    ] }),
    'www.wikidata.org': () => ({ search: [{ id: 'Q123', label: 'Acme Plumbing', description: 'plumbing company in Texas' }, { id: 'Q9', label: 'Something else entirely' }] }),
    'api.gleif.org': () => ({ data: [{ attributes: { value: 'ACME PLUMBING LLC' }, relationships: { 'lei-records': { data: { id: '5493001KJTIIGC8Y1R12' } } } }] }),
    'api.gdeltproject.org': () => ({ articles: [{ title: 'Acme Plumbing wins local award', domain: 'news.example', seendate: '20260501T000000Z', url: 'https://news.example/a' }] }),
    ...over,
  };
  return { calls, json: async (url) => { const h = new URL(url).hostname; calls.push(url); const a = answers[h]; if (!a) return null; const v = await a(url); return v; } };
}
const find = (r, id) => r.categories.find((c) => c.id === id);
const text = (c) => c.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');

describe('public source parsers', () => {
  it('nameMatch is strict enough to avoid look-alikes', () => {
    assert.equal(nameMatch('Acme Plumbing LLC', 'ACME PLUMBING'), 1);
    assert.ok(nameMatch('Acme Plumbing', 'Acme Plumbing Austin') >= 0.9);
    assert.ok(nameMatch('Apple', 'Apple Hospitality REIT') < 0.8);
    assert.ok(nameMatch('Acme Plumbing', 'Zeta Roofing') < 0.5);
    assert.equal(nameMatch('', 'x'), 0);
  });
  it('kindOf maps schema types and site words to a map tag', () => {
    assert.equal(src.kindOf('Plumber Acme').tag, 'craft=plumber');
    assert.equal(src.kindOf('Family dentist in Dallas').tag, 'amenity=dentist');
    assert.equal(src.kindOf('a software consultancy'), null);
  });
  it('distance is about right', () => { const d = src.distanceM({ lat: 30.2672, lon: -97.7431 }, { lat: 30.2772, lon: -97.7431 }); assert.ok(d > 1050 && d < 1150, String(d)); });
  it('reads Overpass, nearest first, ignoring nameless things and bad tags', async () => {
    const r = await src.nearby(fakeApi(), { lat: 30.2672, lon: -97.7431 }, 'craft=plumber');
    assert.deepEqual(r.map((x) => x.name), ['Acme Plumbing', 'Rival Pipes Co', 'Budget Plumbers']);
    assert.ok(r[0].distanceM < r[2].distanceM);
    assert.equal(r[2].website, '');
    assert.deepEqual(await src.nearby(fakeApi(), { lat: 1, lon: 1 }, 'craft=plumber; drop'), []);
  });
  it('only accepts records whose name really matches', async () => {
    const w = await src.wikidata(fakeApi(), 'Acme Plumbing');
    assert.deepEqual(w.map((x) => x.id), ['Q123']);
    assert.equal((await src.gleif(fakeApi(), 'Acme Plumbing')).lei, '5493001KJTIIGC8Y1R12');
    assert.equal(await src.gleif(fakeApi(), 'Zeta Roofing'), null);
    assert.equal(await src.gleif(fakeApi({ 'api.gleif.org': () => ({ data: [{ attributes: { value: 'ACME PLUMBING LLC' }, relationships: { 'lei-records': { data: { id: 'not-a-lei' } } } }] }) }), 'Acme Plumbing'), null);
  });
  it('survives odd or hostile responses', async () => {
    const junk = fakeApi({ 'www.wikidata.org': () => ({ search: 'nope' }), 'api.gdeltproject.org': () => ({ articles: [{ title: 'x'.repeat(5000), url: 'javascript:alert(1)' }, {}] }), 'nominatim.openstreetmap.org': () => [{ lat: 'abc', lon: 'def' }] });
    assert.deepEqual(await src.wikidata(junk, 'Acme Plumbing'), []);
    const g = await src.gdelt(junk, 'Acme');
    assert.equal(g.length, 1); assert.equal(g[0].title.length, 140); assert.equal(g[0].url, '');
    assert.equal(await src.geocode(junk, 'x'), null);
  });
  it('reads Bluesky and Mastodon profiles', async () => {
    const api = fakeApi({
      'public.api.bsky.app': (u) => (u.includes('getProfile') ? { handle: 'acme.bsky.social', followersCount: 120, postsCount: 40 } : { feed: [{ post: { indexedAt: '2026-05-20T00:00:00Z' } }] }),
      'mastodon.example': () => ({ acct: 'acme', followers_count: 9, statuses_count: 3, last_status_at: '2025-01-01' }),
    });
    assert.deepEqual(await src.bluesky(api, 'acme.bsky.social', Date.parse('2026-06-19T00:00:00Z')), { platform: 'Bluesky', handle: 'acme.bsky.social', followers: 120, posts: 40, lastPost: '2026-05-20T00:00:00Z', recent: { count: 1, perMonth: 1, avgLikes: 0, avgReplies: 0, avgShares: 0 } });
    assert.equal((await src.mastodon(api, 'mastodon.example', 'acme')).handle, '@acme@mastodon.example');
    assert.equal(await src.bluesky(api, 'bad handle!'), null);
    assert.equal(await src.mastodon(api, 'mastodon.example', 'a/b'), null);
  });
});

describe('the public API client', () => {
  it('spaces calls to one host, caches answers, and tells 404 from failure', async () => {
    clearPublicCache();
    let t = 1_000_000; const waits = []; let hits = 0;
    const api = createPublicApi({ now: () => t, wait: async (ms) => { waits.push(ms); t += ms; }, fetchImpl: async (u) => { hits++; t += 5; return u.includes('missing') ? { status: 404, text: '' } : u.includes('boom') ? { status: 500, text: '' } : { status: 200, text: '{"ok":1}' }; } });
    await api.json('https://nominatim.openstreetmap.org/search?q=a');
    await api.json('https://nominatim.openstreetmap.org/search?q=b');
    assert.equal(waits.length, 1); assert.ok(waits[0] > 1000 && waits[0] <= 1100);
    assert.deepEqual(await api.json('https://nominatim.openstreetmap.org/search?q=a'), { ok: 1 });
    assert.equal(hits, 2, 'the repeat came from memory');
    assert.equal(await api.json('https://www.wikidata.org/missing'), null);
    await assert.rejects(() => api.json('https://www.wikidata.org/boom'), /500/);
  });
  it('treats a 200 with an unreadable body as a failed source, not as nothing found, and does not remember it', async () => {
    clearPublicCache();
    let hits = 0; let body = '{"version":0.6,"elements":[{"type":"node","lat":30.2,';
    const api = createPublicApi({ fetchImpl: async () => { hits++; return { status: 200, text: body }; } });
    const url = 'https://overpass-api.de/api/interpreter?data=x';
    await assert.rejects(() => api.json(url), /could not be read/);
    await assert.rejects(() => api.json(url), /could not be read/);
    assert.equal(hits, 2, 'the broken answer was not cached');
    body = '{"elements":[]}';
    assert.deepEqual(await api.json(url), { elements: [] }, 'a later good answer is used');
    clearPublicCache(); body = '';
    assert.equal(await api.json('https://overpass-api.de/api/interpreter?data=y'), null, 'an empty body is still just nothing');
  });
  it('identifies itself generically, never with a person’s details', async () => {
    clearPublicCache(); let sent;
    const api = createPublicApi({ fetchImpl: async (u, o) => { sent = o.headers; return { status: 200, text: '{}' }; } });
    await api.json('https://www.wikidata.org/x');
    assert.match(sent['user-agent'], /^SmartReportsSiteAudit\//);
    assert.ok(!/@/.test(sent['user-agent']));
  });
  it('a server taken from a site’s links cannot aim us at the private network', async () => {
    clearPublicCache();
    const api = createPublicApi();
    await assert.rejects(() => src.mastodon(api, '127.0.0.1', 'acme'), (e) => e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT');
    await assert.rejects(() => src.mastodon(api, '169.254.169.254', 'acme'), (e) => e.code === 'BLOCKED_ADDRESS');
  });
});

describe('footprint in an audit', () => {
  let site; let sitePort; let social; let socialPort;
  before(async () => {
    ({ server: site, port: sitePort } = await listen(goodSite));
    ({ server: social, port: socialPort } = await listen((port) => new Promise((res) => { const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><html lang="en"><head><title>Acme Plumbing | Plumber</title></head><body><h1>Acme</h1><a href="https://bsky.app/profile/acme.bsky.social">Bluesky</a><a rel="me" href="https://mastodon.example/@acme">Mastodon</a><address>1 Main St, Austin</address></body></html>`); }); s.listen(port, '127.0.0.1', () => res(s)); })));
  });
  after(() => { site.close(); social.close(); });

  it('adds a Public footprint category from the map, records and news, leaving the business itself out of its competitors', async () => {
    const api = fakeApi();
    const r = await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, publicApi: api });
    const fp = find(r, 'footprint');
    assert.ok(fp, r.notes.join('|'));
    assert.equal(fp.weight, 4);
    const t = text(fp);
    assert.match(t, /pass: The published address is a real, mappable location/);
    assert.match(t, /info: 2 other plumbers are listed on OpenStreetMap within 5 km \(nearest: Rival Pipes Co/);
    assert.match(t, /Wikidata has an entry/);
    assert.match(t, /GLEIF register/);
    assert.match(t, /1 news article/);
    assert.deepEqual(fp.data.competitors.map((c) => c.name), ['Rival Pipes Co', 'Budget Plumbers']);
    assert.equal(fp.data.geo.lat, 30.2672);
    assert.ok(api.calls.some((u) => u.includes('overpass-api.de') && decodeURIComponent(u).includes('craft=plumber')));
    assert.ok(!api.calls.some((u) => u.includes('efts.sec.gov')), 'EDGAR is off unless the operator opts in');
    assert.ok(r.overall >= 0);
  });

  it('says so when an address cannot be found, and warns about it', async () => {
    const r = await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, publicApi: fakeApi({ 'nominatim.openstreetmap.org': () => [] }) });
    assert.match(text(find(r, 'footprint')), /warn: The address published on the site could not be found on the map/);
  });

  it('reports unreachable sources as skipped, never as failures of the business', async () => {
    const dead = { json: async () => { throw new Error('connect ECONNREFUSED'); } };
    const r = await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, publicApi: dead });
    const fp = find(r, 'footprint');
    assert.ok(fp.data.skipped.length >= 4);
    assert.match(text(fp), /could not be reached and were skipped/);
    assert.equal(fp.score, null, 'nothing was measured, so nothing is scored');
    assert.ok(!r.priorityFixes.some((x) => x.category === 'footprint'));
  });

  it('is left out when switched off or when auditing a private fixture by default', async () => {
    assert.ok(!find(await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, publicApi: false }), 'footprint'));
    assert.ok(!find(await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes }), 'footprint'));
  });

  it('looks up the Bluesky and Mastodon profiles the site links to', async () => {
    const api = fakeApi({
      'public.api.bsky.app': (u) => (u.includes('getProfile') ? { handle: 'acme.bsky.social', followersCount: 120, postsCount: 40 } : { feed: [{ post: { indexedAt: '2026-05-20T00:00:00Z' } }] }),
      'mastodon.example': () => ({ acct: 'acme', followers_count: 9, statuses_count: 3, last_status_at: '2025-01-01T00:00:00Z' }),
    });
    const r = await runAudit(`http://127.0.0.1:${socialPort}/`, { ...fakes, publicApi: api });
    const t = text(find(r, 'footprint'));
    assert.match(t, /info: The Bluesky profile acme\.bsky\.social has 120 followers and 40 posts/);
    assert.match(t, /warn: The Mastodon profile @acme@mastodon\.example has not posted for about/);
  });

  it('looks up SEC EDGAR only when the operator opts in', async () => {
    const api = fakeApi({ 'efts.sec.gov': () => ({ hits: { hits: [{ _source: { display_names: ['Acme Plumbing Inc (ACME)'], ciks: ['0000123456'] } }] } }) });
    const r = await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, publicApi: api, edgar: true });
    assert.match(text(find(r, 'footprint')), /files with the SEC/);
  });
});

describe('richer social, identity records and research links', () => {
  it('summarises recent Bluesky and Mastodon posts', async () => {
    const feed = [
      { post: { indexedAt: '2026-06-10T00:00:00Z', likeCount: 10, replyCount: 2, repostCount: 1 } },
      { post: { indexedAt: '2026-05-20T00:00:00Z', likeCount: 4, replyCount: 0, repostCount: 0 } },
      { reason: { $type: 'repost' }, post: { indexedAt: '2026-05-25T00:00:00Z', likeCount: 900 } },
    ];
    const api = fakeApi({
      'public.api.bsky.app': (u) => (u.includes('getProfile') ? { handle: 'acme.bsky.social', followersCount: 5, postsCount: 9 } : { feed }),
      'mastodon.example': (u) => (u.includes('/statuses') ? [{ created_at: '2026-06-01T00:00:00Z', favourites_count: 6, replies_count: 1, reblogs_count: 2 }] : { id: '123', acct: 'acme', followers_count: 3, statuses_count: 1, last_status_at: '2026-06-01' }),
    });
    const now = Date.parse('2026-06-20T00:00:00Z');
    const b = await src.bluesky(api, 'acme.bsky.social', now);
    assert.equal(b.recent.count, 2, 'reposts are not the business’s own posts');
    assert.equal(b.recent.avgLikes, 7);
    assert.equal(b.lastPost, '2026-06-10T00:00:00Z');
    const m = await src.mastodon(api, 'mastodon.example', 'acme', now);
    assert.equal(m.recent.count, 1);
    assert.equal(m.recent.avgLikes, 6);
  });

  it('builds research links that are only links', () => {
    const links = researchLinks('www.acme.example', 'Acme & Sons');
    assert.ok(links.length === 3);
    assert.ok(links.every((l) => l.url.startsWith('https://') && !l.url.includes(' ')));
    assert.match(links[0].url, /domain=acme\.example$/);
    assert.match(links[2].url, /q=Acme%20%26%20Sons/);
    assert.equal(researchLinks('acme.example', null).length, 1);
  });

  it('adds identity details from the registers to the report', async () => {
    const api = fakeApi({
      'www.wikidata.org': (u) => (u.includes('wbsearchentities') ? { search: [{ id: 'Q123', label: 'Acme Plumbing', description: 'plumbing company' }] }
        : u.includes('ids=Q123') ? { entities: { Q123: { labels: { en: { value: 'Acme Plumbing' } }, claims: { P749: [{ mainsnak: { datavalue: { value: { id: 'Q77' } } } }], P571: [{ mainsnak: { datavalue: { value: { time: '+1999-01-01T00:00:00Z' } } } }] } } } }
          : { entities: { Q77: { labels: { en: { value: 'Pipes Holdings' } } } } }),
      'api.gleif.org': (u) => (u.includes('lei-records/') ? { data: { attributes: { entity: { legalName: { name: 'ACME PLUMBING LLC' }, status: 'INACTIVE', jurisdiction: 'US-TX' }, registration: {} } } }
        : { data: [{ attributes: { value: 'ACME PLUMBING LLC' }, relationships: { 'lei-records': { data: { id: '5493001KJTIIGC8Y1R12' } } } }] }),
    });
    const { server, port } = await listen(goodSite);
    let r;
    try { r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api }); } finally { server.close(); }
    const fp = find(r, 'footprint');
    assert.equal(fp.data.identity.gleif.status, 'INACTIVE');
    assert.equal(fp.data.identity.wikidata.founded, 1999);
    assert.deepEqual(fp.data.identity.wikidata.parents, ['Pipes Holdings']);
    const t = text(fp);
    assert.match(t, /warn: The legal entity register lists “ACME PLUMBING LLC” as inactive/);
    assert.match(t, /parent organisation \(Pipes Holdings\)/);
    assert.equal(fp.data.research.length >= 2, true);
  });
});
