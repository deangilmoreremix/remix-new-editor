import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { clearPublicCache } from '../src/public/api.mjs';
import * as k from '../src/public/keyed.mjs';
import { listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const KEYS = { youtube: 'yt-test-key-123', census: 'census-test-key', geonames: 'geouser', fred: 'fred-test-key-1', bls: '', censusYear: '2023' };

/** A fake of the public and keyed services, keyed by host, recording every URL it is asked for. */
function fakeApi(over = {}) {
  const calls = [];
  const answers = {
    'nominatim.openstreetmap.org': () => [{ lat: '30.2672', lon: '-97.7431', display_name: '1 Main St, Austin, Texas, United States', address: { postcode: '78701', state: 'Texas', country_code: 'us', 'ISO3166-2-lvl4': 'US-TX' } }],
    'overpass-api.de': () => ({ elements: [] }),
    'www.googleapis.com': (u) => (u.includes('/channels')
      ? { items: [{ snippet: { title: 'Acme Plumbing TV' }, statistics: { subscriberCount: '1200', videoCount: '34', viewCount: '99000' }, contentDetails: { relatedPlaylists: { uploads: 'UU0123456789abcdefghijkl' } } }] }
      : { items: [{ contentDetails: { videoPublishedAt: '2026-05-20T00:00:00Z' } }] }),
    'api.census.gov': () => [['NAME', 'B01003_001E', 'B19013_001E', 'zip code tabulation area'], ['ZCTA5 78701', '12000', '96000', '78701']],
    'secure.geonames.org': () => ({ geonames: [{ name: 'Austin', adminName1: 'Texas', countryName: 'United States', population: 961855, timezone: { timeZoneId: 'America/Chicago' } }] }),
    'api.stlouisfed.org': (u) => ({ observations: [{ date: '2026-04-01', value: u.includes('TXUR') ? '4.1' : u.includes('UMCSENT') ? '71.2' : '4.3' }, { date: '2026-03-01', value: '4.0' }] }),
    'api.bls.gov': () => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: [{ year: '2026', period: 'M04', value: '320.0' }, { year: '2026', period: 'M03', value: '319.0' }, { year: '2025', period: 'M04', value: '310.0' }] }] } }),
    ...over,
  };
  return { calls, json: async (url) => { const h = new URL(url).hostname; calls.push(url); const a = answers[h]; return a ? a(url) : null; } };
}
const find = (r, id) => r.categories.find((c) => c.id === id);
const text = (c) => c.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');

describe('keyed configuration', () => {
  it('reads only values shaped like real keys, so a typo is never sent anywhere', () => {
    const c = k.keyedConfig({ YOUTUBE_API_KEY: ' AIza-Real_key-12345 ', CENSUS_API_KEY: 'x', FRED_API_KEY: 'has space in it!!', GEONAMES_USERNAME: 'good_user', BLS_API_KEY: '', CENSUS_ACS_YEAR: 'nope' });
    assert.equal(c.youtube, 'AIza-Real_key-12345');
    assert.equal(c.census, '');
    assert.equal(c.fred, '');
    assert.equal(c.geonames, 'good_user');
    assert.equal(c.censusYear, '2023');
    assert.equal(k.keyedConfig({ CENSUS_ACS_YEAR: '2024' }).censusYear, '2024');
  });
  it('reports which lookups are on; BLS always is', () => {
    assert.deepEqual(k.enabled(k.keyedConfig({})), { youtube: false, census: false, geonames: false, fred: false, bls: true });
  });
  it('recognises YouTube addresses and rejects look-alikes', () => {
    assert.deepEqual(k.youtubeRef('https://www.youtube.com/@AcmePlumbing'), { handle: '@AcmePlumbing' });
    assert.deepEqual(k.youtubeRef('https://youtube.com/channel/UC0123456789abcdefghijkl'), { id: 'UC0123456789abcdefghijkl' });
    assert.deepEqual(k.youtubeRef('https://www.youtube.com/user/acme'), { user: 'acme' });
    assert.equal(k.youtubeRef('https://www.youtube.com/watch?v=abc'), null);
    assert.equal(k.youtubeRef('https://evilyoutube.com/@acme'), null);
    assert.equal(k.youtubeRef('not a url'), null);
  });
});

describe('keyed lookups', () => {
  it('YouTube: reads subscribers, videos and the latest upload', async () => {
    const c = await k.youtubeChannel(fakeApi(), KEYS.youtube, { handle: '@acme' });
    assert.deepEqual(c, { title: 'Acme Plumbing TV', subscribers: 1200, videos: 34, views: 99000, lastUpload: '2026-05-20T00:00:00Z' });
  });
  it('YouTube: hidden subscriber counts stay hidden, and a missing channel is null', async () => {
    const hidden = fakeApi({ 'www.googleapis.com': () => ({ items: [{ snippet: { title: 'X' }, statistics: { hiddenSubscriberCount: true, subscriberCount: '5', videoCount: '1' } }] }) });
    assert.equal((await k.youtubeChannel(hidden, KEYS.youtube, { handle: '@x' })).subscribers, null);
    assert.equal(await k.youtubeChannel(fakeApi({ 'www.googleapis.com': () => ({ items: [] }) }), KEYS.youtube, { handle: '@x' }), null);
  });
  it('YouTube: a refused key is an error that does not repeat the key', async () => {
    await assert.rejects(() => k.youtubeChannel(fakeApi({ 'www.googleapis.com': () => ({ error: { code: 403, message: `bad key ${KEYS.youtube}` } }) }), KEYS.youtube, { handle: '@x' }), (e) => !e.message.includes(KEYS.youtube));
  });
  it('Census: reads population and income, and drops the "no data" markers', async () => {
    assert.deepEqual(await k.censusZip(fakeApi(), KEYS.census, '78701'), { zip: '78701', population: 12000, medianIncome: 96000, year: '2023' });
    const none = fakeApi({ 'api.census.gov': () => [['NAME', 'a', 'b'], ['Z', '-666666666', '-666666666']] });
    assert.equal(await k.censusZip(none, KEYS.census, '78701'), null);
    assert.equal(await k.censusZip(fakeApi(), KEYS.census, '7870'), null, 'only a five-digit ZIP is ever sent');
  });
  it('GeoNames: reads the place, and treats a status object as a refusal', async () => {
    const p = await k.geonamesPlace(fakeApi(), KEYS.geonames, { lat: 30.2, lon: -97.7 });
    assert.equal(p.place, 'Austin');
    assert.equal(p.population, 961855);
    assert.equal(p.timezone, 'America/Chicago');
    await assert.rejects(() => k.geonamesPlace(fakeApi({ 'secure.geonames.org': () => ({ status: { message: 'user does not exist', value: 10 } }) }), 'nobody', { lat: 1, lon: 1 }), /GeoNames refused/);
  });
  it('FRED: latest and previous values, and only well-formed series ids', async () => {
    assert.deepEqual(await k.fredLatest(fakeApi(), KEYS.fred, 'UNRATE'), { series: 'UNRATE', value: 4.3, date: '2026-04-01', previous: 4 });
    assert.equal(await k.fredLatest(fakeApi(), KEYS.fred, 'UNRATE&x=1'), null);
    await assert.rejects(() => k.fredLatest(fakeApi({ 'api.stlouisfed.org': () => ({ error_code: 400 }) }), KEYS.fred, 'UNRATE'), /FRED refused/);
  });
  it('BLS: year-on-year inflation, with or without a key', async () => {
    const api = fakeApi();
    assert.deepEqual(await k.blsInflation(api, ''), { month: '2026-04', yearOnYearPct: 3.2 });
    assert.ok(api.calls[0].includes('/v1/') && !api.calls[0].includes('registrationkey'));
    const keyed = fakeApi();
    await k.blsInflation(keyed, 'blskey12345');
    assert.ok(keyed.calls[0].includes('/v2/') && keyed.calls[0].includes('registrationkey=blskey12345'));
    await assert.rejects(() => k.blsInflation(fakeApi({ 'api.bls.gov': () => ({ status: 'REQUEST_NOT_PROCESSED' }) }), ''), /BLS did not return data/);
  });
  it('junk from a service never throws and never becomes data', async () => {
    const junk = fakeApi({ 'api.census.gov': () => 'nope', 'secure.geonames.org': () => ({ geonames: 'x' }), 'api.stlouisfed.org': () => ({ observations: [{ date: 'bad', value: '1' }, null, { date: '2026-01-01', value: '.' }] }), 'api.bls.gov': () => ({ status: 'REQUEST_SUCCEEDED', Results: 5 }) });
    assert.equal(await k.censusZip(junk, 'k', '78701'), null);
    assert.equal(await k.geonamesPlace(junk, 'u', { lat: 1, lon: 1 }), null);
    assert.equal(await k.fredLatest(junk, 'k', 'UNRATE'), null);
    assert.equal(await k.blsInflation(junk, ''), null);
  });
});

describe('market context in an audit', () => {
  let site; let port;
  before(async () => {
    ({ server: site, port } = await listen((p) => new Promise((res) => {
      const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><html lang="en"><head><title>Acme Plumbing | Plumber</title></head><body><h1>Acme</h1><a href="https://www.youtube.com/@AcmePlumbing">YouTube</a><address>1 Main St, Austin, Texas 78701</address></body></html>'); });
      s.listen(p, '127.0.0.1', () => res(s));
    })));
  });
  after(() => site.close());

  it('adds channel, ZIP, place and economic figures when the operator has set the keys', async () => {
    clearPublicCache();
    const api = fakeApi();
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api, keys: KEYS });
    const fp = find(r, 'footprint');
    const t = text(fp);
    assert.match(t, /info: The YouTube channel “Acme Plumbing TV” has 1,200 subscribers, 34 videos; the latest video was 12 days ago/);
    assert.match(t, /info: The business’s ZIP code 78701 has about 12,000 residents and a median household income of \$96,000/);
    const m = fp.data.market;
    assert.equal(m.place.place, 'Austin');
    assert.deepEqual(m.economy.map((e) => e.label), ['Consumer prices, year on year', 'Consumer sentiment (University of Michigan index)', 'Texas unemployment rate', 'US unemployment rate']);
    assert.equal(m.economy.find((e) => e.label === 'Texas unemployment rate').value, 4.1);
    assert.deepEqual(m.off, []);
    assert.ok(api.calls.some((u) => u.includes('TXUR')), 'the state series follows the geocoded state');
  });

  it('never writes a key into the report', async () => {
    clearPublicCache();
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: fakeApi(), keys: KEYS });
    const json = JSON.stringify(r);
    for (const secret of [KEYS.youtube, KEYS.census, KEYS.fred, KEYS.geonames]) assert.ok(!json.includes(secret), `${secret} leaked into the report`);
  });

  it('with no keys, makes no keyed call and says which figures are not switched on; BLS still answers', async () => {
    clearPublicCache();
    const api = fakeApi();
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api, keys: k.keyedConfig({}) });
    const m = find(r, 'footprint').data.market;
    assert.deepEqual(m.off.sort(), ['Census figures for the ZIP code', 'YouTube channel figures']);
    assert.ok(!api.calls.some((u) => /googleapis|census\.gov|geonames|stlouisfed/.test(u)), api.calls.join('\n'));
    assert.deepEqual(m.economy.map((e) => e.source), ['BLS']);
  });

  it('a service that fails is skipped, not shown as a problem with the business', async () => {
    clearPublicCache();
    const api = fakeApi({ 'www.googleapis.com': () => { throw new Error('connect ECONNRESET'); }, 'api.census.gov': () => { throw new Error('timeout'); } });
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: api, keys: KEYS });
    const fp = find(r, 'footprint');
    assert.equal(fp.data.market.channel, null);
    assert.equal(fp.data.market.area, null);
    assert.ok(fp.data.skipped.some((s) => s.startsWith('YouTube')) && fp.data.skipped.some((s) => s.startsWith('US Census')));
    assert.ok(!r.priorityFixes.some((x) => /YouTube|Census/.test(x.text || '')));
  });

  it('a YouTube channel that has been quiet for over a year is flagged', async () => {
    clearPublicCache();
    const old = fakeApi({ 'www.googleapis.com': (u) => (u.includes('/channels') ? { items: [{ snippet: { title: 'Old' }, statistics: { subscriberCount: '3', videoCount: '2' }, contentDetails: { relatedPlaylists: { uploads: 'UU0123456789abcdefghijkl' } } }] } : { items: [{ contentDetails: { videoPublishedAt: '2024-01-01T00:00:00Z' } }] }) });
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: old, keys: KEYS });
    assert.match(text(find(r, 'footprint')), /warn: The YouTube channel “Old” .* has not had a new video for over a year/);
  });

  it('economic figures are US only', async () => {
    clearPublicCache();
    const uk = fakeApi({ 'nominatim.openstreetmap.org': () => [{ lat: '51.5', lon: '-0.12', display_name: '1 High St, London', address: { postcode: 'SW1A 1AA', state: 'England', country_code: 'gb' } }] });
    const r = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes, publicApi: uk, keys: KEYS });
    const m = find(r, 'footprint').data.market;
    assert.deepEqual(m.economy, []);
    assert.equal(m.area, null);
    assert.ok(!uk.calls.some((u) => /census\.gov|stlouisfed|bls\.gov/.test(u)));
  });
});
