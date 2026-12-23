/**
 * Netlify function: Openverse proxy at /api/openverse/* (see netlify.toml). Openly licensed images and audio.
 * Openverse is a public API with anonymous rate limits (it answers 429 when they are reached, which is passed on, never
 * worked around). Only files whose licence allows commercial use and changes are returned, each with its attribution and
 * source link. Results are cached for an hour.
 */
import { makeHandler, upstreamGet, cleanParams, requireQuery, num, str, perPage } from './_shared/stockProxy.js';
import { pickerRoutes } from './_shared/openversePicker.js';
import { licenseTerms, usableCommercially, attributionText, httpsOnly } from './_shared/mediaLicense.js';

export const OPENVERSE_ORIGIN = 'https://api.openverse.org';
const HEADERS = { 'User-Agent': 'SmartVideoGO/1.0 (+https://go.smartvid.app)' };

export function openverseUrl(path, params) {
  const qs = new URLSearchParams(cleanParams(params));
  return `${OPENVERSE_ORIGIN}${path}?${qs.toString()}`;
}

/** One Openverse hit → the common stock shape, or null when it may not be used commercially / edited. */
export function normalizeOpenverse(hit, kind) {
  const terms = licenseTerms(hit?.license, hit?.license_version);
  if (!hit?.id || hit.mature || !usableCommercially(terms)) return null;
  const src = httpsOnly(hit.url);
  if (!src) return null;
  const licenseLabel = `CC ${terms.code.toUpperCase()}${terms.version ? ` ${terms.version}` : ''}`.replace('CC CC0', 'CC0').replace('CC PDM', 'Public Domain Mark');
  const licenseUrl = httpsOnly(hit.license_url);
  return {
    id: `openverse-${hit.id}`,
    source: 'openverse',
    kind,
    name: String(hit.title || '').trim() || `Openverse ${hit.id}`,
    src,
    thumbnail: httpsOnly(hit.thumbnail) || (kind === 'image' ? src : ''),
    width: Number(hit.width) || 0,
    height: Number(hit.height) || 0,
    duration: Number(hit.duration) ? Math.round(Number(hit.duration) / 1000) : 0,
    filetype: String(hit.filetype || ''),
    user: String(hit.creator || ''),
    pageURL: httpsOnly(hit.foreign_landing_url),
    license: { code: terms.code, version: terms.version, label: licenseLabel, url: licenseUrl, attributionRequired: terms.attributionRequired, shareAlike: terms.shareAlike },
    attribution: attributionText({ title: hit.title, creator: hit.creator, license: licenseLabel, licenseUrl, provider: `Openverse${hit.source ? ` / ${hit.source}` : ''}` }),
  };
}

async function search(kind, q, ctx) {
  const path = kind === 'image' ? '/v1/images/' : '/v1/audio/';
  const size = Math.max(1, perPage(q.per_page, 20, 20)); // anonymous requests are limited to 20 per page
  const data = await upstreamGet(openverseUrl(path, {
    q: requireQuery(q.query, kind),
    license_type: 'commercial,modification',
    mature: 'false',
    page: q.page || '1',
    page_size: size,
    aspect_ratio: kind === 'image' ? str(q.orientation) === 'landscape' ? 'wide' : str(q.orientation) === 'portrait' ? 'tall' : str(q.orientation) === 'square' ? 'square' : undefined : undefined,
    size: kind === 'image' ? str(q.size) : undefined,
    category: str(q.category),
    source: str(q.provider),
    extension: str(q.extension),
    length: kind === 'audio' ? str(q.length) : undefined,
  }), { headers: HEADERS, fetchImpl: ctx.fetchImpl, label: 'Openverse' });
  const results = (data.results || []).map((h) => normalizeOpenverse(h, kind)).filter(Boolean);
  return { ok: true, provider: 'openverse', results, page: num(q.page) || 1, pageCount: Number(data.page_count) || 0, total: Number(data.result_count) || 0, hiddenByLicense: (data.results || []).length - results.length };
}

export const routes = [
  [/^images\/search$/, (q, _m, ctx) => search('image', q, ctx)],
  [/^audio\/search$/, (q, _m, ctx) => search('audio', q, ctx)],
  [/^health$/, async () => ({ status: 'ok', baseUrl: OPENVERSE_ORIGIN, needsKey: false })],
  // /api/openverse/picker/*: Openverse's own fields passed through for the personalization / cinegen pickers and the Postmill stock tools.
  ...pickerRoutes,
];

export const handler = makeHandler('openverse', routes, { cacheSeconds: 3600 });
