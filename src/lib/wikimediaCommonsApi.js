/**
 * Wikimedia Commons client (openly licensed images) through the MediaWiki Action API.
 *
 * No key is needed. Calls go straight from the browser with origin=* (CORS) and an identifying Api-User-Agent header, as Wikimedia's
 * User-Agent policy asks of browser code (a browser may not set User-Agent itself). Requests are sequential and bounded to one small
 * page; HTTP 429 is reported plainly and never retried in a loop.
 *
 * Licence handling: Commons holds work under many licences and some is non-free. Only the lightest-duty licences are accepted:
 * public domain, Creative Commons Zero and Creative Commons Attribution (CC BY, with an explicit version). Anything NonCommercial,
 * NoDerivatives or ShareAlike, "fair use", or without clear licence metadata (LicenseShortName, LicenseUrl, Artist, Credit, UsageTerms)
 * is dropped. Every kept item carries its licence, author, credit text, file page and source, so the studios can show the credit
 * and prove where the image came from. Remote strings are reduced to plain text here and must be shown with textContent, never innerHTML.
 */

const BASE = 'https://commons.wikimedia.org/w/api.php';
export const WIKIMEDIA_USER_AGENT = 'SmartVideoStockBrowser/1.0 (https://smartvid.app)';
const MAX_PAGE_SIZE = 20;
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const https = (u) => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

/** Plain text from a Commons HTML snippet: tags removed, a few entities decoded, no angle brackets left. Never touches the DOM. */
export function stripHtml(v, n = 300) {
  let s = String(v ?? '');
  // Drop script/style bodies entirely, then every tag (repeat so nested fragments like "<<b>script>" cannot reassemble).
  s = s.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  let prev;
  do { prev = s; s = s.replace(/<[^<>]*>/g, ' '); } while (s !== prev);
  s = s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt' || k === 'gt') return ' ';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    if (k === 'nbsp') return ' ';
    const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    if (!Number.isFinite(cp) || cp < 32 || cp > 0x10ffff || cp === 60 || cp === 62) return ' ';
    try { return String.fromCodePoint(cp); } catch { return ' '; }
  });
  return s.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
}

const meta = (m, k) => stripHtml(m?.[k]?.value, 400);

/**
 * Classifies a licence from Commons metadata. Returns null when it is not allowed.
 * @returns {{ code: 'pd'|'cc0'|'by', version: string, needsCredit: boolean } | null}
 */
export function classifyCommonsLicense(shortName, usageTerms = '') {
  const s = String(shortName || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
  const terms = String(usageTerms || '').toLowerCase();
  if (!s) return null;
  if (/\b(nc|nd|sa|non ?commercial|no ?derivs?|share ?alike|fair use|non free|gfdl|copyrighted|all rights reserved)\b/.test(`${s} ${terms}`)) return null;
  if (/^(cc0|cc zero)\b/.test(s)) return { code: 'cc0', version: '', needsCredit: false };
  if (s === 'public domain' || s === 'pd' || /^pd (old|us|usgov|self|author|ineligible|textlogo|shape)\b/.test(s)) return { code: 'pd', version: '', needsCredit: false };
  const by = s.match(/^cc by (\d\.\d)(?: [a-z]{2,3})?$/); // "CC BY 4.0", "CC BY 3.0 de"; a bare "CC BY" has no explicit version
  if (by) return { code: 'by', version: by[1], needsCredit: true };
  return null;
}

/** One Commons page in the shape the Stock Media browser uses; null when it is not usable or its licence is not allowed. */
export function normalizeCommonsImage(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !page.pageid || !page.title) return null;
  const mime = String(info.mime || '').toLowerCase();
  if (!IMAGE_MIMES.has(mime)) return null;
  const url = https(info.url);
  const filePage = https(info.descriptionurl);
  if (!url || !filePage) return null;
  const m = info.extmetadata || {};
  if (String(m.NonFree?.value || '').toLowerCase() === 'true') return null;
  if (m.Restrictions?.value && /\S/.test(stripHtml(m.Restrictions.value)) && !/^(trademarked|personality rights)$/i.test(stripHtml(m.Restrictions.value))) return null;
  const lic = classifyCommonsLicense(meta(m, 'LicenseShortName'), meta(m, 'UsageTerms'));
  if (!lic) return null;
  const licenseUrl = https(m.LicenseUrl?.value);
  const artist = meta(m, 'Artist');
  const credit = meta(m, 'Credit');
  const usageTerms = meta(m, 'UsageTerms');
  // CC BY is only usable when we can name the author and link the licence; public domain and CC0 still need clear terms.
  if (lic.code === 'by' && (!licenseUrl || !artist)) return null;
  if (!usageTerms && !credit) return null;
  const thumb = https(info.thumburl) || url;
  const title = stripHtml(String(page.title).replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' '), 120) || 'Commons image';
  const licenseName = meta(m, 'LicenseShortName');
  const attribution = lic.needsCredit
    ? `"${title}" by ${artist}${credit && credit !== artist ? ` (${credit})` : ''}, ${licenseName}, via Wikimedia Commons`
    : `${title}${artist ? ` by ${artist}` : ''}, ${licenseName}, via Wikimedia Commons`;
  return {
    id: `commons-img-${page.pageid}`,
    type: 'image',
    source: 'wikimedia',
    provider: 'wikimedia',
    name: title,
    url,
    thumbnail: thumb,
    width: Number(info.width) || undefined,
    height: Number(info.height) || undefined,
    asset_type: 'image',
    src: { original: url, large: url, medium: thumb, small: thumb },
    photographer: artist,
    photographer_url: '',
    license: { code: lic.code, version: lic.version, name: licenseName, url: licenseUrl, needsCredit: lic.needsCredit },
    attribution: attribution.slice(0, 500),
    creditText: credit,
    usageTerms,
    sourceUrl: filePage,
    sourceProvider: 'Wikimedia Commons',
    metadata: { commonsPageId: page.pageid, commonsTitle: String(page.title) },
  };
}

/**
 * @param {{ query?: string, page?: number, per_page?: number, thumbWidth?: number, signal?: AbortSignal, fetchImpl?: typeof fetch }} o
 * @returns {Promise<{ items: object[], total: number, hasMore: boolean, skipped: number }>}
 */
export async function searchCommonsImages({ query = '', page = 1, per_page = 20, thumbWidth = 480, signal, fetchImpl } = {}) {
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!f) throw new Error('Wikimedia Commons needs a browser with fetch.');
  const term = String(query ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!term) return { items: [], total: 0, hasMore: false, skipped: 0 };
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(per_page) || 1));
  const q = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: `${term} filetype:bitmap`, gsrnamespace: '6', gsrlimit: String(size),
    gsroffset: String((Math.max(1, Math.floor(page) || 1) - 1) * size), gsrinfo: 'totalhits',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(Math.min(1000, Math.max(100, Math.floor(thumbWidth) || 480))),
    iiextmetadatafilter: 'LicenseShortName|LicenseUrl|UsageTerms|Artist|Credit|NonFree|Restrictions',
  });
  let res;
  try {
    res = await f(`${BASE}?${q}`, { headers: { Accept: 'application/json', 'Api-User-Agent': WIKIMEDIA_USER_AGENT }, signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('Wikimedia Commons could not be reached. Check the connection and try again.');
  }
  if (res.status === 429) throw new Error('Wikimedia Commons has paused searches from this connection for a while. Try again later, or use Pexels or Pixabay.');
  if (!res.ok) throw new Error(`Wikimedia Commons could not search (${res.status}).`);
  const data = await res.json();
  if (data?.error) throw new Error(`Wikimedia Commons could not search (${String(data.error.code || 'error').slice(0, 40)}).`);
  const pages = (Array.isArray(data?.query?.pages) ? data.query.pages : []).slice().sort((a, b) => (a.index || 0) - (b.index || 0));
  const items = pages.map(normalizeCommonsImage).filter(Boolean);
  return {
    items,
    total: Number(data?.query?.searchinfo?.totalhits) || 0,
    hasMore: !!data?.continue?.gsroffset,
    skipped: pages.length - items.length,
  };
}
