// The free public data sources the footprint check reads (OpenStreetMap, Wikidata, GLEIF, GDELT, Bluesky, Mastodon, SEC EDGAR). None needs a key.
// Everything goes through safeFetch (so even a Mastodon server taken from an audited site's links cannot point us at the private network), with a
// generic client name (never a person's contact details), a per-host pause so the public servers are not hammered, and a short memory of answers.
import { safeFetch } from '../safeFetch.mjs';
import { osmGaps } from './osm.mjs';

export const USER_AGENT = 'SmartReportsSiteAudit/1.0 (website audit tool)';
// Minimum gap between calls to one host, in ms. OpenStreetMap's servers ask for at most one request a second; GDELT for one every five.
const GAPS = { 'nominatim.openstreetmap.org': 1100, 'overpass-api.de': 1100, 'api.gdeltproject.org': 5200, 'data.sec.gov': 150, 'efts.sec.gov': 150, 'geocoding.geo.census.gov': 300, 'data.bls.gov': 600, 'www.wikidata.org': 250 };
const CACHE_MS = 60 * 60_000;
const CACHE_MAX = 300;
const cache = new Map();
const chains = new Map();
const lastCall = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Builds the client: json(url) -> parsed JSON and text(url) -> the body as text, either null when the service has nothing (a 404); both throw when
 * the service cannot be reached. `hostHeaders` adds headers for one host only (the SEC asks callers to name a contact, which only that host sees).
 */
export function createPublicApi({ fetchImpl = safeFetch, now = Date.now, wait = sleep, gaps = GAPS, headers = {}, hostHeaders = {}, timeoutMs = 9000 } = {}) {
  async function get(url, { ttl = CACHE_MS, method = 'GET', maxBytes = 600_000, accept = 'application/json', parse = true } = {}) {
    const key = `${method} ${url}`;
    const hit = cache.get(key);
    if (hit && now() - hit.t < ttl) return hit.v;
    const host = new URL(url).hostname;
    const osmG = osmGaps();
    // OSM_GAP_MS, when set, decides the pause for the map hosts (default or configured); otherwise the built-in gap, or a configured server's own pause.
    const gap = process.env.OSM_GAP_MS !== undefined && host in osmG ? osmG[host] : host in gaps ? gaps[host] || 0 : osmG[host] || 0;
    // One call at a time per host, spaced by the host's gap.
    const prev = chains.get(host) || Promise.resolve();
    const run = prev.then(async () => {
      const since = now() - (lastCall.get(host) || 0);
      if (gap && since < gap) await wait(gap - since);
      lastCall.set(host, now());
      const r = await fetchImpl(url, { method, headers: { accept, 'user-agent': USER_AGENT, ...headers, ...(hostHeaders[host] || {}) }, timeoutMs: parse ? timeoutMs : timeoutMs * 2, maxBytes, followRedirects: true, maxRedirects: 2 });
      if (r.status === 404) return null;
      if (r.status !== 200) throw new Error(`${host} answered ${r.status}`);
      let v = null;
      // A 200 whose body does not parse (a cut-off or garbled answer) is a failed source, not an empty one: it is neither returned as "nothing found" nor remembered.
      if (parse) { try { v = r.text ? JSON.parse(r.text) : null; } catch { throw new Error(`${host} sent an answer that could not be read`); } } else v = typeof r.text === 'string' ? r.text : null;
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(key, { v, t: now() });
      return v;
    });
    chains.set(host, run.catch(() => {}));
    return run;
  }
  return {
    json: (url, o = {}) => get(url, o),
    text: (url, o = {}) => get(url, { accept: 'text/csv,text/plain', ...o, parse: false, maxBytes: o.maxBytes || 4_000_000 }),
  };
}

/** The client used on the pod: every call goes through safeFetch; with a contact string the SEC's two hosts also receive it as the User-Agent (their rule). */
export function createGuardedApi({ secContact = '' } = {}) {
  const ua = secContact ? { 'user-agent': secContact } : null;
  return createPublicApi({ hostHeaders: ua ? { 'data.sec.gov': ua, 'efts.sec.gov': ua } : {} });
}

export const clearPublicCache = () => { cache.clear(); chains.clear(); lastCall.clear(); };

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(inc|llc|ltd|limited|co|company|corp|corporation|plc|gmbh|the)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** 0 to 1: how alike two business names are. Same words = 1; a two-word-or-longer name contained in the other = 0.9; otherwise shared words over the longer name. */
export function nameMatch(a, b) {
  const x = norm(a); const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const xs = new Set(x.split(' ')); const ys = new Set(y.split(' '));
  const [small, big] = xs.size <= ys.size ? [xs, ys] : [ys, xs];
  const shared = [...small].filter((w) => big.has(w)).length;
  if (small.size >= 2 && shared === small.size) return 0.9;
  return shared / big.size;
}

export const q = encodeURIComponent;
