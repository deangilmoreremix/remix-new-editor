// The optional "market context" part of the public footprint: YouTube channel stats, Census figures for the business's ZIP, GeoNames place
// details and economic indicators (FRED, BLS). Each lookup is on only when the operator set its key on the pod (BLS also works without one);
// a lookup that is off, or has nothing to say, adds nothing and is never faked. Everything shown here comes from other people's servers and is
// read defensively in public/keyed.mjs.
import { clip, finding as f } from '../util.mjs';
import * as k from '../public/keyed.mjs';

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const count = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n.toLocaleString('en-US'));

/**
 * Runs the keyed lookups. `geoReady` resolves to the geocoded address (or null); `run(label, fn, ms)` is the footprint's guarded runner.
 * Pushes findings onto `out` and returns the data for the report card, or null when there was nothing to show.
 */
export async function market({ ctx, api, run, out, geoReady, profiles }) {
  const keys = ctx.keys || {};
  const on = k.enabled(keys);
  const m = { channel: null, area: null, place: null, economy: [], off: [] };
  const now = ctx.now ? ctx.now() : Date.now();

  const yt = (profiles || []).find((p) => p.platform === 'YouTube');
  const ref = yt ? k.youtubeRef(yt.url) : null;
  let youtube = Promise.resolve();
  if (ref && !on.youtube) m.off.push('YouTube channel figures');
  else if (ref) {
    youtube = run('YouTube', () => k.youtubeChannel(api, keys.youtube, ref), 15_000).then((r) => {
      if (r.error || !r.value) { if (!r.error) out.push(f('info', 'The linked YouTube address could not be matched to a channel, so its figures were not read.')); return; }
      const c = r.value; m.channel = c;
      const days = c.lastUpload ? Math.floor((now - Date.parse(c.lastUpload)) / 86_400_000) : null;
      const facts = [c.subscribers !== null ? `${count(c.subscribers)} subscribers` : null, c.videos !== null ? `${count(c.videos)} videos` : null].filter(Boolean).join(', ');
      out.push(days !== null && days > 365
        ? f('warn', `The YouTube channel “${clip(c.title, 40)}” (${facts || 'no public figures'}) has not had a new video for over a year.`, 'Post a new video, or remove the link if the channel is no longer used.')
        : f('info', `The YouTube channel “${clip(c.title, 40)}” has ${facts || 'no public figures'}${days !== null ? `; the latest video was ${days <= 1 ? 'in the last day' : `${days} days ago`}` : ''}.`));
    });
  }

  const areaAndEconomy = geoReady.then(async (geo) => {
    const jobs = [];
    const us = Boolean(geo) && geo.country === 'US';
    if (us && geo.postcode) {
      if (on.census) {
        jobs.push(run('US Census', () => k.censusZip(api, keys.census, geo.postcode, keys.censusYear), 15_000).then((r) => {
          if (r.error || !r.value) return;
          m.area = r.value;
          const bits = [r.value.population !== null ? `about ${r.value.population.toLocaleString('en-US')} residents` : null, r.value.medianIncome !== null ? `a median household income of ${money(r.value.medianIncome)}` : null].filter(Boolean);
          out.push(f('info', `The business’s ZIP code ${r.value.zip} has ${bits.join(' and ')} (US Census, ${r.value.year} estimates).`));
        }));
      } else m.off.push('Census figures for the ZIP code');
    }
    if (geo && on.geonames) jobs.push(run('GeoNames', () => k.geonamesPlace(api, keys.geonames, geo), 15_000).then((r) => { if (!r.error && r.value) m.place = r.value; }));
    // Economic context is national and regional, so it needs only the country (and state), not an exact address.
    if (us && on.fred) {
      const series = [['UNRATE', 'US unemployment rate', '%'], ['UMCSENT', 'Consumer sentiment (University of Michigan index)', '']];
      if (/^[A-Z]{2}$/.test(geo.regionCode)) series.unshift([`${geo.regionCode}UR`, `${geo.region || geo.regionCode} unemployment rate`, '%']);
      for (const [id, label, unit] of series) {
        jobs.push(run(`FRED ${id}`, () => k.fredLatest(api, keys.fred, id), 15_000).then((r) => {
          if (!r.error && r.value) m.economy.push({ label, value: r.value.value, unit, date: r.value.date, previous: r.value.previous, source: 'FRED' });
        }));
      }
    }
    if (us) {
      jobs.push(run('BLS', () => k.blsInflation(api, keys.bls), 15_000).then((r) => {
        if (!r.error && r.value) m.economy.push({ label: 'Consumer prices, year on year', value: r.value.yearOnYearPct, unit: '%', date: r.value.month, previous: null, source: 'BLS' });
      }));
    }
    await Promise.all(jobs);
    m.economy.sort((a, b) => a.label.localeCompare(b.label));
  });

  await Promise.all([youtube, areaAndEconomy]);
  return m.channel || m.area || m.place || m.economy.length || m.off.length ? m : null;
}
