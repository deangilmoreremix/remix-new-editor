/**
 * Openverse API client (openly licensed images).
 *
 * Openverse needs no key for anonymous searches, so this calls api.openverse.org straight from the browser and nothing secret is
 * involved. Anonymous searches are rate limited per visitor; a refused request is reported as such, never retried in a loop.
 *
 * Licence handling: by default only work that may be used commercially AND changed is requested ("commercial,modification"), and
 * only under licences with the lightest duty: Creative Commons Zero, public domain and plain "by" (credit the creator). Share-alike
 * ("by-sa") is left out on purpose: it can bind the finished video or page to the same licence. "by" work has to be credited, so every item carries its licence, its credit text and
 * where it came from; the studios store these with the picked image. Creative Commons Zero and public-domain work needs no credit.
 */

const BASE = 'https://api.openverse.org/v1';
export const OPENVERSE_LICENSE_TYPES = Object.freeze({
  commercialAndEditable: 'commercial,modification',
  commercial: 'commercial',
  any: '',
});

/** Licences that need no credit. */
const NO_CREDIT = new Set(['cc0', 'pdm']);
/** Licences offered by default (Openverse's own codes). */
export const OPENVERSE_DEFAULT_LICENSES = 'cc0,pdm,by';

const https = (u) => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
const text = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** One Openverse result in the shape the Stock Media browser uses (same fields as its Pexels and Pixabay items). */
export function normalizeOpenverseImage(hit) {
  const url = https(hit?.url);
  if (!url || !hit?.id) return null;
  const thumb = https(hit.thumbnail) || url;
  const license = text(hit.license, 20).toLowerCase();
  const credit = text(hit.attribution, 400) || (text(hit.creator) ? `${text(hit.title, 80) || 'Image'} by ${text(hit.creator)}` : '');
  return {
    id: `openverse-img-${hit.id}`,
    type: 'image',
    source: 'openverse',
    provider: 'openverse',
    name: text(hit.title, 120) || 'Openverse image',
    url,
    thumbnail: thumb,
    width: Number(hit.width) || undefined,
    height: Number(hit.height) || undefined,
    asset_type: 'image',
    src: { original: url, large: url, medium: thumb, small: thumb },
    photographer: text(hit.creator),
    photographer_url: https(hit.creator_url),
    // What a later publish needs to show the credit and to prove where the image came from.
    license: { code: license, version: text(hit.license_version, 10), url: https(hit.license_url), needsCredit: !NO_CREDIT.has(license) },
    attribution: credit,
    sourceUrl: https(hit.foreign_landing_url),
    sourceProvider: text(hit.provider || hit.source, 40),
    metadata: { openverseId: hit.id, tags: (hit.tags || []).map((t) => text(t?.name, 40)).filter(Boolean).slice(0, 10) },
  };
}

/**
 * @param {{ query?: string, page?: number, per_page?: number, licenseType?: string, licenses?: string, orientation?: string, signal?: AbortSignal, fetchImpl?: typeof fetch }} o
 * @returns {Promise<{ items: object[], total: number, pageCount: number }>}
 */
export async function searchOpenverseImages({ query = '', page = 1, per_page = 20, licenseType = OPENVERSE_LICENSE_TYPES.commercialAndEditable, licenses = OPENVERSE_DEFAULT_LICENSES, orientation = '', signal, fetchImpl } = {}) {
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!f) throw new Error('Openverse needs a browser with fetch.');
  const q = new URLSearchParams({ page: String(Math.max(1, Math.floor(page))), page_size: String(Math.min(20, Math.max(1, Math.floor(per_page)))) });
  if (text(query)) q.set('q', text(query, 200));
  if (licenseType) q.set('license_type', licenseType);
  if (licenses) q.set('license', licenses);
  if (['tall', 'wide', 'square'].includes(orientation)) q.set('aspect_ratio', orientation);
  const res = await f(`${BASE}/images/?${q}`, { headers: { Accept: 'application/json' }, signal });
  if (res.status === 429) throw new Error('Openverse has paused searches from this connection for a while. Try again later, or use Pexels or Pixabay.');
  if (!res.ok) throw new Error(`Openverse could not search (${res.status}).`);
  const data = await res.json();
  return {
    items: (Array.isArray(data?.results) ? data.results : []).map(normalizeOpenverseImage).filter(Boolean),
    total: Number(data?.result_count) || 0,
    pageCount: Number(data?.page_count) || 0,
  };
}
