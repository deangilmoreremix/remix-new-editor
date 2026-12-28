// The optional lookups that need a free key or username: YouTube channel stats, US Census ZIP figures, GeoNames place details, FRED and BLS
// economic indicators. The operator sets each key as an environment variable on the pod; with none set, every lookup here is simply off
// (BLS also answers without a key, with lower limits). A key only ever travels in the request to its own service, is never written into a report,
// and an error never repeats the request address. All calls go through the guarded client in api.mjs.
import { q } from './api.mjs';

const str = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const DAY = 24 * 3_600_000;
// Economic figures change monthly, so they are remembered for half a day; this also keeps the pod far inside the services' daily limits.
const SLOW = { ttl: DAY / 2 };

const KEY_SHAPE = /^[A-Za-z0-9._-]{8,120}$/;
const USER_SHAPE = /^[A-Za-z0-9_.-]{2,40}$/;
const SEC_SHAPE = /^[A-Za-z0-9 ._&'()-]{2,50} [A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{3,80}\.[A-Za-z]{2,}$/;

/** Reads the optional keys from the pod's environment. A value that does not look like a key is ignored, so a typo cannot be sent anywhere. */
export function keyedConfig(env = process.env) {
  const pick = (name, shape = KEY_SHAPE) => { const v = String(env[name] || '').trim(); return shape.test(v) ? v : ''; };
  return {
    youtube: pick('YOUTUBE_API_KEY'), census: pick('CENSUS_API_KEY'), geonames: pick('GEONAMES_USERNAME', USER_SHAPE), fred: pick('FRED_API_KEY'), bls: pick('BLS_API_KEY'),
    // The SEC requires callers to say who they are (a name and an email); the operator supplies it, e.g. "SmartReports ops@yourcompany.com".
    secContact: pick('SEC_EDGAR_CONTACT', SEC_SHAPE),
    censusYear: /^20\d\d$/.test(String(env.CENSUS_ACS_YEAR || '')) ? String(env.CENSUS_ACS_YEAR) : '2023',
  };
}

/** Which lookups are on, for the report ("what was and was not checked"). BLS always answers, with or without a key. */
export const enabled = (k) => ({ youtube: Boolean(k.youtube), census: Boolean(k.census), geonames: Boolean(k.geonames), fred: Boolean(k.fred), bls: true });

/** A YouTube address from a site link: a @handle, a /channel/UC… id, or a legacy /user/ name. */
export function youtubeRef(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] && /^@[A-Za-z0-9._-]{3,60}$/.test(parts[0])) return { handle: parts[0] };
  if (parts[0] === 'channel' && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1] || '')) return { id: parts[1] };
  if (parts[0] === 'user' && /^[A-Za-z0-9._-]{2,60}$/.test(parts[1] || '')) return { user: parts[1] };
  return null;
}

/** Subscribers, videos, views and the date of the latest upload for a YouTube channel. Null when the channel is not found. */
export async function youtubeChannel(api, key, ref) {
  const sel = ref.handle ? `forHandle=${q(ref.handle)}` : ref.id ? `id=${q(ref.id)}` : `forUsername=${q(ref.user)}`;
  const r = await api.json(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${sel}&key=${q(key)}`, SLOW);
  if (r && r.error) throw new Error('YouTube refused the key or the quota is used up');
  const c = arr(r && r.items)[0];
  if (!c || typeof c !== 'object') return null;
  const st = c.statistics && typeof c.statistics === 'object' ? c.statistics : {};
  let lastUpload = null;
  const uploads = str(c.contentDetails && c.contentDetails.relatedPlaylists && c.contentDetails.relatedPlaylists.uploads, 60);
  if (/^UU[A-Za-z0-9_-]{22}$/.test(uploads)) {
    try {
      const v = await api.json(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${q(uploads)}&maxResults=1&key=${q(key)}`, SLOW);
      lastUpload = str(arr(v && v.items)[0] && v.items[0].contentDetails && v.items[0].contentDetails.videoPublishedAt, 30) || null;
    } catch { /* the channel stats are still worth showing */ }
  }
  return {
    title: str(c.snippet && c.snippet.title, 100), subscribers: st.hiddenSubscriberCount ? null : num(st.subscriberCount),
    videos: num(st.videoCount), views: num(st.viewCount), lastUpload,
  };
}

/** Population and median household income for a US ZIP area, from the Census Bureau's American Community Survey. */
export async function censusZip(api, key, zip, year = '2023') {
  if (!/^\d{5}$/.test(zip)) return null;
  const r = await api.json(`https://api.census.gov/data/${q(year)}/acs/acs5?get=NAME,B01003_001E,B19013_001E&for=${q(`zip code tabulation area:${zip}`)}&key=${q(key)}`, SLOW);
  const row = Array.isArray(r) && Array.isArray(r[1]) ? r[1] : null;
  if (!row) return null;
  // The Census marks "no data" with large negative numbers.
  const pos = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
  const population = pos(row[1]); const income = pos(row[2]);
  return population === null && income === null ? null : { zip, population, medianIncome: income, year };
}

/** The nearest named place to a point, with its population and time zone, from GeoNames. */
export async function geonamesPlace(api, username, geo) {
  if (!Number.isFinite(geo.lat) || !Number.isFinite(geo.lon)) return null;
  const r = await api.json(`https://secure.geonames.org/findNearbyPlaceNameJSON?lat=${geo.lat}&lng=${geo.lon}&style=FULL&maxRows=1&username=${q(username)}`, SLOW);
  // GeoNames answers 200 with a status object for a bad username or an used-up hourly allowance.
  if (r && r.status) throw new Error('GeoNames refused the username or the hourly allowance is used up');
  const p = arr(r && r.geonames)[0];
  if (!p || typeof p !== 'object') return null;
  return { place: str(p.name, 80), region: str(p.adminName1, 80), country: str(p.countryName, 80), population: num(p.population), timezone: str(p.timezone && p.timezone.timeZoneId, 60) };
}

/** The latest value (and the one before) of a FRED series. */
export async function fredLatest(api, key, series) {
  if (!/^[A-Z0-9]{2,25}$/.test(series)) return null;
  const r = await api.json(`https://api.stlouisfed.org/fred/series/observations?series_id=${q(series)}&api_key=${q(key)}&file_type=json&sort_order=desc&limit=6`, SLOW);
  if (r && r.error_code) throw new Error('FRED refused the key');
  const obs = arr(r && r.observations).map((o) => (o && typeof o === 'object' ? { date: str(o.date, 10), value: num(o.value) } : null)).filter((o) => o && o.value !== null && /^\d{4}-\d\d-\d\d$/.test(o.date));
  return obs.length ? { series, value: obs[0].value, date: obs[0].date, previous: obs[1] ? obs[1].value : null } : null;
}

/** Year-on-year change of the US consumer price index (all items), from the Bureau of Labor Statistics. Works with or without a key. */
export async function blsInflation(api, key) {
  const base = key ? 'https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0' : 'https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0';
  const r = await api.json(key ? `${base}?registrationkey=${q(key)}` : base, SLOW);
  if (r && r.status && r.status !== 'REQUEST_SUCCEEDED') throw new Error('BLS did not return data (daily limit or bad key)');
  const rows = arr(r && r.Results && r.Results.series && r.Results.series[0] && r.Results.series[0].data).filter((d) => d && /^M(0[1-9]|1[0-2])$/.test(d.period) && num(d.value) !== null && /^\d{4}$/.test(d.year));
  const latest = rows[0];
  if (!latest) return null;
  const before = rows.find((d) => Number(d.year) === Number(latest.year) - 1 && d.period === latest.period);
  if (!before) return null;
  const change = Math.round(((num(latest.value) / num(before.value)) - 1) * 1000) / 10;
  return { month: `${latest.year}-${latest.period.slice(1)}`, yearOnYearPct: change };
}
