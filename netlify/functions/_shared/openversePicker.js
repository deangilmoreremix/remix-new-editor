/**
 * Openverse "picker" routes, served by the openverse function under /api/openverse/picker/* (see netlify/functions/openverse.js).
 * The plain /api/openverse/images|audio/search routes belong to the stock browser (normalized, commercial-only results);
 * these routes pass Openverse's own fields through untouched for the personalization / cinegen pickers and the Postmill stock tools.
 * Openverse (https://api.openverse.org/v1/) indexes openly licensed images and audio (music, sound effects).
 * Same route style as pexels.js / pixabay.js, built on the shared stockProxy utilities.
 *
 * Auth is optional: anonymous requests work with lower rate limits. For higher limits set an Openverse OAuth
 * access token as OPENVERSE_API_TOKEN (Netlify environment variable), or send a user's own token in the
 * `x-openverse-api-key` header. The token is only ever sent to api.openverse.org.
 *
 * Provenance fields (creator, creator_url, license, license_version, license_url, attribution, source,
 * foreign_landing_url) are passed through untouched so the client can keep creator info and usage conditions.
 */
import {
  upstreamGet, cleanParams, httpError, requireQuery, str, perPage,
} from './stockProxy.js';

export const OPENVERSE_PICKER_BASE_URL = 'https://api.openverse.org/v1';

export function openversePickerUrl(path, params) {
  const qs = new URLSearchParams(cleanParams(params)).toString();
  return `${OPENVERSE_PICKER_BASE_URL}${path}${qs ? `?${qs}` : ''}`;
}

function authHeaders(event) {
  const headers = event.headers || {};
  const fromHeader = headers['x-openverse-api-key'] || headers['X-Openverse-Api-Key'];
  const token = String(fromHeader || process.env.OPENVERSE_API_TOKEN || '').trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const get = async (path, params, ctx) => {
  const headers = authHeaders(ctx.event);
  try {
    return await upstreamGet(openversePickerUrl(path, params), {
      headers: { Accept: 'application/json', ...headers },
      fetchImpl: ctx.fetchImpl,
      label: 'Openverse',
    });
  } catch (err) {
    // Defence in depth: never let a token echoed in an upstream error body reach the browser.
    const token = (headers.Authorization || '').replace(/^Bearer /, '');
    if (token && err?.message) err.message = err.message.split(token).join('[redacted]');
    throw err;
  }
};

const id = (m, what) => {
  // Openverse ids are UUIDs; refuse anything else so a path can never be smuggled upstream.
  if (!m[1] || !/^[0-9a-fA-F-]{8,64}$/.test(m[1])) throw httpError(400, 'BAD_REQUEST', `${what} id is required`);
  return encodeURIComponent(m[1]);
};

const licenseType = (v) => {
  const wanted = String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const ok = wanted.filter((x) => x === 'commercial' || x === 'modification');
  return ok.length ? ok.join(',') : 'commercial';
};

const common = (q) => ({
  page: q.page || '1',
  page_size: perPage(q.page_size || q.per_page, 20),
  // SmartVideo output is used for business outreach and marketing, so default to licences that allow commercial use.
  // A client may narrow to 'commercial,modification' but cannot widen to non-commercial licences through this proxy.
  license_type: licenseType(q.license_type),
  license: str(q.license),
  source: str(q.source),
  category: str(q.category),
  extension: str(q.extension),
  creator: str(q.creator),
  tags: str(q.tags),
  title: str(q.title),
  filter_dead: 'true',
  // Mature content is always excluded; clients cannot opt in through this proxy.
  mature: 'false',
});

// The audio library studio (src/lib/outreach/audio) asks for `policy=library`: its licence rules are then enforced HERE, not only in the browser,
// so a direct call cannot get non-commercial / no-derivatives audio or Freesound results through this route. Other callers (the personalization
// and cinegen pickers) send no `policy` and behave as before.
const LIBRARY_LICENSES = ['cc0', 'pdm', 'by'];
const csv = (v) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
export function libraryAudioPolicy(q) {
  const allowed = q.allow_share_alike === '1' || q.allow_share_alike === 'true' ? [...LIBRARY_LICENSES, 'by-sa'] : LIBRARY_LICENSES;
  const asked = csv(q.license);
  const license = asked.length ? asked.filter((l) => allowed.includes(l)) : allowed;
  if (!license.length) throw httpError(400, 'BAD_REQUEST', `license must be one of: ${allowed.join(', ')}`);
  if (csv(q.source).includes('freesound')) throw httpError(400, 'BAD_REQUEST', 'source freesound is not available');
  return {
    license: license.join(','),
    license_type: 'commercial,modification',
    excluded_source: [...new Set(['freesound', ...csv(q.excluded_source)])].join(','),
  };
}

export const pickerRoutes = [
  [/^picker\/images\/search$/, (q, _m, ctx) => get('/images/', {
    q: requireQuery(q.q || q.query, 'image'),
    aspect_ratio: str(q.aspect_ratio), // tall | wide | square
    size: str(q.size), // small | medium | large
    ...common(q),
  }, ctx)],
  [/^picker\/images\/([^/]+)$/, (_q, m, ctx) => get(`/images/${id(m, 'image')}/`, {}, ctx)],
  [/^picker\/audio\/search$/, (q, _m, ctx) => get('/audio/', {
    q: requireQuery(q.q || q.query, 'audio'),
    length: str(q.length), // shortest | short | medium | long
    genres: str(q.genres),
    // Catalogues the studio leaves out of audio results (Freesound, whose own API terms need an agreement for commercial use).
    excluded_source: str(q.excluded_source),
    ...common(q),
    ...(q.policy === 'library' ? libraryAudioPolicy(q) : {}),
  }, ctx)],
  [/^picker\/audio\/([^/]+)$/, (_q, m, ctx) => get(`/audio/${id(m, 'audio')}/`, {}, ctx)],
];

