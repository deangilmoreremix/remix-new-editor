// The free public data sources the footprint check reads (OpenStreetMap, Wikidata, GLEIF, GDELT, Bluesky, Mastodon, SEC EDGAR). None needs a key.
// Everything goes through safeFetch (so even a Mastodon server taken from an audited site's links cannot point us at the private network), with a
// generic client name (never a person's contact details), a per-host pause so the public servers are not hammered, and a short memory of answers.
import { safeFetch } from '../safeFetch.mjs';

export const USER_AGENT = 'PhantomReachSiteAudit/1.0 (website audit tool)';
// Minimum gap between calls to one host, in ms. OpenStreetMap's servers ask for at most one request a second; GDELT for one every five.
const GAPS = { 'nominatim.openstreetmap.org': 1100, 'overpass-api.de': 1100, 'api.gdeltproject.org': 5200 };
const CACHE_MS = 60 * 60_000;
const CACHE_MAX = 300;
const cache = new Map();
const chains = new Map();
const lastCall = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Builds the client: json(url) -> parsed JSON, or null when the service has nothing; throws when it cannot be reached. */
export function createPublicApi({ fetchImpl = safeFetch, now = Date.now, wait = sleep, gaps = GAPS, headers = {}, timeoutMs = 9000 } = {}) {
  async function json(url, { ttl = CACHE_MS } = {}) {
    const hit = cache.get(url);
    if (hit && now() - hit.t < ttl) return hit.v;
    const host = new URL(url).hostname;
    const gap = gaps[host] || 0;
    // One call at a time per host, spaced by the host's gap.
    const prev = chains.get(host) || Promise.resolve();
    const run = prev.then(async () => {
      const since = now() - (lastCall.get(host) || 0);
      if (gap && since < gap) await wait(gap - since);
      lastCall.set(host, now());
      const r = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT, ...headers }, timeoutMs, maxBytes: 600_000, followRedirects: true, maxRedirects: 2 });
      if (r.status === 404) return null;
      if (r.status !== 200) throw new Error(`${host} answered ${r.status}`);
      let v = null;
      try { v = r.text ? JSON.parse(r.text) : null; } catch { v = null; }
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(url, { v, t: now() });
      return v;
    });
    chains.set(host, run.catch(() => {}));
    return run;
  }
  return { json };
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
