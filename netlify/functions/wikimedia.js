/**
 * Netlify function: Wikimedia Commons proxy at /api/wikimedia/* (see netlify.toml). Openly licensed images.
 * Commons asks automated clients to send a descriptive User-Agent and to keep request rates modest; both are done here
 * and results are cached for an hour. Only files whose licence allows commercial use and changes are returned, each with
 * its credit line and source page. Files Commons marks as non-free are never returned.
 */
import { makeHandler, upstreamGet, cleanParams, requireQuery, perPage } from './_shared/stockProxy.js';
import { licenseTerms, usableCommercially, attributionText, stripHtml, httpsOnly } from './_shared/mediaLicense.js';

export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'SmartVideoGO/1.0 (https://go.smartvid.app; stock media search)' };
const IMAGE_MIME = /^image\/(jpeg|png|webp|gif|svg\+xml)$/;

export function commonsUrl(params) {
  return `${COMMONS_API}?${new URLSearchParams(cleanParams({ format: 'json', formatversion: '2', origin: '*', ...params })).toString()}`;
}

/** One Commons page → the common stock shape, or null when it may not be used commercially / edited. */
export function normalizeCommons(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !IMAGE_MIME.test(String(info.mime || ''))) return null;
  const meta = info.extmetadata || {};
  const val = (k) => stripHtml(meta[k]?.value);
  if (/^true$/i.test(val('NonFree'))) return null;
  const short = val('LicenseShortName');
  const terms = licenseTerms(short || val('License'));
  if (!usableCommercially(terms)) return null;
  const src = httpsOnly(info.url);
  if (!src) return null;
  const title = String(page.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const creator = val('Artist') || val('Credit');
  const licenseUrl = httpsOnly(meta.LicenseUrl?.value);
  return {
    id: `wikimedia-${page.pageid}`,
    source: 'wikimedia',
    kind: 'image',
    name: title || `Wikimedia ${page.pageid}`,
    src,
    thumbnail: httpsOnly(info.thumburl) || src,
    width: Number(info.width) || 0,
    height: Number(info.height) || 0,
    duration: 0,
    filetype: String(info.mime).split('/')[1] || '',
    user: creator.slice(0, 200),
    pageURL: httpsOnly(info.descriptionurl),
    license: { code: terms.code, version: terms.version, label: short || terms.code.toUpperCase(), url: licenseUrl, attributionRequired: terms.attributionRequired, shareAlike: terms.shareAlike },
    attribution: attributionText({ title, creator: creator.slice(0, 200), license: short, licenseUrl, provider: 'Wikimedia Commons' }),
  };
}

export const routes = [
  [/^images\/search$/, async (q, _m, ctx) => {
    const limit = Math.max(1, perPage(q.per_page, 30, 20));
    const page = Math.max(1, Number(q.page) || 1);
    const data = await upstreamGet(commonsUrl({
      action: 'query', generator: 'search', gsrnamespace: '6', gsrsearch: `${requireQuery(q.query, 'image')} filetype:bitmap`,
      gsrlimit: limit, gsroffset: (page - 1) * limit,
      prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '640', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Credit|NonFree|License',
    }), { headers: HEADERS, fetchImpl: ctx.fetchImpl, label: 'Wikimedia Commons' });
    const pages = (data.query?.pages || []).slice().sort((a, b) => (a.index || 0) - (b.index || 0));
    const results = pages.map(normalizeCommons).filter(Boolean);
    return { ok: true, provider: 'wikimedia', results, page, hasMore: !!data.continue, hiddenByLicense: pages.length - results.length };
  }],
  [/^health$/, async () => ({ status: 'ok', baseUrl: COMMONS_API, needsKey: false })],
];

export const handler = makeHandler('wikimedia', routes, { cacheSeconds: 3600 });
