/**
 * Client for the openly licensed stock proxies (/api/openverse, /api/wikimedia). No key is needed on either side.
 *
 * The proxies already return only files whose licence allows commercial use and changes (public domain, CC0, CC BY,
 * CC BY-SA), each with its credit line and source link. This client turns a result into the item shape the stock
 * browser uses, keeping the licence and credit on the item so a studio can show them where the licence needs it.
 * Both providers rate-limit anonymous use: a 429 becomes a clear message and nothing is retried automatically.
 */

export class OpenMediaError extends Error {
  constructor(message, status = 0) { super(message); this.name = 'OpenMediaError'; this.status = status; }
}

const LABEL = { openverse: 'Openverse', wikimedia: 'Wikimedia Commons' };

async function get(provider, params, fetchImpl = globalThis.fetch) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  let res;
  try { res = await fetchImpl(`/api/${provider}/images/search?${qs}`); } catch { throw new OpenMediaError(`${LABEL[provider]} could not be reached`); }
  if (res.status === 429) throw new OpenMediaError(`${LABEL[provider]} is limiting free searches right now. Try again in a minute, or use another source.`, 429);
  let body = null;
  try { body = await res.json(); } catch { /* handled below */ }
  if (!res.ok || !body || body.ok === false) throw new OpenMediaError(body?.error?.message || `${LABEL[provider]} search failed (${res.status})`, res.status);
  return body;
}

export const searchOpenverseImages = (p, f) => get('openverse', { query: p?.query, page: p?.page, per_page: p?.per_page, orientation: p?.orientation }, f);
export const searchWikimediaImages = (p, f) => get('wikimedia', { query: p?.query, page: p?.page, per_page: p?.per_page }, f);

/** One proxy result → a stock browser item (same fields the Pexels and Pixabay items carry, plus licence and credit). */
export function normalizeOpenMedia(hit, provider) {
  if (!hit?.src) return null;
  return {
    id: hit.id,
    type: 'image',
    source: provider,
    provider,
    name: hit.name || `${LABEL[provider]} image`,
    url: hit.src,
    thumbnail: hit.thumbnail || hit.src,
    width: hit.width || undefined,
    height: hit.height || undefined,
    asset_type: 'image',
    src: { original: hit.src, large: hit.src, medium: hit.thumbnail || hit.src, small: hit.thumbnail || hit.src },
    photographer: hit.user || '',
    photographer_url: hit.pageURL || '',
    pexelsUrl: hit.pageURL || '',
    license: hit.license || null,
    attribution: hit.attribution || '',
    metadata: { user: hit.user, licenseLabel: hit.license?.label || '', licenseUrl: hit.license?.url || '', attributionRequired: !!hit.license?.attributionRequired, attribution: hit.attribution || '', sourcePage: hit.pageURL || '' },
  };
}
