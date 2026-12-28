// src/lib/outreach/audio/audioSearch.js
//
// Free audio discovery through the site's existing proxies: /api/openverse/picker/audio/search (Openverse's own fields passed through; the plain /api/openverse/audio/search route is the stock browser's normalized one and takes other parameters) and /api/wikimedia/audio/search. No key is needed
// from the customer (anonymous access; the proxies add an optional server token). Results are cut down here to licences that may be used in
// a commercial video, each with its creator, source page and licence. Freesound is a provider that is switched OFF (see PROVIDERS).
//
// Rate limits are respected: a 429 puts that provider on hold for the Retry-After time (nothing is retried automatically), identical
// searches share one request and are kept for a few minutes, and a request nobody waits for any more is cancelled.
import { licenseTerms, httpsOnly } from '../../../../netlify/functions/_shared/mediaLicense.js';
import { licenceAllowed, licenseLabel, licenseUrl } from './audioLicense.js';

/** Providers. Freesound stays off: its API terms need an agreement with Freesound for commercial use (docs/video-outreach/IMPLEMENTATION.md, VO-07). */
export const PROVIDERS = Object.freeze({
  openverse: { label: 'Openverse', enabled: true, needsKey: false },
  wikimedia: { label: 'Wikimedia Commons', enabled: true, needsKey: false },
  freesound: { label: 'Freesound', enabled: false, needsKey: true, reason: 'Needs an agreement with Freesound for commercial use of its API.' },
});
export const MAX_IMPORT_BYTES = 25_000_000;

/** What each tab searches for. `category` is Openverse's own audio category where it has one; the others are search words. */
export const TABS = Object.freeze({
  music: { label: 'Background music', category: 'music', words: 'music', defaultQuery: 'instrumental' },
  sfx: { label: 'Sound effects', category: 'sound_effect', words: 'sound effect', defaultQuery: 'whoosh' },
  ambient: { label: 'Ambient', category: '', words: 'ambient', defaultQuery: 'ambient' },
});

/** Category chips: a search word added to the query. Offered only as searches; nothing here says how many results a chip will find. */
export const CATEGORY_CHIPS = Object.freeze({
  music: [['corporate', 'Corporate'], ['inspirational', 'Inspirational'], ['upbeat', 'Upbeat'], ['cinematic', 'Cinematic'], ['calm', 'Calm'], ['technology', 'Technology']],
  sfx: [['whoosh', 'Transitions'], ['notification', 'Notifications'], ['impact', 'Impacts and reveals'], ['click', 'Clicks'], ['digital', 'Technology']],
  ambient: [['ambient', 'Ambient'], ['calm', 'Calm'], ['room tone', 'Room tone'], ['nature', 'Nature']],
});

export const LENGTHS = Object.freeze([['any', 'Any length'], ['short', 'Under 30 s'], ['medium', '30 s to 2 min'], ['long', 'Over 2 min']]);
const OPENVERSE_LENGTH = { short: 'shortest', medium: 'short' }; // Openverse buckets: shortest < 30 s, short < 2 min
// Formats a browser cannot decode into the mix (MIDI and tracker modules are music scores, not recordings).
const UNDECODABLE = /^(mid|midi|kar|mod|xm|it|s3m)$/i;
const lengthOk = (d, length) => !d || length === 'any' || (length === 'short' ? d < 30 : length === 'medium' ? d >= 30 && d < 120 : d >= 120);

export class AudioSearchError extends Error {
  constructor(message, { status = 0, rateLimited = false, retryAfterSec = 0 } = {}) { super(message); this.name = 'AudioSearchError'; this.status = status; this.rateLimited = rateLimited; this.retryAfterSec = retryAfterSec; }
}

export function parseRetryAfter(value, now = Date.now()) {
  if (!value) return 60;
  const n = Number(value);
  if (Number.isFinite(n) && n >= 0) return Math.min(3600, Math.max(1, Math.ceil(n)));
  const t = Date.parse(value);
  return Number.isFinite(t) ? Math.min(3600, Math.max(1, Math.ceil((t - now) / 1000))) : 60;
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** One raw Openverse audio record → the library item, or null when it must not be offered. */
export function fromOpenverseAudio(hit, { tab = 'music', allowShareAlike = false } = {}) {
  const src = httpsOnly(hit?.url);
  const source = String(hit?.source || hit?.provider || '').toLowerCase();
  if (!hit?.id || !src || hit.mature) return null;
  if (!PROVIDERS.freesound.enabled && (source === 'freesound' || /(^|\.)freesound\.org$/.test(new URL(src).hostname))) return null; // not through Openverse either
  if (!licenceAllowed(hit.license, hit.license_version, { allowShareAlike })) return null;
  if (Number(hit.filesize) > MAX_IMPORT_BYTES) return null;
  const t = licenseTerms(hit.license, hit.license_version);
  const ms = Number(hit.duration);
  return {
    id: `openverse-${hit.id}`, provider: 'openverse', origin: source, kind: hit.category === 'sound_effect' ? 'sfx' : hit.category === 'music' ? 'music' : tab,
    name: str(hit.title) || 'Audio', src, duration: Number.isFinite(ms) && ms > 0 ? Math.round(ms / 100) / 10 : 0, filetype: str(hit.filetype), filesize: Number(hit.filesize) || 0,
    creator: str(hit.creator), creatorUrl: httpsOnly(hit.creator_url), landingUrl: httpsOnly(hit.foreign_landing_url), genres: Array.isArray(hit.genres) ? hit.genres.slice(0, 4) : [],
    license: { code: t.code, version: t.version, label: licenseLabel(t.code, t.version), url: licenseUrl(t.code, t.version, hit.license_url) },
  };
}

/** One /api/wikimedia/audio/search result → the library item (the proxy has already applied the licence rule; it is applied again here). */
export function fromWikimediaAudio(r, { tab = 'music', allowShareAlike = false } = {}) {
  const src = httpsOnly(r?.src);
  if (!r?.id || !src || !licenceAllowed(r.license?.code, r.license?.version, { allowShareAlike })) return null;
  const t = licenseTerms(r.license.code, r.license.version);
  return {
    id: String(r.id), provider: 'wikimedia', origin: 'wikimedia', kind: tab, name: str(r.name) || 'Audio', src, duration: Number(r.duration) || 0, filetype: str(r.filetype), filesize: 0,
    creator: str(r.user), creatorUrl: '', landingUrl: httpsOnly(r.pageURL), genres: [],
    license: { code: t.code, version: t.version, label: licenseLabel(t.code, t.version, r.license.label), url: licenseUrl(t.code, t.version, r.license.url) },
  };
}

// ---------------------------------------------------------------- requests: one shared request per search, a short cache, holds after a 429

const CACHE_MS = 5 * 60 * 1000; const CACHE_MAX = 60;
const cache = new Map(); const inflight = new Map(); const holdUntil = new Map();
export const resetSearchState = () => { cache.clear(); inflight.clear(); holdUntil.clear(); };

async function request(provider, url, { signal, fetchImpl, now }) {
  const key = url;
  const hold = holdUntil.get(provider) || 0;
  if (hold > now()) throw new AudioSearchError(`${PROVIDERS[provider].label} is limiting free searches. Try again in ${Math.ceil((hold - now()) / 1000)} seconds, or use another source.`, { status: 429, rateLimited: true, retryAfterSec: Math.ceil((hold - now()) / 1000) });
  const hit = cache.get(key);
  if (hit && now() - hit.t < CACHE_MS) return hit.value;
  let entry = inflight.get(key);
  if (!entry) {
    const controller = new AbortController();
    entry = { refs: 0, controller };
    entry.promise = (async () => {
      let res;
      try { res = await fetchImpl(url, { signal: controller.signal }); } catch (e) { if (e?.name === 'AbortError') throw e; throw new AudioSearchError(`${PROVIDERS[provider].label} could not be reached.`); }
      if (res.status === 429) {
        const sec = parseRetryAfter(res.headers?.get?.('Retry-After'));
        holdUntil.set(provider, now() + sec * 1000);
        throw new AudioSearchError(`${PROVIDERS[provider].label} is limiting free searches. Try again in ${sec <= 90 ? `${sec} seconds` : 'a few minutes'}, or use another source.`, { status: 429, rateLimited: true, retryAfterSec: sec });
      }
      let body = null; try { body = await res.json(); } catch { /* below */ }
      if (!res.ok || !body || body.ok === false) throw new AudioSearchError(body?.error?.message || `${PROVIDERS[provider].label} search failed (${res.status}).`, { status: res.status });
      cache.set(key, { t: now(), value: body });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      return body;
    })().finally(() => { if (inflight.get(key) === entry) inflight.delete(key); }); // a replacement entry made after this one was aborted stays
    inflight.set(key, entry);
  }
  entry.refs += 1;
  return new Promise((resolve, reject) => {
    const drop = () => {
      entry.refs -= 1;
      if (entry.refs <= 0) { if (inflight.get(key) === entry) inflight.delete(key); entry.controller.abort(); } // an aborted request is never joined again
      reject(Object.assign(new Error('Stopped'), { name: 'AbortError' })); };
    if (signal?.aborted) { drop(); return; }
    signal?.addEventListener('abort', drop, { once: true });
    entry.promise.then((v) => { signal?.removeEventListener('abort', drop); resolve(v); }, (e) => { signal?.removeEventListener('abort', drop); reject(e); });
  });
}

/**
 * Search one provider. params: { tab, query, category (chip word), length, allowShareAlike, page, signal }.
 * Returns { items, hasMore, hidden, unsupported, tooLong } where `hidden` = results left out by the licence/policy rules only, `unsupported` = formats the editor cannot mix (MIDI, tracker modules), `tooLong` = results outside the length filter. Throws AudioSearchError (check .rateLimited).
 */
export async function searchAudio(provider, { tab = 'music', query = '', chip = '', length = 'any', allowShareAlike = false, page = 1, perPage = 20, signal } = {}, { fetchImpl = globalThis.fetch.bind(globalThis), now = Date.now } = {}) {
  if (!PROVIDERS[provider]?.enabled) throw new AudioSearchError(`${PROVIDERS[provider]?.label || provider} is not available.`);
  const t = TABS[tab] || TABS.music;
  const words = [str(query), chip].filter(Boolean).join(' ').trim() || t.defaultQuery;
  const qs = new URLSearchParams();
  if (provider === 'openverse') {
    qs.set('q', t.category ? words : (/ambient/i.test(words) ? words : `${words} ambient`));
    if (t.category) qs.set('category', t.category);
    if (OPENVERSE_LENGTH[length]) qs.set('length', OPENVERSE_LENGTH[length]);
    qs.set('policy', 'library'); // the proxy then enforces the same licence rules and the Freesound exclusion on its side
    if (allowShareAlike) qs.set('allow_share_alike', '1');
    qs.set('license_type', 'commercial,modification');
    qs.set('license', allowShareAlike ? 'cc0,pdm,by,by-sa' : 'cc0,pdm,by');
    if (!PROVIDERS.freesound.enabled) qs.set('excluded_source', 'freesound');
    qs.set('page', String(page)); qs.set('page_size', String(perPage));
  } else {
    qs.set('query', t.category ? `${words} ${t.words}` : words); qs.set('page', String(page)); qs.set('per_page', String(perPage));
  }
  const url = `${provider === 'openverse' ? '/api/openverse/picker' : '/api/wikimedia'}/audio/search?${qs}`; // RNE: Openverse's raw fields come from the picker route
  const body = await request(provider, url, { signal, fetchImpl, now });
  const raw = body.results || [];
  const make = provider === 'openverse' ? fromOpenverseAudio : fromWikimediaAudio;
  // Three separate counts, so the pane says the right thing: left out by the licence/policy rules, formats the editor cannot mix, and too long/short for the filter.
  const items = []; let hidden = 0; let unsupported = 0; let tooLong = 0;
  for (const r of raw) {
    if (UNDECODABLE.test(str(r?.filetype))) { unsupported += 1; continue; }
    const item = make(r, { tab, allowShareAlike });
    if (!item) hidden += 1; else if (!lengthOk(item.duration, length)) tooLong += 1; else items.push(item);
  }
  const pages = Number(body.page_count);
  return { items, hidden, unsupported, tooLong, hasMore: provider === 'openverse' ? (Number.isFinite(pages) ? page < pages : raw.length >= perPage) : !!body.hasMore };
}
