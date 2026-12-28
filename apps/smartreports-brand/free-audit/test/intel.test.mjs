import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as i from '../src/public/intel.mjs';
import { createPublicApi, clearPublicCache } from '../src/public/api.mjs';

const NOW = Date.parse('2026-12-17T12:00:00Z');

/** A fake of the public services keyed by host. `json` answers parsed JSON, `text` a body; every URL asked is recorded. */
function fake(answers = {}) {
  const calls = [];
  const pick = (url, kind) => { const h = new URL(url).hostname; calls.push(url); const a = answers[h]; return a ? a(url, kind) : null; };
  return { calls, json: async (url) => pick(url, 'json'), text: async (url) => pick(url, 'text') };
}

describe('Census geography and demographics', () => {
  it('reads the county and state FIPS from the Census geocoder', async () => {
    const api = fake({ 'geocoding.geo.census.gov': () => ({ result: { geographies: { Counties: [{ STATE: '48', COUNTY: '453', BASENAME: 'Travis', NAME: 'Travis County' }], States: [{ STATE: '48', NAME: 'Texas', STUSAB: 'TX' }] } } }) });
    const g = await i.censusGeography(api, { lat: 30.27, lon: -97.74 });
    assert.deepEqual(g, { stateFips: '48', countyFips: '453', fips: '48453', county: 'Travis', countyName: 'Travis County', state: 'Texas', stateCode: 'TX' });
    assert.equal(await i.censusGeography(fake({ 'geocoding.geo.census.gov': () => ({ result: { geographies: {} } }) }), { lat: 1, lon: 2 }), null);
    assert.equal(await i.censusGeography(api, { lat: NaN, lon: 1 }), null);
  });

  it('builds a profile with the age mix from two calls, and ignores the Census "no data" negatives', async () => {
    const asked = [];
    const api = fake({ 'api.census.gov': (url) => {
      asked.push(url);
      const get = decodeURIComponent(/get=([^&]+)/.exec(url)[1]).split(',');
      // Every B01001 count is 10, the total is 1000, so each age share is the width of the band in people (x2 for both sexes) over 1000.
      if (get.includes('B01001_001E')) return [get, ['Travis County', ...get.slice(1).map((v) => (v === 'B01001_001E' ? '1000' : '10'))]];
      const vals = { B01003_001E: '1300000', B19013_001E: '82000', B01002_001E: '34.5', B19301_001E: '48000', B25077_001E: '-666666666', B11001_001E: '520000', B17001_001E: '1000', B17001_002E: '120', B15003_001E: '1000', B15003_022E: '200', B15003_023E: '100', B15003_024E: '30', B15003_025E: '20', B25003_001E: '500', B25003_002E: '250' };
      return [get, ['Travis County', ...get.slice(1).map((v) => vals[v])]];
    } });
    const p = await i.acsProfile(api, { for: 'county:453', in: 'state:48' }, { key: 'abc12345', year: '2023' });
    assert.equal(p.population, 1300000); assert.equal(p.medianIncome, 82000); assert.equal(p.medianAge, 34.5);
    assert.equal(p.medianHomeValue, null, 'a Census "no data" value is not a number to show');
    assert.equal(p.povertyPct, 12); assert.equal(p.bachelorsPct, 35); assert.equal(p.ownerPct, 50);
    // 24 age cells per sex-band: under18 = 4 male + 4 female cells = 8 x 10 = 80 -> 8%.
    assert.equal(p.ages.under18, 8); assert.ok(p.ages.age65plus > 0);
    assert.equal(asked.length, 2, 'the variables are split over two requests (the limit is 50 each)');
    assert.ok(asked.every((u) => decodeURIComponent(/get=([^&]+)/.exec(u)[1]).split(',').length <= 50));
    assert.ok(asked.every((u) => u.includes('key=abc12345')));
    assert.equal(await i.acsProfile(fake({ 'api.census.gov': () => null }), { for: 'county:001', in: 'state:01' }), null);
  });

  it('asks without a key when none is set', async () => {
    const api = fake({ 'api.census.gov': () => null });
    await i.acsProfile(api, { for: 'us:1' });
    assert.ok(api.calls.length >= 1 && api.calls.every((u) => !u.includes('key=')));
  });

  it('compares a place with the nation as an index where 100 is the national figure', () => {
    const p = i.purchasingPower({ perCapitaIncome: 60000, medianIncome: 90000, medianHomeValue: 500000, population: 1000 }, { perCapitaIncome: 40000, medianIncome: 75000, medianHomeValue: 400000 });
    assert.deepEqual(p, { incomePerHeadIndex: 150, householdIncomeIndex: 120, homeValueIndex: 125, totalResidentIncome: 60_000_000 });
    assert.equal(i.purchasingPower(null, {}), null);
    assert.equal(i.purchasingPower({ perCapitaIncome: null, medianIncome: 1, medianHomeValue: null, population: null }, null).incomePerHeadIndex, null);
  });
});

describe('County Business Patterns', () => {
  const cbp = (head, row) => [head, row];
  it('reads establishments, employees and payroll, converting payroll from thousands', async () => {
    const api = fake({ 'api.census.gov': () => cbp(['NAME', 'ESTAB', 'EMP', 'PAYANN', 'NAICS2022', 'LFO', 'EMPSZES', 'state', 'county'], ['Travis County, Texas', '210', '1500', '90000', '238220', '001', '001', '48', '453']) });
    const r = await i.countyBusinessPatterns(api, { stateFips: '48', countyFips: '453', naics: '238220', key: 'k1234567' });
    assert.deepEqual(r, { year: '2023', naics: '238220', establishments: 210, employees: 1500, annualPayroll: 90_000_000, payPerEmployee: 60000 });
    assert.match(api.calls[0], /\/data\/2023\/cbp\?/); assert.match(api.calls[0], /NAICS2022=238220/); assert.match(api.calls[0], /LFO=001&EMPSZES=001/);
  });

  it('falls back to the earlier release and the four-digit group when the first answers nothing', async () => {
    const api = fake({ 'api.census.gov': (url) => (/\/data\/2022\//.test(url) && /NAICS2017=2382\b/.test(url)
      ? [['NAME', 'ESTAB', 'EMP', 'PAYANN'], ['x', '40', '0', '0']] : null) });
    const r = await i.countyBusinessPatterns(api, { stateFips: '48', countyFips: '453', naics: '238220' });
    assert.equal(r.year, '2022'); assert.equal(r.naics, '2382'); assert.equal(r.establishments, 40);
    assert.equal(r.employees, null, 'a withheld employee count is not shown as zero'); assert.equal(r.payPerEmployee, null);
  });

  it('refuses malformed codes and returns null when nothing is published', async () => {
    const api = fake({});
    assert.equal(await i.countyBusinessPatterns(api, { stateFips: '4', countyFips: '453', naics: '238220' }), null);
    assert.equal(await i.countyBusinessPatterns(api, { stateFips: '48', countyFips: '453', naics: '23x' }), null);
    assert.equal(api.calls.length, 0);
    assert.equal(await i.countyBusinessPatterns(api, { stateFips: '48', countyFips: '453', naics: '238220' }), null);
    assert.equal(await i.stateBusinessPatterns(api, { stateFips: '48', naics: '238220' }), null);
  });

  it('reads the state-level figure', async () => {
    const api = fake({ 'api.census.gov': () => [['NAME', 'ESTAB', 'EMP'], ['Texas', '9000', '70000']] });
    assert.deepEqual(await i.stateBusinessPatterns(api, { stateFips: '48', naics: '238220' }), { year: '2023', naics: '238220', establishments: 9000, employees: 70000 });
  });
});

describe('BLS wages and unemployment', () => {
  it('parses CSV with quotes and CRLF', () => {
    assert.deepEqual(i.parseCsv('a,b,c\r\n"x,y","he said ""hi""",3\r\n'), [['a', 'b', 'c'], ['x,y', 'he said "hi"', '3']]);
    assert.equal(i.parseCsv('a\n1\n2\n3\n', 2).length, 2, 'a huge file is cut at the row limit');
  });

  const CEW = (rows) => ['area_fips,own_code,industry_code,agglvl_code,size_code,year,qtr,disclosure_code,annual_avg_estabs,annual_avg_emplvl,annual_avg_wkly_wage,oty_annual_avg_estabs_pct_chg,oty_annual_avg_emplvl_pct_chg,oty_annual_avg_wkly_wage_pct_chg', ...rows].join('\n');

  it('finds the private-sector row for the industry, newest year first', async () => {
    const tried = [];
    const api = fake({ 'data.bls.gov': (url) => {
      tried.push(url);
      if (url.includes('/2025/')) return null; // not out yet
      return CEW(['48453,5,238220,78,0,2024,A,,210,1500,1450,2.5,-1.2,4.0', '48453,1,238220,78,0,2024,A,,1,1,1,0,0,0']);
    } });
    const r = await i.qcewIndustry(api, { fips: '48453', naics: '238220', now: () => NOW });
    assert.deepEqual(r, { year: '2024', naics: '238220', establishments: 210, employees: 1500, weeklyWage: 1450, establishmentsChangePct: 2.5, employmentChangePct: -1.2, wageChangePct: 4 });
    assert.match(tried[0], /\/2025\/a\/area\/48453\.csv$/); assert.match(tried[1], /\/2024\//);
  });

  it('uses the four-digit group when the six-digit row is withheld, and returns null for a file without the columns', async () => {
    const api = fake({ 'data.bls.gov': () => CEW(['48453,5,2382,76,0,2024,A,,300,2500,1500,,,']) });
    const r = await i.qcewIndustry(api, { fips: '48453', naics: '238220', now: () => NOW });
    assert.equal(r.naics, '2382'); assert.equal(r.establishmentsChangePct, null);
    assert.equal(await i.qcewIndustry(fake({ 'data.bls.gov': () => 'nope\n1' }), { fips: '48453', naics: '238220', now: () => NOW }), null);
    assert.equal(await i.qcewIndustry(fake({}), { fips: '4845', naics: '238220', now: () => NOW }), null);
  });

  it('reads the county and national unemployment rate with the value a year earlier', async () => {
    const series = (rate, yearAgo) => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: [{ year: '2026', period: 'M09', value: rate }, { year: '2025', period: 'M09', value: yearAgo }] }] } });
    const api = fake({ 'api.bls.gov': (url) => (url.includes('LAUCN48453') ? series('3.4', '3.1') : series('4.1', '4.0')) });
    const r = await i.unemployment(api, { fips: '48453' });
    assert.deepEqual(r, { county: { month: '2026-09', rate: 3.4, yearAgo: 3.1 }, nation: { month: '2026-09', rate: 4.1, yearAgo: 4 } });
    assert.ok(api.calls.every((u) => u.includes('/v1/') && !u.includes('registrationkey')), 'without a key the keyless v1 service is used');
    const keyed = fake({ 'api.bls.gov': () => series('3', '3') });
    await i.unemployment(keyed, { fips: '48453', key: 'blskey1234' });
    assert.ok(keyed.calls.every((u) => u.includes('/v2/') && u.includes('registrationkey=blskey1234')));
    await assert.rejects(() => i.unemployment(fake({ 'api.bls.gov': () => ({ status: 'REQUEST_NOT_PROCESSED' }) }), { fips: '48453' }), /BLS did not return data/);
  });

  it('reads both series for the latest month they share, so the county and national rates are for the same month', async () => {
    const rows = (list) => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: list.map(([year, period, value]) => ({ year, period, value })) }] } });
    // The national series already has November; the county series stops at October.
    const api = fake({ 'api.bls.gov': (url) => (url.includes('LAUCN48453')
      ? rows([['2026', 'M10', '4.0'], ['2026', 'M09', '3.9'], ['2025', 'M10', '3.6']])
      : rows([['2026', 'M11', '5.0'], ['2026', 'M10', '4.0'], ['2026', 'M09', '4.1'], ['2025', 'M10', '4.2']])) });
    const r = await i.unemployment(api, { fips: '48453' });
    assert.deepEqual(r, { county: { month: '2026-10', rate: 4, yearAgo: 3.6 }, nation: { month: '2026-10', rate: 4, yearAgo: 4.2 } });
  });

  it('keeps each series own latest month when they share none, and still reports a single series', async () => {
    const rows = (list) => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: list.map(([year, period, value]) => ({ year, period, value })) }] } });
    const apart = fake({ 'api.bls.gov': (url) => (url.includes('LAUCN48453') ? rows([['2026', 'M02', '3.0']]) : rows([['2026', 'M11', '5.0']])) });
    const r = await i.unemployment(apart, { fips: '48453' });
    assert.equal(r.county.month, '2026-02'); assert.equal(r.nation.month, '2026-11');
    const onlyNation = fake({ 'api.bls.gov': (url) => (url.includes('LAUCN48453') ? { status: 'REQUEST_SUCCEEDED', Results: { series: [{ data: [] }] } } : rows([['2026', 'M11', '5.0']])) });
    const n = await i.unemployment(onlyNation, { fips: '48453' });
    assert.equal(n.county, undefined); assert.equal(n.nation.rate, 5);
  });
});

describe('Wikidata, GLEIF and SEC EDGAR records', () => {
  it('reads a company entity and resolves the names of the linked items', async () => {
    const entity = { claims: {
      P31: [{ mainsnak: { datavalue: { value: { id: 'Q4830453' } } } }], P452: [{ mainsnak: { datavalue: { value: { id: 'Q11016' } } } }],
      P159: [{ mainsnak: { datavalue: { value: { id: 'Q16559' } } } }], P749: [{ mainsnak: { datavalue: { value: { id: 'Q1' } } } }],
      P571: [{ mainsnak: { datavalue: { value: { time: '+1994-07-05T00:00:00Z' } } } }], P1128: [{ mainsnak: { datavalue: { value: { amount: '+1525000' } } } }],
      P2139: [{ mainsnak: { datavalue: { value: { amount: '+574785000000' } } } }], P856: [{ mainsnak: { datavalue: { value: 'https://acme.example/' } } }],
    }, labels: { en: { value: 'Acme' } }, descriptions: { en: { value: 'a company' } } };
    const labels = { Q4830453: 'business', Q11016: 'e-commerce', Q16559: 'Seattle', Q1: 'Parent Co' };
    const api = fake({ 'www.wikidata.org': (url) => {
      if (url.includes('ids=Q42&')) return { entities: { Q42: entity } };
      const ids = decodeURIComponent(/ids=([^&]+)/.exec(url)[1]).split('|');
      return { entities: Object.fromEntries(ids.map((id) => [id, { labels: { en: { value: labels[id] } } }])) };
    } });
    const e = await i.wikidataEntity(api, 'Q42');
    assert.equal(e.founded, 1994); assert.equal(e.employees, 1525000); assert.equal(e.revenue, 574785000000); assert.equal(e.website, 'https://acme.example/');
    assert.deepEqual(e.industries, ['e-commerce']); assert.deepEqual(e.headquarters, ['Seattle']); assert.deepEqual(e.parents, ['Parent Co']); assert.deepEqual(e.types, ['business']);
    assert.equal(await i.wikidataEntity(api, 'not-an-id'), null);
    assert.equal(await i.wikidataEntity(fake({ 'www.wikidata.org': () => ({ entities: { Q9: { missing: '' } } }) }), 'Q9'), null);
  });

  it('refuses a javascript: website claim', async () => {
    const api = fake({ 'www.wikidata.org': () => ({ entities: { Q5: { claims: { P856: [{ mainsnak: { datavalue: { value: 'javascript:alert(1)' } } }] } } } }) });
    assert.equal((await i.wikidataEntity(api, 'Q5')).website, '');
  });

  it('reads a GLEIF record and rejects a malformed LEI', async () => {
    const api = fake({ 'api.gleif.org': () => ({ data: { attributes: { entity: { legalName: { name: 'ACME LLC' }, status: 'ACTIVE', jurisdiction: 'US-TX', legalForm: { id: 'HZEH' }, category: 'GENERAL', legalAddress: { city: 'Austin', region: 'US-TX', country: 'US' } }, registration: { initialRegistrationDate: '2015-03-01T00:00:00Z', nextRenewalDate: '2027-03-01T00:00:00Z', status: 'ISSUED' } } } }) });
    const r = await i.gleifRecord(api, '5493001KJTIIGC8Y1R12');
    assert.equal(r.name, 'ACME LLC'); assert.equal(r.status, 'ACTIVE'); assert.equal(r.city, 'Austin'); assert.equal(r.registrationStatus, 'ISSUED');
    assert.equal(await i.gleifRecord(api, 'short'), null);
    assert.equal(await i.gleifRecord(fake({ 'api.gleif.org': () => ({ data: { attributes: {} } }) }), '5493001KJTIIGC8Y1R12'), null);
  });

  it('reads an SEC company profile and its latest full-year figures', async () => {
    const fy = (end, val, form = '10-K') => ({ start: `${end.slice(0, 4)}-01-01`, end, val, fy: Number(end.slice(0, 4)), fp: 'FY', form });
    const api = fake({ 'data.sec.gov': (url) => {
      if (url.includes('/submissions/')) return { name: 'ACME CORP', tickers: ['ACME'], exchanges: ['Nasdaq'], sicDescription: 'Services-Prepackaged Software', fiscalYearEnd: '1231', filings: { recent: { form: ['8-K', '10-K', 'CORRESP'], filingDate: ['2026-02-01', '2026-01-15', '2026-01-10'] } } };
      if (url.includes('/Revenues.json')) return { units: { USD: [fy('2024-12-31', 900), fy('2025-12-31', 1000), { end: '2025-09-30', val: 5, fp: 'Q3', form: '10-Q' }] } };
      if (url.includes('NetIncomeLoss')) return { units: { USD: [fy('2025-12-31', 120)] } };
      return null;
    } });
    const r = await i.edgarCompany(api, 12345);
    assert.equal(r.cik, '0000012345'); assert.deepEqual(r.tickers, ['ACME']); assert.equal(r.industry, 'Services-Prepackaged Software');
    assert.deepEqual(r.revenue, { value: 1000, end: '2025-12-31', fiscalYear: 2025 }); assert.equal(r.netIncome.value, 120); assert.equal(r.assets, null);
    assert.deepEqual(r.filings, [{ form: '8-K', date: '2026-02-01' }, { form: '10-K', date: '2026-01-15' }], 'only recognised filing types are listed');
    assert.equal(await i.edgarCompany(api, 'abc'), null);
    assert.equal(await i.edgarCompany(fake({}), 5), null);
  });

  it('takes the full-year figure, not the fourth quarter a 10-K also carries, whatever order the rows come in', async () => {
    const row = (o) => ({ fp: 'FY', form: '10-K', fy: 2025, ...o });
    const annual = row({ start: '2025-01-01', end: '2025-12-31', val: 1000, filed: '2026-02-10' });
    const q4 = row({ start: '2025-10-01', end: '2025-12-31', val: 250, filed: '2026-02-10' });
    const earlier = row({ start: '2024-01-01', end: '2024-12-31', val: 900, fy: 2024, filed: '2025-02-10' });
    const assets = row({ end: '2025-12-31', val: 5000, filed: '2026-02-10' }); // a balance-sheet figure has no start date
    const make = (rows) => fake({ 'data.sec.gov': (url) => {
      if (url.includes('/submissions/')) return { name: 'ACME CORP', filings: { recent: { form: [], filingDate: [] } } };
      if (url.includes('/Revenues.json') || url.includes('NetIncomeLoss')) return { units: { USD: rows } };
      if (url.includes('/Assets.json')) return { units: { USD: [assets] } };
      return null;
    } });
    for (const rows of [[annual, q4, earlier], [q4, earlier, annual], [earlier, q4, annual]]) {
      const r = await i.edgarCompany(make(rows), 12345);
      assert.equal(r.revenue.value, 1000, `order ${rows.map((x) => x.val)}`);
      assert.equal(r.netIncome.value, 1000);
      assert.equal(r.assets.value, 5000, 'an instant fact is still read');
    }
    // A fourth quarter on its own is not a year: with nothing else there is no annual figure at all.
    assert.equal((await i.edgarCompany(make([q4]), 12345)).revenue, null);
    // An amended filing for the same year replaces the original, and the choice does not depend on row order.
    const amended = { ...annual, val: 1100, form: '10-K/A', filed: '2026-04-01' };
    for (const rows of [[annual, amended], [amended, annual]]) assert.equal((await i.edgarCompany(make(rows), 12345)).revenue.value, 1100);
  });
});

describe('Mozilla HTTP Observatory', () => {
  it('posts the scan with the host in the query string and reads the grade', async () => {
    const urls = [];
    const api = { json: async (url, o) => { urls.push([url, o && o.method]); return { id: 1, grade: 'B+', score: 75, tests_passed: 8, tests_failed: 2, tests_quantity: 10, details_url: 'https://developer.mozilla.org/en-US/observatory/analyze?host=example.com' }; } };
    assert.deepEqual(await i.observatory(api, 'example.com'), { grade: 'B+', score: 75, testsPassed: 8, testsFailed: 2, testsTotal: 10, detailsUrl: 'https://developer.mozilla.org/en-US/observatory/analyze?host=example.com' });
    assert.deepEqual(urls, [['https://observatory-api.mdn.mozilla.net/api/v2/scan?host=example.com', 'POST']]);
  });

  it('refuses a host that is not a hostname, an unknown grade, and a details link off Mozilla', async () => {
    const api = { json: async () => ({ scan: { grade: 'A', details_url: 'https://evil.example/x' } }) };
    assert.equal(await i.observatory(api, 'localhost'), null);
    assert.equal(await i.observatory(api, 'a b.com'), null);
    assert.equal((await i.observatory(api, 'example.com')).detailsUrl, '', 'a link that is not on Mozilla is dropped');
    assert.equal(await i.observatory({ json: async () => ({ grade: 'Z' }) }, 'example.com'), null);
  });
});

describe('the public client', () => {
  it('sends POST and reads text bodies, applies per-host headers and spaces calls to a host', async () => {
    clearPublicCache();
    const seen = [];
    let t = 0; const waits = [];
    const api = createPublicApi({
      now: () => t, wait: async (ms) => { waits.push(ms); t += ms; }, gaps: { 'data.sec.gov': 200 },
      hostHeaders: { 'data.sec.gov': { 'user-agent': 'SmartReports ops@example.com' } },
      fetchImpl: async (url, o) => { seen.push({ url, method: o.method, ua: o.headers['user-agent'], maxBytes: o.maxBytes }); return { status: 200, text: url.endsWith('.csv') ? 'a,b\n1,2' : '{"ok":true}' }; },
    });
    assert.deepEqual(await api.json('https://data.sec.gov/one', { method: 'POST' }), { ok: true });
    assert.equal(await api.text('https://data.bls.gov/x.csv'), 'a,b\n1,2');
    await api.json('https://data.sec.gov/two');
    assert.equal(seen[0].method, 'POST'); assert.equal(seen[0].ua, 'SmartReports ops@example.com');
    assert.notEqual(seen[1].ua, 'SmartReports ops@example.com', 'the contact string goes to the SEC only');
    assert.equal(seen[1].maxBytes, 4_000_000);
    assert.deepEqual(waits, [200, 200], 'each call to the SEC waits out its gap (the first starts a fresh clock)');
    clearPublicCache();
  });
});
