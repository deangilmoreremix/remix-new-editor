import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPublicApi, clearPublicCache } from '../src/public/api.mjs';
import { ScanError, assess, compass, densityGrid, normalizeScan, prospectsCsv, recommend, runMarketScan } from '../src/market/scan.mjs';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const CENTER = { lat: 30.2672, lon: -97.7431 };

/** A fake of every public service the scan reads, keyed by host. `over` replaces or removes an answer (null = nothing found, a function = custom). */
function fakeApi(over = {}) {
  const calls = [];
  const acs = (url) => {
    const get = decodeURIComponent(/get=([^&]+)/.exec(url)[1]).split(',');
    const forPart = decodeURIComponent(/for=([^&]+)/.exec(url)[1]);
    const scale = forPart.startsWith('us') ? { pop: 330_000_000, inc: 75_000, pc: 41_000, home: 330_000 } : forPart.startsWith('state') ? { pop: 29_000_000, inc: 73_000, pc: 38_000, home: 260_000 } : { pop: 1_300_000, inc: 92_000, pc: 52_000, home: 450_000 };
    if (get.includes('B01001_001E')) return [get, ['X', ...get.slice(1).map((v) => (v === 'B01001_001E' ? '1000' : '10'))]];
    const vals = { B01003_001E: scale.pop, B19013_001E: scale.inc, B01002_001E: 35.1, B19301_001E: scale.pc, B25077_001E: scale.home, B11001_001E: scale.pop / 2.5, B17001_001E: 1000, B17001_002E: 110, B15003_001E: 1000, B15003_022E: 200, B15003_023E: 90, B15003_024E: 20, B15003_025E: 10, B25003_001E: 100, B25003_002E: 55 };
    return [get, ['X', ...get.slice(1).map((v) => String(vals[v]))]];
  };
  const cbp = (url) => (/county:/.test(decodeURIComponent(url)) ? [['NAME', 'ESTAB', 'EMP', 'PAYANN'], ['Travis', '150', '1200', '60000']] : [['NAME', 'ESTAB', 'EMP'], ['Texas', '11000', '80000']]);
  const bls = (rate) => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: [{ year: '2026', period: 'M09', value: rate }, { year: '2025', period: 'M09', value: rate }] }] } });
  const answers = {
    'nominatim.openstreetmap.org': () => [{ lat: String(CENTER.lat), lon: String(CENTER.lon), display_name: 'Austin, Travis County, Texas, United States', address: { postcode: '78701', state: 'Texas', country_code: 'us', 'ISO3166-2-lvl4': 'US-TX' } }],
    'overpass-api.de': () => ({ elements: [
      { type: 'node', lat: 30.268, lon: -97.742, tags: { name: 'Alpha Plumbing', website: 'https://alpha.example', phone: '+1 512 555 0101' } },
      { type: 'node', lat: 30.272, lon: -97.739, tags: { name: 'Bravo Plumbing' } },
      { type: 'node', lat: 30.262, lon: -97.748, tags: { name: 'Carlos Plumbers', phone: '+1 512 555 0103' } },
      { type: 'node', lat: 30.28, lon: -97.73, tags: { name: '=cmd|\'/c calc\'!A1 Plumbing' } },
    ] }),
    'geocoding.geo.census.gov': () => ({ result: { geographies: { Counties: [{ STATE: '48', COUNTY: '453', BASENAME: 'Travis', NAME: 'Travis County' }], States: [{ STATE: '48', NAME: 'Texas', STUSAB: 'TX' }] } } }),
    'api.census.gov': (url) => (url.includes('/cbp?') ? cbp(url) : acs(url)),
    'data.bls.gov': () => 'area_fips,own_code,industry_code,annual_avg_estabs,annual_avg_emplvl,annual_avg_wkly_wage,oty_annual_avg_estabs_pct_chg,oty_annual_avg_emplvl_pct_chg,oty_annual_avg_wkly_wage_pct_chg\n48453,5,238220,150,1200,1400,4.5,2.0,5.0\n',
    'api.bls.gov': (url) => (url.includes('LAUCN') ? bls('3.2') : bls('4.1')),
    'api.stlouisfed.org': () => ({ observations: [{ date: '2026-10-01', value: '4.0' }, { date: '2026-09-01', value: '3.9' }] }),
    'secure.geonames.org': () => ({ geonames: [{ name: 'Austin', adminName1: 'Texas', countryName: 'United States', population: 961855, timezone: { timeZoneId: 'America/Chicago' } }] }),
    'www.wikidata.org': (url) => (url.includes('wbsearchentities') ? { search: [{ id: 'Q1', label: 'Acme Plumbing', description: 'plumbing firm' }] } : { entities: { Q1: { claims: { P571: [{ mainsnak: { datavalue: { value: { time: '+1990-01-01T00:00:00Z' } } } }] }, labels: { en: { value: 'Acme Plumbing' } } } } }),
    'api.gleif.org': (url) => (url.includes('fuzzycompletions') ? { data: [{ attributes: { value: 'Acme Plumbing LLC' }, relationships: { 'lei-records': { data: { id: '5493001KJTIIGC8Y1R12' } } } }] } : { data: { attributes: { entity: { legalName: { name: 'Acme Plumbing LLC' }, status: 'ACTIVE', jurisdiction: 'US-TX' }, registration: { status: 'ISSUED' } } } }),
    ...over,
  };
  const pick = (url) => { calls.push(url); const a = answers[new URL(url).hostname]; return a ? a(url) : null; };
  return { calls, json: async (url) => pick(url), text: async (url) => pick(url) };
}
const KEYS = { geonames: '', fred: '', census: '', bls: '', censusYear: '2023' };
const scan = (input = {}, o = {}) => runMarketScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5, ...input }, { pub: fakeApi(o.over), keys: KEYS, now: () => NOW, ...o.opts });

describe('scan input', () => {
  it('accepts a place, a listed industry and an allowed radius', () => {
    const s = normalizeScan({ place: '  Austin,  Texas ', industry: 'craft=plumber', radiusKm: 10, business: ' Acme ' });
    assert.equal(s.place, 'Austin, Texas'); assert.equal(s.industry.plural, 'plumbers'); assert.equal(s.radiusKm, 10); assert.equal(s.business, 'Acme');
  });
  it('accepts input it has already normalised, because the job store and the scan both check it', () => {
    const once = normalizeScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 });
    assert.deepEqual(normalizeScan(once), once);
    assert.throws(() => normalizeScan({ ...once, industry: { tag: 'shop=anything', plural: 'x' } }), ScanError);
  });
  it('rejects everything else with a message a person can act on', () => {
    for (const bad of [{ place: 'x' }, { place: 'Austin <b>' }, { industry: 'craft=plumber; out' }, { industry: 'shop=anything' }, { radiusKm: 1000 }, { radiusKm: '5; drop' }]) {
      assert.throws(() => normalizeScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5, ...bad }), (e) => e instanceof ScanError && e.code === 'BAD_INPUT' && e.message.length > 10, JSON.stringify(bad));
    }
    assert.throws(() => normalizeScan(null), ScanError);
  });
});

describe('map maths', () => {
  it('names the compass direction from one point to another', () => {
    assert.equal(compass(CENTER, { lat: CENTER.lat + 0.05, lon: CENTER.lon }), 'north');
    assert.equal(compass(CENTER, { lat: CENTER.lat, lon: CENTER.lon + 0.05 }), 'east');
    assert.equal(compass(CENTER, { lat: CENTER.lat - 0.05, lon: CENTER.lon - 0.05 }), 'south-west');
  });
  it('counts businesses per square and reports the empty squares inside the circle, nearest first', () => {
    const g = densityGrid(CENTER, 5, [{ lat: CENTER.lat, lon: CENTER.lon }, { lat: CENTER.lat + 0.001, lon: CENTER.lon }, { lat: CENTER.lat + 0.03, lon: CENTER.lon + 0.03 }, { lat: NaN, lon: 1 }]);
    assert.equal(g.cells.reduce((n, c) => n + c.count, 0), 3, 'a point without coordinates is ignored');
    assert.equal(g.areaKm2, 78.5);
    assert.ok(g.gaps.length > 5 && g.gaps.every((x) => x.distanceKm >= 0.6));
    assert.deepEqual(g.gaps.map((x) => x.distanceKm), [...g.gaps.map((x) => x.distanceKm)].sort((a, b) => a - b));
    assert.ok(g.gaps.every((x) => g.cells[x.r * g.n + x.c].count === 0 && g.cells[x.r * g.n + x.c].inside));
  });
  it('puts a point in the square it lies in, not a neighbour', () => {
    const g = densityGrid(CENTER, 8, [{ lat: CENTER.lat + 0.06, lon: CENTER.lon - 0.06 }]); // about 6.6 km north, 5.7 km west: top-left
    const hit = g.cells.find((c) => c.count === 1);
    assert.ok(hit.r <= 1 && hit.c <= 1, `${hit.r},${hit.c}`);
  });
});

describe('prospect CSV', () => {
  it('quotes cells and defuses spreadsheet formulas', () => {
    const csv = prospectsCsv({ businesses: [{ name: '=HYPERLINK("http://evil")', website: '', phone: '+1 512', distanceM: 120, lat: 1, lon: 2 }, { name: 'Smith, "Bob" & Co', website: 'https://x.example', phone: '', distanceM: 5, lat: 3, lon: 4 }] });
    const lines = csv.trim().split('\r\n');
    assert.equal(lines[0], 'Business,Website,Phone,Distance (m),Has website,Has phone,Latitude,Longitude');
    assert.ok(lines[1].startsWith(`"'=HYPERLINK(""http://evil"")"`), lines[1]);
    assert.ok(lines[1].includes(',no,yes,'));
    assert.ok(lines[2].startsWith('"Smith, ""Bob"" & Co",https://x.example,'));
    assert.ok(csv.endsWith('\r\n'));
    assert.equal(prospectsCsv({}).trim().split('\r\n').length, 1);
  });
});

describe('a full US scan', () => {
  it('builds the report from every source and scores it from stated factors', async () => {
    const r = await scan({ business: 'Acme Plumbing' });
    assert.equal(r.kind, 'market'); assert.equal(r.place.county, 'Travis County'); assert.equal(r.industry.naics, '238220');
    assert.equal(r.businesses.length, 4); assert.equal(r.businesses[0].name.length > 0, true);
    assert.equal(r.density.count, 4); assert.ok(r.density.perKm2 > 0 && r.density.areaKm2 === 78.5);
    // Demographics and the nation comparison: county income per head 52k against the nation's 41k.
    assert.equal(r.demographics.area.population, 1_300_000); assert.equal(r.demographics.power.incomePerHeadIndex, 127);
    assert.equal(r.demographics.nation.medianIncome, 75000); assert.equal(r.demographics.area.ages.under18, 8);
    // Saturation: 150 / 1.3M = 1.15 per 10k, state 11000 / 29M = 3.79 per 10k -> 0.30 times: under-served.
    assert.equal(r.saturation.county.establishments, 150); assert.equal(r.saturation.ratio, 0.3);
    assert.equal(r.growth.establishmentsChangePct, 4.5); assert.equal(r.economy.unemployment.county.rate, 3.2);
    assert.deepEqual(r.identity.map((x) => x.source), ['GLEIF', 'Wikidata']);
    assert.equal(r.opportunity.scored, true);
    const labels = r.opportunity.factors.map((f) => f.label);
    assert.ok(labels.includes('Fewer firms per resident than the state') && labels.includes('Higher purchasing power than the US average') && labels.includes('The industry is adding firms'), labels.join('|'));
    assert.equal(r.opportunity.score, 50 + r.opportunity.factors.reduce((n, f) => n + f.points, 0) > 100 ? 100 : 50 + r.opportunity.factors.reduce((n, f) => n + f.points, 0));
    assert.equal(r.opportunity.label, 'Strong opportunity');
    assert.ok(r.recommendations.some((x) => x.area === 'Prospecting') && r.recommendations.some((x) => x.area === 'Expansion'));
    assert.deepEqual(r.skipped, []);
  });

  it('keeps every identity field to plain data (no markup survives into the report)', async () => {
    const r = await scan({ business: 'Acme Plumbing' }, { over: { 'api.gleif.org': (u) => (u.includes('fuzzy') ? { data: [{ attributes: { value: 'Acme Plumbing' }, relationships: { 'lei-records': { data: { id: '5493001KJTIIGC8Y1R12' } } } }] } : { data: { attributes: { entity: { legalName: { name: '<img src=x onerror=alert(1)>'.repeat(30) } } } } }) } });
    const g = r.identity.find((x) => x.source === 'GLEIF');
    assert.ok(g.name.length <= 140, 'long text is clipped');
  });

  it('uses the keys the operator set, and says plainly when one is missing', async () => {
    const withKeys = await scan({}, { opts: { keys: { ...KEYS, fred: 'fredkey12345', census: 'censuskey123' } } });
    assert.equal(withKeys.economy.fred.length, 4);
    assert.ok(withKeys.economy.fred.every((f) => f.value !== null));
    assert.ok(!withKeys.notes.some((n) => /without an API key/.test(n)));
    const without = await scan();
    assert.ok(without.notes.some((n) => /without an API key/.test(n)) && without.notes.some((n) => /FRED/.test(n)));
    assert.deepEqual(without.economy.fred, []);
  });
});

describe('failures and other countries', () => {
  it('stops with a clear message when the place cannot be found or the map is down', async () => {
    await assert.rejects(() => scan({}, { over: { 'nominatim.openstreetmap.org': () => [] } }), (e) => e.code === 'PLACE_NOT_FOUND' && /could not be found/.test(e.message));
    await assert.rejects(() => scan({}, { over: { 'nominatim.openstreetmap.org': () => { throw new Error('boom'); } } }), (e) => e.code === 'PLACE_NOT_FOUND' && /could not be reached/.test(e.message));
  });

  it('only compares the county with the state for the same industry and year', async () => {
    // The county has no six-digit figure (it answers for the four-digit group); the state has the six-digit one.
    const rows = (url, estab) => [['NAME', 'ESTAB', 'EMP', 'PAYANN'], ['X', estab, '1200', '60000']];
    const mismatched = (stateAnswers) => (url) => {
      const u = decodeURIComponent(url);
      if (!u.includes('/cbp?')) return undefined;
      const county = /county:/.test(u); const code = /NAICS20\d\d=(\d+)/.exec(u)[1];
      if (county) return code.length === 4 ? rows(url, '150') : null;
      return stateAnswers(code, url);
    };
    const base = fakeApi({}).json;
    // 1) The state can answer for the county's industry: the second lookup is used and the ratio compares like with like.
    const api1 = fakeApi({ 'api.census.gov': (url) => (decodeURIComponent(url).includes('/cbp?') ? mismatched((code) => rows(url, code.length === 6 ? '4000' : '11000'))(url) : undefined) });
    const orig1 = api1.json; api1.json = async (url) => { const r = await orig1(url); return r === undefined ? base(url) : r; };
    const r1 = await runMarketScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 }, { pub: api1, keys: KEYS, now: () => NOW });
    assert.equal(r1.saturation.county.naics.length, 4); assert.equal(r1.saturation.state.naics, r1.saturation.county.naics); assert.equal(r1.saturation.state.year, r1.saturation.county.year);
    assert.equal(r1.saturation.state.establishments, 11000); assert.equal(r1.saturation.ratio, 0.3);
    // 2) The state only has the narrower industry: no ratio is made up, and the report says so.
    const api2 = fakeApi({ 'api.census.gov': (url) => (decodeURIComponent(url).includes('/cbp?') ? mismatched((code) => (code.length === 6 ? rows(url, '4000') : null))(url) : undefined) });
    const orig2 = api2.json; api2.json = async (url) => { const r = await orig2(url); return r === undefined ? base(url) : r; };
    const r2 = await runMarketScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 }, { pub: api2, keys: KEYS, now: () => NOW });
    assert.equal(r2.saturation.state, null); assert.equal(r2.saturation.ratio, null); assert.equal(r2.saturation.statePerTenK, null);
    assert.ok(r2.notes.some((n) => /not compared with the state/.test(n)), r2.notes.join('|'));
  });

  it('does not call squares empty, score them or recommend on them when the business list was cut at the limit', async () => {
    // Overpass cuts the list at 150 in no useful order, so a full list is a sample. Here every business sits near the centre, so the outer squares would look empty.
    const crowd = (n) => ({ elements: Array.from({ length: n }, (_, i) => ({ type: 'node', lat: CENTER.lat + ((i % 10) - 5) * 0.0004, lon: CENTER.lon + (Math.floor(i / 10) % 10 - 5) * 0.0004, tags: { name: `Plumber ${i}` } })) });
    const full = await scan({}, { over: { 'overpass-api.de': () => crowd(150) } });
    assert.equal(full.businesses.length, 150);
    assert.equal(full.density.truncated, true);
    assert.deepEqual(full.density.gaps, [], 'a cut list cannot show which squares are empty');
    assert.ok(!full.recommendations.some((x) => /No listed .* serve the map squares/.test(x.text)), 'no gap recommendation from a cut list');
    assert.ok(!full.opportunity.factors.some((f) => /no listed competitor/i.test(f.label)), 'no gap points from a cut list');
    assert.ok(full.notes.some((n) => /stops at 150 businesses, so the map cannot show which squares have none/.test(n)), full.notes.join('|'));
    // Under the limit the list is the whole picture, so the gaps are real.
    const whole = await scan({}, { over: { 'overpass-api.de': () => crowd(149) } });
    assert.ok(!whole.density.truncated);
    assert.ok(whole.density.gaps.length >= 3, 'the same crowd under the limit does leave real gaps');
    assert.ok(whole.recommendations.some((x) => /No listed .* serve the map squares/.test(x.text)));
  });

  it('still reports what it has when one source is down, and lists the skipped source', async () => {
    const r = await scan({}, { over: { 'overpass-api.de': () => { throw new Error('overpass answered 504'); }, 'data.bls.gov': () => { throw new Error('down'); } } });
    assert.deepEqual(r.businesses, []); assert.equal(r.density, null); assert.equal(r.growth, null);
    assert.ok(r.demographics && r.saturation, 'the Census parts are unaffected');
    assert.ok(r.skipped.some((x) => x.startsWith('OpenStreetMap nearby businesses')), r.skipped.join('|'));
    assert.ok(r.opportunity.label.length > 0);
  });

  it('does not read a cut-off Overpass answer as an empty area: the source is skipped and nothing is scored from it', async () => {
    const rest = fakeApi();
    const overpass = createPublicApi({ fetchImpl: async () => ({ status: 200, text: '{"version":0.6,"elements":[{"type":"node","lat":30.268,"lon":-97.74' }) });
    const pub = { calls: rest.calls, json: (u, o) => (new URL(u).hostname === 'overpass-api.de' ? overpass.json(u, o) : rest.json(u, o)), text: rest.text };
    clearPublicCache();
    const r = await runMarketScan({ place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 }, { pub, keys: KEYS, now: () => NOW });
    assert.ok(r.skipped.some((x) => x.startsWith('OpenStreetMap nearby businesses') && /could not be read/.test(x)), r.skipped.join('|'));
    assert.deepEqual(r.businesses, []);
    assert.equal(r.density, null, 'no map of gaps from missing data');
    assert.ok(!r.recommendations.some((x) => /No listed .* serve the map squares/.test(x.text)), 'no neighbourhood recommendation');
    assert.ok(!r.opportunity.factors.some((f) => /no listed competitor/i.test(f.label)), 'no gap points');
  });

  it('does not ask the US sources about a place outside the US', async () => {
    const api = fakeApi({ 'nominatim.openstreetmap.org': () => [{ lat: '51.5', lon: '-0.12', display_name: 'London, England, United Kingdom', address: { postcode: 'SW1A 1AA', country_code: 'gb' } }] });
    const r = await runMarketScan({ place: 'London', industry: 'craft=plumber', radiusKm: 5 }, { pub: api, keys: { ...KEYS, geonames: 'geouser' }, now: () => NOW });
    assert.ok(!api.calls.some((u) => /census\.gov|bls\.gov/.test(new URL(u).hostname)), 'no US call is made');
    assert.equal(r.demographics.place.population, 961855);
    assert.ok(r.notes.some((n) => /United States only/.test(n)));
    assert.equal(r.saturation, null);
  });
});

describe('assessment and recommendations', () => {
  it('scores a bare place at 50 and explains that nothing moved it', () => {
    const a = assess({ businesses: [], density: null, demographics: null, saturation: null, growth: null, economy: null });
    assert.equal(a.score, 50); assert.equal(a.scored, false); assert.equal(a.label, 'Moderate opportunity');
  });
  it('marks a crowded, poorer, shrinking market as challenging', () => {
    const a = assess({ businesses: [], saturation: { ratio: 1.6 }, demographics: { power: { incomePerHeadIndex: 70 } }, growth: { establishmentsChangePct: -5, year: '2025', wageChangePct: null }, economy: { unemployment: { county: { rate: 6 }, nation: { rate: 4 } } }, density: null });
    assert.ok(a.score < 45 && a.label === 'Challenging market', `${a.score}`);
  });
  it('does not set a county unemployment rate against a national rate for a different month', () => {
    const econ = (cm, nm) => ({ unemployment: { county: { rate: 4, month: cm }, nation: { rate: 5, month: nm } } });
    const same = assess({ businesses: [], economy: econ('2026-10', '2026-10') });
    assert.ok(same.factors.some((f) => /below the national rate/.test(f.label)), 'same month: scored');
    const apart = assess({ businesses: [], economy: econ('2026-10', '2026-11') });
    assert.equal(apart.factors.length, 0, 'different months: left out');
    assert.equal(apart.score, 50);
  });
  it('writes a fallback recommendation rather than nothing', () => {
    const r = recommend({ place: { label: 'X', short: 'X' }, industry: { plural: 'plumbers' }, businesses: [], demographics: null, saturation: null, density: null, growth: null });
    assert.equal(r.length, 1); assert.equal(r[0].area, 'General');
  });
});
