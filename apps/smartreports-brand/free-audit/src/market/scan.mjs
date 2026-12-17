// The market scan: pick a place and a kind of business and get a local market report from free public data, with no keys needed.
//   - Who is there: businesses of that kind on OpenStreetMap within a radius, how dense they are, where the map has gaps, and which of them have
//     no website or phone listed (a prospect list for agencies).
//   - Who lives there: US Census demographics (age mix, income, home values, education) for the county, compared with the state and the nation,
//     and a purchasing-power index.
//   - How crowded and how healthy the industry is: Census County Business Patterns (firms per head against the state), BLS wages and growth for the
//     industry, local unemployment, and (with an optional key) FRED indicators.
//   - Identity: when a business name is given, what Wikidata, GLEIF and SEC EDGAR publish about it.
// Every figure comes from a named public source, is read defensively (public/intel.mjs, public/sources.mjs) and is never invented. A source that
// is down, or does not cover the place (the US sources only cover the US), is listed as skipped and the rest of the report still stands.
import { createPublicApi, nameMatch } from '../public/api.mjs';
import * as src from '../public/sources.mjs';
import * as intel from '../public/intel.mjs';
import * as keyed from '../public/keyed.mjs';
import { safeFetch } from '../safeFetch.mjs';

export const MARKET_VERSION = 1;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export class ScanError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Validates what a person typed. Returns { place, industry: {tag, plural}, radiusKm, business } or throws ScanError('BAD_INPUT'). */
export function normalizeScan(input) {
  const i = input && typeof input === 'object' ? input : {};
  const place = clip(i.place, 160);
  if (place.length < 3 || /[<>]/.test(place)) throw new ScanError('BAD_INPUT', 'Enter a town or address, such as “Austin, Texas”.');
  // The job store validates the request and the scan validates it again, so an already-checked { tag, plural } object is accepted too.
  const tag = i.industry && typeof i.industry === 'object' ? i.industry.tag : i.industry;
  const industry = src.INDUSTRIES.find((x) => x.tag === tag);
  if (!industry) throw new ScanError('BAD_INPUT', 'Choose a kind of business from the list.');
  const radiusKm = Number(i.radiusKm);
  if (![2, 5, 10, 25].includes(radiusKm)) throw new ScanError('BAD_INPUT', 'Choose a radius of 2, 5, 10 or 25 km.');
  const business = clip(i.business, 100);
  return { place, industry, radiusKm, business };
}

// Eight compass points for "where is the gap".
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export function compass(from, to) {
  const rad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(rad(to.lon - from.lon)) * Math.cos(rad(to.lat));
  const x = Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) - Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(rad(to.lon - from.lon));
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return POINTS[Math.round(((deg + 360) % 360) / 45) % 8];
}

/**
 * Lays an N x N grid over the search circle and counts the businesses in each cell. Returns the cells (with their centre and distance from the
 * middle), the area of the circle in km2, and the empty cells that lie inside the circle: the gaps nobody listed there serves.
 */
export function densityGrid(center, radiusKm, points, n = 8) {
  const latPerKm = 1 / 110.574;
  const lonPerKm = 1 / (111.32 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  const size = (2 * radiusKm) / n;
  const cells = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const dx = -radiusKm + (c + 0.5) * size; const dy = radiusKm - (r + 0.5) * size; // km east / north of the centre
      const dist = Math.hypot(dx, dy);
      const lat = center.lat + dy * latPerKm; const lon = center.lon + dx * lonPerKm;
      cells.push({ r, c, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, distanceKm: round1(dist), inside: dist <= radiusKm - size / 2, count: 0 });
    }
  }
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    const dx = (p.lon - center.lon) / lonPerKm; const dy = (p.lat - center.lat) / latPerKm;
    const c = Math.floor((dx + radiusKm) / size); const r = Math.floor((radiusKm - dy) / size);
    if (c >= 0 && c < n && r >= 0 && r < n) cells[r * n + c].count++;
  }
  const gaps = cells.filter((x) => x.inside && x.count === 0 && x.distanceKm >= 0.6).sort((a, b) => a.distanceKm - b.distanceKm)
    .map((x) => ({ lat: x.lat, lon: x.lon, distanceKm: x.distanceKm, direction: compass(center, x), r: x.r, c: x.c }));
  return { n, size: round1(size), cells, areaKm2: round1(Math.PI * radiusKm * radiusKm), gaps };
}

/** The prospect list as CSV text. Cells that start with = + - @ or a control character are prefixed so a spreadsheet cannot run them as a formula. */
export function prospectsCsv(report) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Business', 'Website', 'Phone', 'Distance (m)', 'Has website', 'Has phone', 'Latitude', 'Longitude']];
  for (const b of report.businesses || []) rows.push([b.name, b.website, b.phone, b.distanceM, b.website ? 'yes' : 'no', b.phone ? 'yes' : 'no', b.lat, b.lon]);
  return `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const pct = (n) => `${round1(n)}%`;

/**
 * Turns the gathered facts into an opportunity score and plain-English recommendations. The score is an indicator for comparing places and is built only
 * from the factors listed beside it; every point can be traced to a figure in the report.
 */
export function assess(r) {
  const factors = [];
  const add = (label, points, note) => factors.push({ label, points, note });
  const b = r.businesses || [];
  const noSite = b.filter((x) => !x.website).length;
  if (b.length >= 5) {
    const share = noSite / b.length;
    if (share >= 0.5) add('Many businesses have no website listed', 12, `${noSite} of ${b.length} (${Math.round(share * 100)}%) list no website, so they are prospects for web and video services.`);
    else if (share >= 0.25) add('Some businesses have no website listed', 6, `${noSite} of ${b.length} (${Math.round(share * 100)}%) list no website.`);
  }
  const sat = r.saturation;
  if (sat && sat.ratio !== null) {
    if (sat.ratio < 0.8) add('Fewer firms per resident than the state', 14, `The county has ${sat.ratio.toFixed(2)} times the state’s firms per head (Census County Business Patterns).`);
    else if (sat.ratio > 1.25) add('More firms per resident than the state', -12, `The county has ${sat.ratio.toFixed(2)} times the state’s firms per head, so the market is more crowded.`);
  }
  const pp = r.demographics && r.demographics.power;
  if (pp && pp.incomePerHeadIndex !== null) {
    if (pp.incomePerHeadIndex >= 110) add('Higher purchasing power than the US average', 10, `Income per head is ${pp.incomePerHeadIndex}% of the US figure.`);
    else if (pp.incomePerHeadIndex <= 85) add('Lower purchasing power than the US average', -8, `Income per head is ${pp.incomePerHeadIndex}% of the US figure.`);
  }
  const g = r.growth;
  if (g && g.establishmentsChangePct !== null) {
    if (g.establishmentsChangePct >= 3) add('The industry is adding firms', 6, `Private firms in this industry grew ${pct(g.establishmentsChangePct)} in ${g.year} (BLS).`);
    else if (g.establishmentsChangePct <= -3) add('The industry is losing firms', -6, `Private firms in this industry shrank ${pct(-g.establishmentsChangePct)} in ${g.year} (BLS).`);
  }
  if (g && g.wageChangePct !== null && g.wageChangePct >= 4) add('Wages in the industry are rising', 3, `The average weekly wage rose ${pct(g.wageChangePct)} in ${g.year}, a sign of healthy demand.`);
  const u = r.economy && r.economy.unemployment;
  // Only rates for the same month are set against each other; a county figure a month behind the national one would otherwise move the score on a gap in timing.
  if (u && u.county && u.nation && u.county.rate !== null && u.nation.rate !== null && u.county.month === u.nation.month) {
    if (u.county.rate + 0.5 < u.nation.rate) add('Local unemployment is below the national rate', 4, `${u.county.rate}% locally against ${u.nation.rate}% nationally.`);
    else if (u.county.rate > u.nation.rate + 1) add('Local unemployment is above the national rate', -4, `${u.county.rate}% locally against ${u.nation.rate}% nationally.`);
  }
  if (r.density && r.density.gaps && r.density.gaps.length >= 3) add('Parts of the area have no listed competitor', 5, `${r.density.gaps.length} of the map’s squares inside the circle list none.`);
  const score = clamp(50 + factors.reduce((n, x) => n + x.points, 0), 0, 100);
  const label = score >= 65 ? 'Strong opportunity' : score >= 45 ? 'Moderate opportunity' : 'Challenging market';
  return { score, label, factors, scored: factors.length > 0 };
}

/** Recommendations written from the figures, never from a model. Each says what the data shows and what to do about it. */
export function recommend(r) {
  const out = []; const place = r.place.short || r.place.label;
  const kind = r.industry.plural;
  const noSite = (r.businesses || []).filter((x) => !x.website);
  if (noSite.length >= 3) out.push({ area: 'Prospecting', text: `${noSite.length} ${kind} near ${place} list no website on OpenStreetMap. They are the first people to approach with a website, listing or video offer; the prospect list can be downloaded as a spreadsheet.` });
  const withSite = (r.businesses || []).filter((x) => x.website);
  if (withSite.length >= 3) out.push({ area: 'Prospecting', text: `${withSite.length} ${kind} have a website. Run a free site audit on each: the ones scoring below 60 are the best sales conversations, because the report names what to fix.` });
  const d = r.demographics;
  if (d && d.area) {
    const a = d.area;
    if (a.ages && a.ages.age35to54 !== null && a.ages.age35to54 >= 27) out.push({ area: 'Messaging', text: `People aged 35 to 54 make up ${pct(a.ages.age35to54)} of residents, the age group most likely to be paying for home, family and business services. Lead with reliability and reviews.` });
    if (a.ages && a.ages.age65plus !== null && a.ages.age65plus >= 20) out.push({ area: 'Messaging', text: `${pct(a.ages.age65plus)} of residents are 65 or over. Make the phone number prominent and write in plain, large type; do not rely on social media alone.` });
    if (a.ages && a.ages.age18to34 !== null && a.ages.age18to34 >= 30) out.push({ area: 'Messaging', text: `${pct(a.ages.age18to34)} of residents are 18 to 34. Short video, mobile booking and a strong Instagram or TikTok presence will reach them.` });
  }
  const pp = d && d.power;
  if (pp && pp.incomePerHeadIndex !== null && pp.incomePerHeadIndex >= 110) out.push({ area: 'Pricing', text: `Income per head is ${pp.incomePerHeadIndex}% of the US figure, so quality and convenience can be priced above the national norm.` });
  if (pp && pp.incomePerHeadIndex !== null && pp.incomePerHeadIndex <= 85) out.push({ area: 'Pricing', text: `Income per head is ${pp.incomePerHeadIndex}% of the US figure, so lead with value, clear prices and payment options.` });
  const s = r.saturation;
  if (s && s.ratio !== null && s.ratio < 0.8) out.push({ area: 'Expansion', text: `The county has fewer ${kind} per resident than the rest of the state (${s.ratio.toFixed(2)} times). Demand is likely under-served here, which favours a new entrant or a second location.` });
  if (s && s.ratio !== null && s.ratio > 1.25) out.push({ area: 'Expansion', text: `The county has more ${kind} per resident than the state (${s.ratio.toFixed(2)} times). Differentiate on speciality, speed or reviews rather than competing on being available.` });
  const gaps = r.density && r.density.gaps ? r.density.gaps : [];
  if (gaps.length) {
    const dirs = [...new Set(gaps.slice(0, 4).map((x) => x.direction))];
    out.push({ area: 'Geography', text: `No listed ${kind} serve the map squares ${dirs.join(', ')} of ${place} (nearest about ${gaps[0].distanceKm} km out). Ads and service-area pages targeting those neighbourhoods would meet little local competition. OpenStreetMap is not complete, so check the squares on a map first.` });
  }
  const g = r.growth;
  if (g && g.employmentChangePct !== null) out.push({ area: 'Industry', text: `Employment in this industry ${g.employmentChangePct >= 0 ? 'grew' : 'fell'} ${pct(Math.abs(g.employmentChangePct))} in the county in ${g.year}${g.weeklyWage ? `, with an average weekly wage of ${money(g.weeklyWage)}` : ''} (BLS).` });
  if (!out.length) out.push({ area: 'General', text: 'There was too little public data for this place to make specific recommendations. Try a larger radius or the nearest city.' });
  return out;
}

const settle = (p) => p.then((value) => ({ value }), (error) => ({ error: String((error && error.message) || error).slice(0, 100) }));
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => { const t = setTimeout(() => rej(new Error('timed out')), ms); t.unref(); })]);

/**
 * Runs a scan. Options: pub (the public client; defaults to the guarded one), keys (from keyedConfig), edgar (true when the operator set a contact),
 * onProgress(stage, fraction), now.
 */
export async function runMarketScan(input, opts = {}) {
  const spec = normalizeScan(input);
  const now = opts.now || Date.now;
  const started = now();
  const progress = opts.onProgress || (() => {});
  const api = opts.pub || createPublicApi({ fetchImpl: (u, x) => safeFetch(u, x) });
  const keys = opts.keys || {};
  const skipped = []; const notes = [];
  const run = (label, fn, ms = 22_000) => settle(within(fn(), ms)).then((r) => { if (r.error) skipped.push(`${label}: ${r.error}`); return r; });

  progress('Finding the place on the map', 0.05);
  const geoR = await run('OpenStreetMap place lookup', () => src.geocode(api, spec.place));
  if (geoR.error || !geoR.value) throw new ScanError('PLACE_NOT_FOUND', geoR.error ? 'The map service could not be reached. Try again in a minute.' : 'That place could not be found on the map. Try a town and state, such as “Austin, Texas”.');
  const geo = geoR.value;
  const us = geo.country === 'US';
  const report = {
    version: MARKET_VERSION, kind: 'market', startedAt: new Date(started).toISOString(), durationMs: 0,
    place: { label: clip(geo.label, 140), short: clip(spec.place, 60), lat: geo.lat, lon: geo.lon, country: geo.country, region: geo.region, postcode: geo.postcode },
    industry: { tag: spec.industry.tag, plural: spec.industry.plural, naics: intel.naicsFor(spec.industry.tag) }, radiusKm: spec.radiusKm,
    businesses: [], density: null, demographics: null, saturation: null, growth: null, economy: null, identity: [], opportunity: null, recommendations: [], skipped, notes,
  };

  progress(`Finding ${spec.industry.plural} nearby`, 0.15);
  const nearJob = run('OpenStreetMap nearby businesses', () => src.nearby(api, geo, spec.industry.tag, { radius: spec.radiusKm * 1000, limit: 150 }), 40_000).then((r) => {
    if (r.error) return;
    // Overpass cuts the list at the limit in no useful order, so a full list is a sample of the area, not the whole of it.
    const capped = r.value.length >= 150;
    report.businesses = r.value.slice(0, 150).map((x) => ({ name: clip(x.name, 80), website: x.website || '', phone: x.phone || '', distanceM: x.distanceM, lat: x.lat, lon: x.lon }));
    report.density = densityGrid(geo, spec.radiusKm, report.businesses);
    report.density.count = report.businesses.length;
    report.density.perKm2 = round1(report.businesses.length / report.density.areaKm2);
    if (capped) {
      // The squares whose businesses were left out would look empty. Do not call them gaps, and do not score or recommend on them.
      report.density.truncated = true;
      report.density.gaps = [];
      notes.push('The list stops at 150 businesses, so the map cannot show which squares have none and the count is a minimum. Use a smaller radius to see them all.');
    }
  });

  const placeJobs = [];
  if (!us) {
    notes.push('Census, county business and BLS figures cover the United States only, so this scan shows the map data and place details for this location.');
    if (keys.geonames) placeJobs.push(run('GeoNames', () => keyed.geonamesPlace(api, keys.geonames, geo), 15_000).then((r) => { if (!r.error && r.value) report.demographics = { place: r.value }; }));
    else notes.push('Add a GeoNames username on the server to include the city’s population and time zone.');
  } else {
    placeJobs.push((async () => {
      const g = await run('Census geography', () => intel.censusGeography(api, geo), 15_000);
      const county = g.value;
      if (!county) { notes.push('The Census could not place this point in a county, so the demographic and industry figures were left out.'); return; }
      report.place.county = county.countyName; report.place.state = county.state;
      const year = keys.censusYear || '2023';
      const key = keys.census || '';
      const naics = report.industry.naics;
      const [cProf, sProf, uProf, zProf, cbpC, cbpS, qcew, unemp] = await Promise.all([
        run('Census county profile', () => intel.acsProfile(api, { for: `county:${county.countyFips}`, in: `state:${county.stateFips}` }, { key, year }), 25_000),
        run('Census state profile', () => intel.acsProfile(api, { for: `state:${county.stateFips}` }, { key, year }), 25_000),
        run('Census national profile', () => intel.acsProfile(api, { for: 'us:1' }, { key, year }), 25_000),
        geo.postcode ? run('Census ZIP profile', () => intel.acsProfile(api, { for: `zip code tabulation area:${geo.postcode}` }, { key, year }), 25_000) : Promise.resolve({ value: null }),
        naics ? run('County Business Patterns (county)', () => intel.countyBusinessPatterns(api, { stateFips: county.stateFips, countyFips: county.countyFips, naics, key }), 25_000) : Promise.resolve({ value: null }),
        naics ? run('County Business Patterns (state)', () => intel.stateBusinessPatterns(api, { stateFips: county.stateFips, naics, key }), 25_000) : Promise.resolve({ value: null }),
        naics ? run('BLS industry wages', () => intel.qcewIndustry(api, { fips: county.fips, naics, now }), 30_000) : Promise.resolve({ value: null }),
        run('BLS unemployment', () => intel.unemployment(api, { fips: county.fips, key: keys.bls || '' }), 20_000),
      ]);
      if (cProf.value) {
        report.demographics = { area: cProf.value, zip: zProf.value || null, state: sProf.value || null, nation: uProf.value || null, power: intel.purchasingPower(cProf.value, uProf.value) };
        if (!keys.census) notes.push('Census data was read without an API key, which allows a limited number of requests a day.');
      }
      if (cbpC.value) {
        const cnt = cbpC.value; let st = cbpS.value;
        // Each lookup falls back on its own (to the four-digit group, or the earlier release), so the two can come back for different
        // industries or years. Only figures for the same industry and year are compared: ask again for the county's, or leave the ratio out.
        if (st && (st.naics !== cnt.naics || st.year !== cnt.year)) {
          const variable = cnt.year === '2023' ? 'NAICS2022' : cnt.year === '2022' ? 'NAICS2017' : null;
          const again = variable ? await run('County Business Patterns (state, same industry)', () => intel.stateBusinessPatterns(api, { stateFips: county.stateFips, naics: cnt.naics, key, years: [[cnt.year, variable]] }), 25_000) : { value: null };
          st = again.value && again.value.naics === cnt.naics && again.value.year === cnt.year ? again.value : null;
          if (!st) notes.push('The state figure for the same industry and year was not available, so the county was not compared with the state.');
        }
        const pop = cProf.value && cProf.value.population; const sPop = sProf.value && sProf.value.population;
        // The ratio is worked out from the unrounded figures, so rounding the two displayed rates cannot move it.
        const rawCounty = pop ? (cnt.establishments / pop) * 10_000 : null;
        const rawState = st && sPop ? (st.establishments / sPop) * 10_000 : null;
        report.saturation = {
          county: cnt, state: st || null, perTenK: rawCounty === null ? null : round1(rawCounty), statePerTenK: rawState === null ? null : round1(rawState),
          ratio: rawCounty && rawState ? Math.round((rawCounty / rawState) * 100) / 100 : null,
        };
      }
      if (qcew.value) report.growth = qcew.value;
      const econ = { unemployment: unemp.value || null, fred: [] };
      if (keys.fred) {
        const series = [['UNRATE', 'US unemployment rate', '%'], ['UMCSENT', 'Consumer sentiment (University of Michigan index)', ''], ['MORTGAGE30US', '30-year mortgage rate', '%']];
        if (/^[A-Z]{2}$/.test(county.stateCode)) series.unshift([`${county.stateCode}UR`, `${county.state} unemployment rate`, '%']);
        await Promise.all(series.map(([id, label, unit]) => run(`FRED ${id}`, () => keyed.fredLatest(api, keys.fred, id), 15_000).then((r) => { if (!r.error && r.value) econ.fred.push({ label, unit, value: r.value.value, date: r.value.date, previous: r.value.previous }); })));
        econ.fred.sort((a, b) => a.label.localeCompare(b.label));
      } else notes.push('Add a FRED API key on the server to include regional economic indicators.');
      report.economy = econ;
    })());
  }

  // Identity: what the public registers say about a named business (a prospect, or a competitor the person wants to check).
  const identityJob = !spec.business ? null : (async () => {
    const [w, gl, ed] = await Promise.all([
      run('Wikidata', () => src.wikidata(api, spec.business), 15_000), run('GLEIF', () => src.gleif(api, spec.business), 15_000),
      opts.edgar ? run('SEC EDGAR', () => src.edgar(api, spec.business), 15_000) : Promise.resolve({ value: null }),
    ]);
    const jobs = [];
    if (w.value && w.value[0]) jobs.push(run('Wikidata record', () => intel.wikidataEntity(api, w.value[0].id), 20_000).then((r) => { if (!r.error && r.value) report.identity.push({ source: 'Wikidata', ...r.value }); }));
    if (gl.value) jobs.push(run('GLEIF record', () => intel.gleifRecord(api, gl.value.lei), 15_000).then((r) => { if (!r.error && r.value) report.identity.push({ source: 'GLEIF', ...r.value }); }));
    if (ed.value) jobs.push(run('SEC EDGAR filings', () => intel.edgarCompany(api, ed.value.cik), 30_000).then((r) => { if (!r.error && r.value) report.identity.push({ source: 'SEC EDGAR', ...r.value }); }));
    await Promise.all(jobs);
    if (!report.identity.length && !w.error && !gl.error) notes.push(`“${spec.business}” was not found in Wikidata or the GLEIF register. That is normal for a small local business.`);
    report.identity.sort((a, b) => a.source.localeCompare(b.source));
  })();

  progress('Reading Census, BLS and public records', 0.4);
  await Promise.all([nearJob, ...placeJobs, identityJob].filter(Boolean));
  if (!report.businesses.length && !skipped.some((x) => x.startsWith('OpenStreetMap nearby'))) notes.push(`No ${spec.industry.plural} are listed on OpenStreetMap within ${spec.radiusKm} km. That usually means the area is thinly mapped, not that nobody trades there.`);
  notes.push('OpenStreetMap lists only what volunteers have mapped, so counts are lower than the real number of businesses. Use them to compare areas, not as a census.');

  progress('Scoring the opportunity', 0.95);
  report.opportunity = assess(report);
  report.recommendations = recommend(report);
  report.durationMs = now() - started;
  return report;
}

// Re-exported so the server and tests can match a typed name against the register results the same way the audit does.
export { nameMatch };
