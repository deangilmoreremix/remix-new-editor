/**
 * Netlify function: Pixabay proxy at /api/pixabay/* (see netlify.toml).
 * Same routes and parameters as backend/services/pixabayProxyService.js.
 * Key: the user's own key sent in the `x-pixabay-api-key` header (no screen sets it any more; the server key is the normal path)
 * when present, otherwise PIXABAY_API_KEY (Netlify environment variable).
 *
 * Pixabay asks for results to be cached for 24 hours, hence the
 * Cache-Control max-age of 86400.
 */
/* global AbortSignal */
import {
  makeHandler, upstreamGet, cleanParams, httpError, requireQuery, num, str, perPage,
} from './_shared/stockProxy.js';

// Origin only: the endpoint paths ('/api/', '/api/videos/') carry /api.
export const PIXABAY_ORIGIN = 'https://pixabay.com';

export function pixabayUrl(path, params, key) {
  const qs = new URLSearchParams({ key, ...cleanParams(params) });
  return `${PIXABAY_ORIGIN}${path}?${qs.toString()}`;
}

export function resolveKey(event) {
  const headers = event?.headers || {};
  const fromHeader = Object.entries(headers).find(([k]) => k.toLowerCase() === 'x-pixabay-api-key')?.[1];
  const key = String(fromHeader || process.env.PIXABAY_API_KEY || '').trim();
  if (!key) throw httpError(503, 'PIXABAY_NOT_CONFIGURED', 'No Pixabay API key available. Set PIXABAY_API_KEY in the Netlify environment.');
  return key;
}

const get = (path, params, ctx) => upstreamGet(pixabayUrl(path, params, resolveKey(ctx.event)), { fetchImpl: ctx.fetchImpl, label: 'Pixabay' });

// Pixabay accepts 3-200 per page; the proxy caps at 50.
const pixabayPerPage = (v) => Math.max(3, perPage(v, 50));
const IMAGE_TYPES = new Set(['all', 'photo', 'illustration', 'vector']);
const VIDEO_TYPES = new Set(['all', 'film', 'animation']);
const imageType = (v) => (IMAGE_TYPES.has(String(v)) ? String(v) : 'photo');
const videoType = (v, fallback) => (VIDEO_TYPES.has(String(v)) ? String(v) : fallback);
const safe = (v) => (v === undefined || v === 'true' || v === true ? 'true' : 'false');

export const routes = [
  [/^images\/search$/, (q, _m, ctx) => get('/api/', {
    q: requireQuery(q.query, 'image'),
    image_type: imageType(q.image_type),
    orientation: str(q.orientation),
    page: q.page || '1',
    per_page: pixabayPerPage(q.per_page),
    safesearch: safe(q.safe_search),
    min_width: num(q.min_width),
    min_height: num(q.min_height),
    editors_choice: q.editors_choice === 'true' ? 'true' : undefined,
    category: str(q.category),
    order: str(q.order),
    colors: str(q.colors),
  }, ctx)],
  [/^images\/curated$/, (q, _m, ctx) => get('/api/', {
    image_type: imageType(q.image_type),
    page: q.page || '1',
    per_page: pixabayPerPage(q.per_page),
    safesearch: safe(q.safe_search),
    editors_choice: q.editors_choice === 'true' ? 'true' : undefined,
    category: str(q.category),
    order: str(q.order),
  }, ctx)],
  [/^videos\/search$/, (q, _m, ctx) => get('/api/videos/', {
    q: requireQuery(q.query, 'video'),
    video_type: videoType(q.video_type, undefined),
    orientation: str(q.orientation),
    page: q.page || '1',
    per_page: pixabayPerPage(q.per_page),
    safesearch: safe(q.safe_search),
    min_duration: num(q.min_duration),
    max_duration: num(q.max_duration),
    min_width: num(q.min_width),
    min_height: num(q.min_height),
    category: str(q.category),
    order: str(q.order),
  }, ctx)],
  [/^videos\/popular$/, (q, _m, ctx) => get('/api/videos/', {
    video_type: videoType(q.video_type, 'film'),
    page: q.page || '1',
    per_page: pixabayPerPage(q.per_page),
    safesearch: safe(q.safe_search),
    min_duration: num(q.min_duration),
    max_duration: num(q.max_duration),
    min_width: num(q.min_width),
    min_height: num(q.min_height),
    category: str(q.category),
    order: str(q.order),
  }, ctx)],
  [/^health$/, async () => ({ status: 'ok', baseUrl: PIXABAY_ORIGIN, hasServerKey: Boolean((process.env.PIXABAY_API_KEY || '').trim()) })],
];

const apiHandler = makeHandler('pixabay', routes, { cacheSeconds: 86400 });

// Copy of a Pixabay file for the browser. cdn.pixabay.com sends no CORS headers, so the page cannot fetch it itself, and
// Pixabay forbids permanent hotlinking, so the page must hold its own copy. Netlify caps a response at 6 MB (base64 adds a third).
export const DOWNLOAD_HOST = 'cdn.pixabay.com'; // videos, and photos on the CDN
export const DOWNLOAD_PHOTO_HOST = 'pixabay.com'; // search results link photos as https://pixabay.com/get/...
export const MAX_DOWNLOAD_BYTES = 4_200_000;
// Answer before Netlify ends the function (10 s by default) so the page gets a clear error, not a hung request.
export const UPSTREAM_TIMEOUT_MS = 8000;
const plain = (statusCode, message) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: { message } }) });

export async function downloadFile(rawUrl, fetchImpl = globalThis.fetch) {
  let url;
  try { url = new URL(String(rawUrl || '')); } catch { return plain(400, 'A Pixabay file URL is required.'); }
  const allowed = url.protocol === 'https:' && (url.hostname === DOWNLOAD_HOST || (url.hostname === DOWNLOAD_PHOTO_HOST && url.pathname.startsWith('/get/')));
  if (!allowed) return plain(400, 'Only Pixabay files can be copied.');
  const res = await fetchImpl(url.toString(), { redirect: 'error', signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  if (!res.ok) return plain(502, `Pixabay returned ${res.status}.`);
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > MAX_DOWNLOAD_BYTES) return plain(413, 'This file is too large to copy. Try a smaller result.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD_BYTES) return plain(413, 'This file is too large to copy. Try a smaller result.');
  return { statusCode: 200, isBase64Encoded: true, body: buf.toString('base64'), headers: { 'Content-Type': res.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' } };
}

export const handler = async (event) => {
  if (event.httpMethod === 'GET' && /\/download\/?$/.test(event.path || '')) {
    try { return await downloadFile(event.queryStringParameters?.url); } catch (err) { return err?.name === 'TimeoutError' ? plain(504, 'Pixabay took too long to respond. Try again or pick another result.') : plain(502, 'Could not copy this file.'); }
  }
  return apiHandler(event);
};
