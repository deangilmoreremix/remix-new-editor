// netlify/functions/landing-pages-server.js
//
// Server-side video-page behaviours that must not be left to the browser (Video Pages slice 3, ported from OpenHiggsBolt).
// Uses the shared Supabase project through the service role, so every query here is scoped by hand.
//
//   Public (no sign-in; the page id and the opaque ?c= contact id are the only inputs)
//     POST { action: 'contact', pageId, contactId }            -> { ok, tokens, variant }   allow-listed fields only; revoked/unknown -> empty
//     POST { action: 'events',  pageId, session, events, contactId? } -> { ok, accepted, stored }
//   Owner (Authorization: Bearer <Clerk session token>)
//     POST { action: 'revoke' | 'restore', pageId, contactId } -> { ok, revoked }
//     POST { action: 'variant', pageId, contactId, variant }   -> { ok }   (variant null clears it)
//     POST { action: 'save', pageId, patch, expectedVersion?, overwrite? } -> { ok, page, version }  publish quality gate, also on saves to a live page;
//                                                              a stale expectedVersion (title+config changed elsewhere) -> 409 STALE_PAGE unless overwrite:true
//
// Rate limits (public.rate_limit_check): events 1200/min per page and 120/min per address+page.

import { createClient } from '@supabase/supabase-js';
import { verifyClerkToken } from './_shared/clerkAuth.js';
import { resolvePublicContact } from '../../src/lib/landingPages/server/contactVariant.js';
import { setContactVariant, clearContactVariant, setLinkRevoked } from '../../src/lib/landingPages/server/contactVariantAdmin.js';
import { recordInteractions, listInteractions } from '../../src/lib/landingPages/server/interactions.js';
import { HttpError } from '../../src/lib/landingPages/server/errors.js';
import { getOwnedPage, prepareOwnerConfig, validPageId } from '../../src/lib/landingPages/server/pages.js';
import { assertPublishable, assertPublishSettings, assertNoNewCritical } from '../../src/lib/landingPages/server/publishGate.js';
import { safeImageUrl } from '../../src/lib/landingPages/templates.js';
import { pageVersion, STALE_PAGE_MESSAGE } from '../../src/lib/landingPages/pageVersion.js';

export const EVENTS_PER_PAGE_PER_MIN = 1200;
export const EVENTS_PER_ADDRESS_PER_MIN = 120;

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const failure = (e) => (e instanceof HttpError
  ? json(e.status, { ok: false, error: { code: e.code, message: e.message, ...(e.extra || {}) } })
  : json(500, { ok: false, error: { code: 'SERVER_ERROR', message: 'Something went wrong' } }));

async function sha(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new globalThis.TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** True when the call is allowed. A failing limiter never blocks a visitor (fail open), like lead-capture. */
export async function underEventLimits(db, pageId, addressKey) {
  try {
    const [page, client] = await Promise.all([
      db.rpc('rate_limit_check', { p_scope: 'page-events', p_key: pageId, p_limit: EVENTS_PER_PAGE_PER_MIN, p_window_seconds: 60 }),
      db.rpc('rate_limit_check', { p_scope: 'page-events-client', p_key: await sha(`${addressKey}|${pageId}`), p_limit: EVENTS_PER_ADDRESS_PER_MIN, p_window_seconds: 60 }),
    ]);
    return page.data?.allowed !== false && client.data?.allowed !== false;
  } catch { return true; }
}

/** The owner's page update with the server-side gate (exported for tests). */
export async function savePage(db, userId, pageId, patch = {}, { expectedVersion = '', overwrite = false } = {}) {
  const current = await getOwnedPage(db, userId, pageId);
  // Conflict check: the caller says which version of title+config it opened; if the stored page is different, someone saved in between and
  // this save is refused (409) unless the owner chose to replace it. Read-then-write: two saves in the same few milliseconds can still both pass.
  if (expectedVersion && !overwrite && ('config' in patch || 'title' in patch)) {
    const now = pageVersion(current);
    if (String(expectedVersion) !== now) throw new HttpError(409, 'STALE_PAGE', STALE_PAGE_MESSAGE, { version: now });
  }
  const row = {};
  if ('title' in patch) row.title = String(patch.title || 'Untitled page').slice(0, 200);
  if ('config' in patch) row.config = prepareOwnerConfig(current.config, patch.config);
  // After the private-profile migration the trigger only removes a stored profile on an explicit JSON null (before it, the null is just stripped from public reads).
  if ('config' in patch && row.config && patch.config && typeof patch.config === 'object' && 'businessProfile' in patch.config && !row.config.businessProfile) row.config.businessProfile = null;
  if ('posterUrl' in patch) row.poster_url = safeImageUrl(patch.posterUrl) || null;
  if ('published' in patch) row.published = !!patch.published;
  if (!Object.keys(row).length) throw new HttpError(400, 'NOTHING_TO_UPDATE', 'Nothing to update');
  const live = 'published' in row ? row.published : !!current.published;
  if ('config' in patch && live) assertPublishSettings(patch.config?.publish);
  const gatePage = { video_url: current.video_url, title: row.title ?? current.title, poster_url: 'poster_url' in row ? row.poster_url : current.poster_url };
  if (row.published === true) assertPublishable({ config: row.config ?? current.config, page: gatePage });
  // Already live: a save may not add a critical problem the page did not have (an API caller sending only `config` cannot bypass the gate).
  else if (live && current.published && 'config' in patch) assertNoNewCritical({ before: current.config, after: row.config, page: gatePage });
  const { data, error } = await db.from('landing_pages').update(row).eq('id', pageId).eq('clerk_user_id', userId)
    .select('id, title, video_url, poster_url, config, published, updated_at').single();
  if (error) throw new HttpError(500, 'DB_ERROR', 'Could not save the page');
  return data;
}

const OWNER_ACTIONS = new Set(['revoke', 'restore', 'variant', 'save', 'interactions']);

export async function handle(body, { db, userId = null, addressKey = 'unknown' } = {}) {
  try {
    const b = body && typeof body === 'object' ? body : {};
    if (!validPageId(b.pageId)) throw new HttpError(400, 'BAD_PAGE', 'Bad page id');
    if (OWNER_ACTIONS.has(b.action) && !userId) throw new HttpError(401, 'UNAUTHORIZED', 'Sign in to manage your pages');
    switch (b.action) {
      case 'contact': {
        const { tokens, variant } = await resolvePublicContact(db, b.pageId, b.contactId);
        return json(200, { ok: true, tokens, variant });
      }
      case 'events': {
        if (!(await underEventLimits(db, b.pageId, addressKey))) return json(429, { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many events' } });
        const r = await recordInteractions(db, b.pageId, b, b.contactId ?? null);
        return json(200, { ok: true, ...r });
      }
      case 'interactions': return json(200, { ok: true, ...(await listInteractions(db, userId, b.pageId, { since: b.since, limit: b.limit })) });
      case 'revoke':
      case 'restore': {
        await setLinkRevoked(db, userId, b.pageId, b.contactId, b.action === 'revoke');
        return json(200, { ok: true, revoked: b.action === 'revoke' });
      }
      case 'variant': {
        if (b.variant === null) await clearContactVariant(db, userId, b.pageId, b.contactId);
        else await setContactVariant(db, userId, b.pageId, b.contactId, b.variant);
        return json(200, { ok: true });
      }
      case 'save': {
        const page = await savePage(db, userId, b.pageId, b.patch && typeof b.patch === 'object' ? b.patch : {}, { expectedVersion: typeof b.expectedVersion === 'string' ? b.expectedVersion.slice(0, 64) : '', overwrite: b.overwrite === true });
        return json(200, { ok: true, page, version: pageVersion(page) });
      }
      default: throw new HttpError(400, 'BAD_ACTION', 'Unknown action');
    }
  } catch (e) { return failure(e); }
}

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: { code: 'METHOD', message: 'POST only' } });
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return json(503, { ok: false, error: { code: 'NOT_CONFIGURED', message: 'Page service is not configured' } });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: { code: 'BAD_JSON', message: 'Send JSON' } }); }
  let userId = null;
  if (OWNER_ACTIONS.has(body?.action)) {
    const token = String(event.headers?.authorization || event.headers?.Authorization || '').replace(/^Bearer\s+/i, '');
    const verified = token ? await verifyClerkToken(token) : null;
    userId = verified?.userId || null;
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const addressKey = event.headers?.['x-nf-client-connection-ip'] || String(event.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  return handle(body, { db, userId, addressKey });
};
