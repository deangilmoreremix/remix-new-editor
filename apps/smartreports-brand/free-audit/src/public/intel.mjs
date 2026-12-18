// Market and identity sources for the market scan and the public footprint: US Census (geography, demographics, County Business Patterns),
// BLS (county employment and wages, local unemployment), Wikidata and GLEIF records, SEC EDGAR filings and the Mozilla HTTP Observatory.
// Every function takes the guarded client from api.mjs, never throws for "nothing found" (it returns null) and reads other people's servers
// defensively: each field is type-checked and clipped. The Census and BLS keys are optional (without one these services allow low volumes);
// a key only travels to its own service and is never written into a result.
import { q } from './api.mjs';

const str = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
const pos = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
const DAY = 24 * 3_600_000;
const SLOW = { ttl: DAY / 2 };
const round1 = (n) => Math.round(n * 10) / 10;

// The NAICS industry code for each map category in public/sources.mjs (keyed by its OpenStreetMap tag), so the same business kind can be looked up in
// County Business Patterns and the BLS wage data. Six digits where the category is one industry; the four-digit group is the fallback.
export const NAICS_BY_TAG = {
  'craft=plumber': '238220', 'craft=electrician': '238210', 'craft=hvac': '238220', 'craft=roofer': '238160', 'craft=locksmith': '561622', 'craft=carpenter': '238350',
  'craft=painter': '238320', 'craft=gardener': '561730', 'office=cleaning': '561720', 'amenity=dentist': '621210', 'amenity=veterinary': '541940', 'amenity=clinic': '621111',
  'amenity=pharmacy': '446110', 'amenity=restaurant': '722511', 'amenity=cafe': '722515', 'amenity=pub': '722410', 'shop=bakery': '311811', 'shop=florist': '459310',
  'shop=hairdresser': '812112', 'shop=beauty': '812112', 'shop=car_repair': '811111', 'shop=car': '441110', 'office=lawyer': '541110', 'office=accountant': '541211',
  'office=estate_agent': '531210', 'office=insurance': '524210', 'leisure=fitness_centre': '713940', 'craft=photographer': '541921',
};
export const naicsFor = (tag) => NAICS_BY_TAG[tag] || null;

/** US state and county (FIPS codes) for a point, from the Census Bureau's own geocoder. Null outside the US or when it has no answer. */
export async function censusGeography(api, geo) {
  if (!geo || !Number.isFinite(geo.lat) || !Number.isFinite(geo.lon)) return null;
  const r = await api.json(`https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${geo.lon}&y=${geo.lat}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`, SLOW);
  const g = obj(obj(r && r.result).geographies);
  const county = obj(arr(g.Counties)[0]); const state = obj(arr(g.States)[0]);
  const stateFips = str(county.STATE || state.STATE, 2); const countyFips = str(county.COUNTY, 3);
  if (!/^\d{2}$/.test(stateFips) || !/^\d{3}$/.test(countyFips)) return null;
  return { stateFips, countyFips, fips: stateFips + countyFips, county: str(county.BASENAME || county.NAME, 60), countyName: str(county.NAME, 80), state: str(state.NAME, 40), stateCode: str(state.STUSAB, 2) };
}

// American Community Survey 5-year variables read for the demographic profile. The age groups come from the sex-by-age table B01001
// (male 003-025, female 027-049): under 18, 18-34, 35-54, 55-64 and 65 and over.
const AGE_BANDS = [['under18', [3, 6], [27, 30]], ['age18to34', [7, 12], [31, 36]], ['age35to54', [13, 16], [37, 40]], ['age55to64', [17, 19], [41, 43]], ['age65plus', [20, 25], [44, 49]]];
const v2 = (n) => `B01001_${String(n).padStart(3, '0')}E`;
const BASE_VARS = ['B01003_001E', 'B19013_001E', 'B01002_001E', 'B19301_001E', 'B25077_001E', 'B11001_001E', 'B17001_001E', 'B17001_002E', 'B15003_001E', 'B15003_022E', 'B15003_023E', 'B15003_024E', 'B15003_025E', 'B25003_001E', 'B25003_002E'];
const AGE_VARS = ['B01001_001E', ...AGE_BANDS.flatMap(([, m, f]) => { const out = []; for (let i = m[0]; i <= m[1]; i++) out.push(v2(i)); for (let i = f[0]; i <= f[1]; i++) out.push(v2(i)); return out; })];

function readProfile(vars, row) {
  const g = (name) => row[vars.indexOf(name) + 1];
  const population = pos(g('B01003_001E'));
  const profile = {
    population, medianIncome: pos(g('B19013_001E')), medianAge: pos(g('B01002_001E')), perCapitaIncome: pos(g('B19301_001E')), medianHomeValue: pos(g('B25077_001E')),
    households: pos(g('B11001_001E')), povertyPct: null, bachelorsPct: null, ownerPct: null,
  };
  const pu = pos(g('B17001_001E')); const pb = num(g('B17001_002E'));
  if (pu && pb !== null && pb >= 0) profile.povertyPct = round1((pb / pu) * 100);
  const eu = pos(g('B15003_001E'));
  if (eu) { const b = [22, 23, 24, 25].reduce((n, i) => n + (num(g(`B15003_0${i}E`)) || 0), 0); profile.bachelorsPct = round1((b / eu) * 100); }
  const hu = pos(g('B25003_001E')); const ho = num(g('B25003_002E'));
  if (hu && ho !== null && ho >= 0) profile.ownerPct = round1((ho / hu) * 100);
  return profile;
}

function readAges(vars, row) {
  const g = (name) => num(row[vars.indexOf(name) + 1]);
  const total = g('B01001_001E');
  if (!total || total <= 0) return null;
  const out = {};
  for (const [id, m, f] of AGE_BANDS) {
    let sum = 0;
    for (let i = m[0]; i <= m[1]; i++) sum += g(v2(i)) || 0;
    for (let i = f[0]; i <= f[1]; i++) sum += g(v2(i)) || 0;
    out[id] = round1((sum / total) * 100);
  }
  return out;
}

async function acsGet(api, year, vars, forClause, key) {
  const k = key ? `&key=${q(key)}` : '';
  const r = await api.json(`https://api.census.gov/data/${q(year)}/acs/acs5?get=NAME,${vars.join(',')}&for=${q(forClause.for)}${forClause.in ? `&in=${q(forClause.in)}` : ''}${k}`, SLOW);
  const rows = Array.isArray(r) ? r : null;
  return rows && Array.isArray(rows[1]) ? { name: str(rows[1][0], 100), vars, row: rows[1] } : null;
}

/**
 * The demographic profile of one place: population, median income and age, households, poverty, education, home values and the age mix.
 * `place` is { for, in } as the Census API takes it ("county:001" / "state:06", "zip code tabulation area:94110", "us:1"). Returns null when the place is unknown.
 * The two calls are separate because one request may not name more than 50 variables.
 */
export async function acsProfile(api, place, { key = '', year = '2023' } = {}) {
  const base = await acsGet(api, year, BASE_VARS, place, key);
  if (!base) return null;
  const profile = { name: base.name, year, ...readProfile(base.vars, base.row), ages: null };
  try { const a = await acsGet(api, year, AGE_VARS, place, key); if (a) profile.ages = readAges(a.vars, a.row); } catch { /* the rest of the profile still stands */ }
  return profile.population === null && profile.medianIncome === null ? null : profile;
}

/**
 * A purchasing-power read-out against the nation: how this place's income per head and household income compare (100 = the US figure), and a rough
 * total of the money residents earn (income per head times population). It is an indicator for comparing places, not a spending forecast.
 */
export function purchasingPower(local, national) {
  if (!local) return null;
  const idx = (a, b) => (a && b ? Math.round((a / b) * 100) : null);
  const total = local.perCapitaIncome && local.population ? Math.round(local.perCapitaIncome * local.population) : null;
  return {
    incomePerHeadIndex: idx(local.perCapitaIncome, national && national.perCapitaIncome), householdIncomeIndex: idx(local.medianIncome, national && national.medianIncome),
    homeValueIndex: idx(local.medianHomeValue, national && national.medianHomeValue), totalResidentIncome: total,
  };
}

/**
 * County Business Patterns: how many businesses of an industry operate in a county, how many people they employ and what they pay.
 * Tries the newest release first (NAICS 2022 codes) and falls back to the earlier one; tries the six-digit industry, then its four-digit group.
 */
export async function countyBusinessPatterns(api, { stateFips, countyFips, naics, key = '', years = [['2023', 'NAICS2022'], ['2022', 'NAICS2017']] }) {
  if (!/^\d{2}$/.test(stateFips) || !/^\d{3}$/.test(countyFips) || !/^\d{4,6}$/.test(naics || '')) return null;
  const k = key ? `&key=${q(key)}` : '';
  for (const code of [...new Set([naics, naics.slice(0, 4)])]) {
    for (const [year, variable] of years) {
      let r = null;
      try { r = await api.json(`https://api.census.gov/data/${year}/cbp?get=NAME,ESTAB,EMP,PAYANN&for=${q(`county:${countyFips}`)}&in=${q(`state:${stateFips}`)}&${variable}=${code}&LFO=001&EMPSZES=001${k}`, SLOW); } catch { r = null; }
      const rows = Array.isArray(r) ? r : null;
      const head = rows && Array.isArray(rows[0]) ? rows[0] : null; const row = rows && Array.isArray(rows[1]) ? rows[1] : null;
      if (!head || !row) continue;
      const at = (n) => row[head.indexOf(n)];
      const estab = num(at('ESTAB'));
      if (estab === null || estab <= 0) continue;
      // EMP and PAYANN are withheld (0 or flagged) for small counts; PAYANN is in thousands of dollars.
      const emp = pos(at('EMP')); const pay = pos(at('PAYANN'));
      return { year, naics: code, establishments: estab, employees: emp, annualPayroll: pay ? pay * 1000 : null, payPerEmployee: emp && pay ? Math.round((pay * 1000) / emp) : null };
    }
  }
  return null;
}

/** The state-level CBP figure for the same industry, used to say whether a county has more or fewer firms per head than the state. */
export async function stateBusinessPatterns(api, { stateFips, naics, key = '', years }) {
  if (!/^\d{2}$/.test(stateFips) || !/^\d{4,6}$/.test(naics || '')) return null;
  const k = key ? `&key=${q(key)}` : '';
  for (const code of [...new Set([naics, naics.slice(0, 4)])]) {
    for (const [year, variable] of years || [['2023', 'NAICS2022'], ['2022', 'NAICS2017']]) {
      let r = null;
      try { r = await api.json(`https://api.census.gov/data/${year}/cbp?get=NAME,ESTAB,EMP&for=${q(`state:${stateFips}`)}&${variable}=${code}&LFO=001&EMPSZES=001${k}`, SLOW); } catch { r = null; }
      const rows = Array.isArray(r) ? r : null;
      const head = rows && Array.isArray(rows[0]) ? rows[0] : null; const row = rows && Array.isArray(rows[1]) ? rows[1] : null;
      if (!head || !row) continue;
      const estab = num(row[head.indexOf('ESTAB')]);
      if (estab !== null && estab > 0) return { year, naics: code, establishments: estab, employees: pos(row[head.indexOf('EMP')]) };
    }
  }
  return null;
}

// Minimal CSV reader for the BLS files: quoted fields, doubled quotes, \r\n. Returns rows as arrays; bounded so a huge file cannot hold the pod.
export function parseCsv(text, maxRows = 60_000) {
  const rows = []; let row = []; let cell = ''; let inQ = false;
  const s = String(text || '');
  for (let i = 0; i < s.length && rows.length < maxRows; i++) {
    const c = s[i];
    if (inQ) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += c; continue; }
    if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

/**
 * Employment and wages for one industry in one county from the BLS Quarterly Census of Employment and Wages (open annual files, no key):
 * establishments, employees, average weekly wage and the change on the year before. Tries the latest years until one has the county's file.
 */
export async function qcewIndustry(api, { fips, naics, now = Date.now(), years }) {
  if (!/^\d{5}$/.test(fips) || !/^\d{2,6}$/.test(naics || '')) return null;
  const thisYear = new Date(now()).getUTCFullYear();
  for (const year of years || [thisYear - 1, thisYear - 2, thisYear - 3]) {
    let text = null;
    try { text = await api.text(`https://data.bls.gov/cew/data/api/${year}/a/area/${fips}.csv`, { ttl: DAY, maxBytes: 4_000_000 }); } catch { text = null; }
    if (!text) continue;
    const rows = parseCsv(text);
    const head = rows[0]; if (!head) continue;
    const col = (n) => head.indexOf(n);
    const cIndustry = col('industry_code'); const cOwn = col('own_code'); const cEstab = col('annual_avg_estabs'); const cEmp = col('annual_avg_emplvl');
    const cWage = col('annual_avg_wkly_wage'); const cEstabPct = col('oty_annual_avg_estabs_pct_chg'); const cEmpPct = col('oty_annual_avg_emplvl_pct_chg'); const cWagePct = col('oty_annual_avg_wkly_wage_pct_chg');
    if ([cIndustry, cOwn, cEstab, cEmp].some((c) => c < 0)) continue;
    for (const code of [...new Set([naics, naics.slice(0, 4), naics.slice(0, 3)])]) {
      const hit = rows.find((r, i) => i > 0 && r[cIndustry] === code && r[cOwn] === '5');
      if (!hit) continue;
      const pct = (c) => (c >= 0 && num(hit[c]) !== null ? num(hit[c]) : null);
      return { year: String(year), naics: code, establishments: pos(hit[cEstab]), employees: pos(hit[cEmp]), weeklyWage: cWage >= 0 ? pos(hit[cWage]) : null, establishmentsChangePct: pct(cEstabPct), employmentChangePct: pct(cEmpPct), wageChangePct: pct(cWagePct) };
    }
  }
  return null;
}

/**
 * Unemployment rate (and its value a year earlier) for a county and for the nation, from BLS Local Area Unemployment Statistics. Key optional.
 * The two series are published on different schedules, so when both answer they are read for the latest month that both have: the county rate and
 * the national rate it is set against are then for the same month. (If they share none, each keeps its own latest month, and the opportunity score
 * leaves the comparison out.)
 */
export async function unemployment(api, { fips, key = '' }) {
  if (!/^\d{5}$/.test(fips)) return null;
  const ids = [`LAUCN${fips}0000000003`, 'LNS14000000'];
  const base = key ? 'https://api.bls.gov/publicAPI/v2/timeseries/data/' : 'https://api.bls.gov/publicAPI/v1/timeseries/data/';
  const rowsOf = [];
  for (const id of ids) {
    const r = await api.json(`${base}${id}${key ? `?registrationkey=${q(key)}` : ''}`, SLOW);
    if (r && r.status && r.status !== 'REQUEST_SUCCEEDED') throw new Error('BLS did not return data (daily limit or bad key)');
    const series = obj(arr(obj(r && r.Results).series)[0]);
    rowsOf.push(arr(series.data).filter((d) => d && /^M(0[1-9]|1[0-2])$/.test(d.period) && num(d.value) !== null && /^\d{4}$/.test(d.year)));
  }
  const monthOf = (d) => `${d.year}-${d.period.slice(1)}`;
  const [countyRows, nationRows] = rowsOf;
  const nationMonths = new Set(nationRows.map(monthOf));
  const common = countyRows.find((d) => nationMonths.has(monthOf(d)));
  const pick = (rows, mine) => {
    const at = mine ? rows.find((d) => monthOf(d) === monthOf(mine)) : rows[0];
    if (!at) return null;
    const before = rows.find((d) => Number(d.year) === Number(at.year) - 1 && d.period === at.period);
    return { month: monthOf(at), rate: num(at.value), yearAgo: before ? num(before.value) : null };
  };
  const out = {};
  const county = pick(countyRows, common); const nation = pick(nationRows, common);
  if (county) out.county = county;
  if (nation) out.nation = nation;
  return out.county || out.nation ? out : null;
}

const LABEL_PROPS = { P31: 'types', P452: 'industries', P159: 'headquarters', P749: 'parents', P355: 'subsidiaries', P17: 'countries' };
const claimIds = (claims, p) => arr(obj(claims)[p]).map((c) => obj(obj(obj(c.mainsnak).datavalue).value).id).filter((id) => /^Q\d+$/.test(id || ''));
const claimValue = (claims, p) => obj(obj(obj(arr(obj(claims)[p])[0]).mainsnak).datavalue).value;

/** What Wikidata documents about a company: industry, founding date, headquarters, parent, subsidiaries, employees, revenue and official website. */
export async function wikidataEntity(api, id) {
  if (!/^Q\d+$/.test(id || '')) return null;
  const r = await api.json(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${q(id)}&props=claims%7Clabels%7Cdescriptions&languages=en&format=json`, SLOW);
  const e = obj(obj(r && r.entities)[id]);
  if (!e.claims) return null;
  const c = e.claims;
  const out = { id, label: str(obj(obj(e.labels).en).value, 100), description: str(obj(obj(e.descriptions).en).value, 160), types: [], industries: [], headquarters: [], parents: [], subsidiaries: [], countries: [], founded: null, employees: null, revenue: null, website: '' };
  const want = new Set();
  for (const [p, key] of Object.entries(LABEL_PROPS)) { out[key] = claimIds(c, p).slice(0, 6); out[key].forEach((x) => want.add(x)); }
  const inc = str(obj(claimValue(c, 'P571')).time, 30); const yr = /^[+-](\d{4})/.exec(inc);
  if (yr) out.founded = Number(yr[1]);
  const emp = obj(claimValue(c, 'P1128')); out.employees = num(str(emp.amount, 20).replace('+', ''));
  const rev = obj(claimValue(c, 'P2139')); out.revenue = num(str(rev.amount, 24).replace('+', ''));
  const site = claimValue(c, 'P856'); out.website = typeof site === 'string' && /^https?:\/\//i.test(site) ? site.slice(0, 200) : '';
  if (want.size) {
    try {
      const l = await api.json(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${[...want].slice(0, 40).join('%7C')}&props=labels&languages=en&format=json`, SLOW);
      const label = (x) => str(obj(obj(obj(obj(l && l.entities)[x]).labels).en).value, 80);
      for (const key of Object.values(LABEL_PROPS)) out[key] = out[key].map(label).filter(Boolean);
    } catch { for (const key of Object.values(LABEL_PROPS)) out[key] = []; }
  } else for (const key of Object.values(LABEL_PROPS)) out[key] = [];
  return out;
}

/** The registered legal-entity record for a Legal Entity Identifier from GLEIF: legal form, jurisdiction, status, address and registration dates. */
export async function gleifRecord(api, lei) {
  if (!/^[A-Z0-9]{20}$/.test(lei || '')) return null;
  const r = await api.json(`https://api.gleif.org/api/v1/lei-records/${q(lei)}`, SLOW);
  const a = obj(obj(r && r.data).attributes); const ent = obj(a.entity); const reg = obj(a.registration);
  const name = str(obj(ent.legalName).name, 140);
  if (!name) return null;
  const addr = obj(ent.legalAddress);
  return {
    lei, name, status: str(ent.status, 20), jurisdiction: str(ent.jurisdiction, 10), legalForm: str(obj(ent.legalForm).id, 20), category: str(ent.category, 30),
    city: str(addr.city, 60), region: str(addr.region, 20), country: str(addr.country, 4), registeredAt: str(reg.initialRegistrationDate, 25) || null, renewalDue: str(reg.nextRenewalDate, 25) || null, registrationStatus: str(reg.status, 20),
  };
}

const pad10 = (cik) => String(cik).replace(/\D/g, '').padStart(10, '0');
const REVENUE_CONCEPTS = ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'];

// The latest full-year value of a company-concept answer: a 10-K figure for a fiscal year, newest period end first. A 10-K also carries the fourth
// quarter on its own (same end date, fp "FY"), so a flow figure (revenue, income) must also span a whole year: it needs a start date about a year
// before its end. A balance-sheet figure (assets) is a point in time and has no start. Among equal period ends the latest filing wins, so an amended
// 10-K/A replaces the original and the pick never depends on the order SEC lists the rows in.
const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(str(d, 10));
const wholeYear = (x) => { if (!isDate(x.start) || !isDate(x.end)) return false; const days = (Date.parse(x.end) - Date.parse(x.start)) / 86_400_000; return days >= 340 && days <= 380; };
function latestAnnual(r, { flow = false } = {}) {
  const rows = arr(obj(obj(r).units).USD).filter((x) => x && typeof x === 'object' && x.fp === 'FY' && /^10-K/.test(str(x.form, 12)) && num(x.val) !== null && isDate(x.end) && (!flow || wholeYear(x)));
  rows.sort((a, b) => (a.end !== b.end ? (a.end < b.end ? 1 : -1) : str(b.filed, 10).localeCompare(str(a.filed, 10))));
  return rows[0] ? { value: num(rows[0].val), end: rows[0].end, fiscalYear: num(rows[0].fy) } : null;
}

/** A public company's profile and headline figures from SEC EDGAR: exchange, industry, recent filings, and the latest annual revenue, net income and assets. */
export async function edgarCompany(api, cik) {
  const id = pad10(cik);
  if (!/^\d{10}$/.test(id) || /^0+$/.test(id)) return null;
  const s = await api.json(`https://data.sec.gov/submissions/CIK${id}.json`, SLOW);
  if (!s || typeof s !== 'object' || !s.name) return null;
  const recent = obj(obj(s.filings).recent);
  const forms = arr(recent.form); const dates = arr(recent.filingDate);
  const filings = forms.map((form, i) => ({ form: str(form, 12), date: str(dates[i], 10) })).filter((x) => /^(10-K|10-Q|8-K|20-F|40-F|S-1|DEF 14A)/.test(x.form) && /^\d{4}-\d\d-\d\d$/.test(x.date)).slice(0, 6);
  const out = {
    cik: id, name: str(s.name, 120), tickers: arr(s.tickers).map((t) => str(t, 10)).filter(Boolean).slice(0, 4), exchanges: arr(s.exchanges).map((t) => str(t, 12)).filter(Boolean).slice(0, 3),
    industry: str(s.sicDescription, 100), fiscalYearEnd: str(s.fiscalYearEnd, 4), filings, revenue: null, netIncome: null, assets: null,
  };
  const concept = async (name, flow) => { try { return latestAnnual(await api.json(`https://data.sec.gov/api/xbrl/companyconcept/CIK${id}/us-gaap/${name}.json`, SLOW), { flow }); } catch { return null; } };
  for (const name of REVENUE_CONCEPTS) { out.revenue = await concept(name, true); if (out.revenue) break; }
  out.netIncome = await concept('NetIncomeLoss', true);
  out.assets = await concept('Assets', false);
  return out;
}

/**
 * The Mozilla HTTP Observatory's grade for a site's security headers. It reports on the live site, so the scan is run on Mozilla's side
 * (a POST with the host in the query string and no body). Returns the grade, score and the number of tests passed and failed, or null.
 */
export async function observatory(api, host) {
  if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i.test(host || '') || !host.includes('.')) return null;
  const r = await api.json(`https://observatory-api.mdn.mozilla.net/api/v2/scan?host=${q(host)}`, { method: 'POST', ttl: 6 * 3_600_000 });
  const s = obj(r && (r.scan || r));
  const grade = str(s.grade, 3);
  if (!/^[A-F][+-]?$/.test(grade)) return null;
  const details = str(s.details_url, 200);
  return {
    grade, score: num(s.score), testsPassed: num(s.tests_passed), testsFailed: num(s.tests_failed), testsTotal: num(s.tests_quantity),
    detailsUrl: /^https:\/\/developer\.mozilla\.org\//.test(details) || /^https:\/\/observatory\.mozilla\.org\//.test(details) ? details : '',
  };
}
