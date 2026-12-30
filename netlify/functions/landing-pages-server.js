// netlify/functions/landing-pages-server.js
//
// Server-side video-page behaviours that must not be left to the browser (Video Pages slice 3, ported from OpenHiggsBolt).
// Uses the shared Supabase project through the service role, so every query here is scoped by hand.
//
//   Public (no sign-in; the page id and the opaque ?c= contact id are the only inputs)
//     POST { action: 'contact', pageId, contactId }            -> { ok, tokens, variant }   allow-listed fields only; revoked/unknown -> empty
//     POST { action: 'events',  pageId, session, events, contactId? } -> { ok, accepted, stored }
//     POST { action: 'heat',    pageId, session, events, contactId? }   -> { ok, accepted, stored }  heat samples via the service role (record_page_heat need not be anon-callable)
//   Owner (Authorization: Bearer <Clerk session token>)
//     POST { action: 'revoke' | 'restore', pageId, contactId } -> { ok, revoked }
//     POST { action: 'regenerate', pageId, contactId }       -> { ok, contactId }   new opaque id; the old link then shows the standard page
//     POST { action: 'variant', pageId, contactId, variant }   -> { ok }   (variant null clears it)
//     POST { action: 'save', pageId, patch, expectedVersion?, overwrite? } -> { ok, page, version }  publish quality gate, also on saves to a live page;
//                                                              a stale expectedVersion (title+config changed elsewhere) -> 409 STALE_PAGE unless overwrite:true.
//                                                              A custom link name in config.publish.slug is claimed in the same statement (VP-105): taken -> 409 SLUG_TAKEN;
//                                                              visibility 'private' is refused with 409 PRIVATE_UNAVAILABLE until the database enforces it (VP-111).
//     POST { action: 'capabilities' }                          -> { ok, slugs, private, library }  which optional database updates are applied (the editor hides what is not)
//     POST { action: 'library', op: 'list' }                   -> { ok, sections, templates, kits }  the owner's saved sections / templates / brand kits (VP-031/038/039)
//     POST { action: 'library', op: 'save', kind, item }       -> { ok, item, replaced }
//     POST { action: 'library', op: 'remove', kind, id }       -> { ok }          503 LIBRARY_UNAVAILABLE until the library table exists: the editor keeps this-browser storage
//
// Rate limits (public.rate_limit_check): events 1200/min per page and 120/min per address+page.

import { createClient } from '@supabase/supabase-js';
import { verifyClerkToken } from './_shared/clerkAuth.js';
import { resolvePublicContact, isContactHeld } from '../../src/lib/landingPages/server/contactVariant.js';
import { setContactVariant, clearContactVariant, setLinkRevoked, regenerateContactLink } from '../../src/lib/landingPages/server/contactVariantAdmin.js';
import { recordInteractions, recordHeat, listInteractions } from '../../src/lib/landingPages/server/interactions.js';
import { HttpError } from '../../src/lib/landingPages/server/errors.js';
import { getOwnedPage, prepareOwnerConfig, validPageId } from '../../src/lib/landingPages/server/pages.js';
import { assertPublishable, assertPublishSettings, assertNoNewCritical } from '../../src/lib/landingPages/server/publishGate.js';
import { listLibrary, saveLibraryItem, removeLibraryItem } from '../../src/lib/landingPages/server/library.js';
import {
  assertSlugAllowed, isMissingSlugColumn, isSlugConflict, markSlugColumnMissing, markSlugColumnPresent, slugColumnKnownMissing, slugOfConfig,
  readClaimedSlug, withClaimedSlug, SLUG_TAKEN_MESSAGE,
} from '../../src/lib/landingPages/server/slugs.js';
import { sanitizePublish } from '../../src/lib/landingPages/enhance/publishing.js';
import { safeImageUrl, TEMPLATES } from '../../src/lib/landingPages/templates.js';
import { pageVersion, STALE_PAGE_MESSAGE } from '../../src/lib/landingPages/pageVersion.js';

// A bundle that lacks the one-file page designs makes sanitizeConfig reset every such design to the default on save. Say so in the logs instead of failing silently.
if (!TEMPLATES.some((t) => t.id === 'editable-reach')) console.warn('landing-pages-server: page design registry is empty; saved designs will fall back to the default');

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

// ---- which optional database updates are applied (each read fails soft: a missing function or column simply means "not yet")
const CAP_RECHECK_MS = 60_000;
const capCache = { at: 0, value: null };
export const PRIVATE_UNAVAILABLE_MESSAGE = 'Private pages are not available yet. Choose "Anyone with the link" for now.';

/** True only when the database function that ships with the private-visibility migration answers true (anonymous reads of private pages are then refused by the database). */
export async function privateEnforced(db) {
  try {
    const { data, error } = await db.rpc('landing_page_private_enforced');
    return !error && data === true;
  } catch { return false; }
}

/** { slugs, private, library }: what this database can do right now. Cached for a minute; never throws. */
export async function capabilities(db, now = Date.now()) {
  if (capCache.value && now - capCache.at < CAP_RECHECK_MS) return capCache.value;
  const ok = async (q) => { try { return !(await q).error; } catch { return false; } };
  const slugs = await ok(db.from('landing_pages').select('slug').limit(1));
  const lib = await ok(db.from('landing_page_library_items').select('item_id').limit(1));
  const value = { slugs, private: await privateEnforced(db), library: lib };
  capCache.at = now; capCache.value = value;
  return value;
}
export const resetCapabilityCache = () => { capCache.at = 0; capCache.value = null; };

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
  // Custom link name (VP-105): an invalid / reserved name is a 400 before anything is written; undefined = leave the claimed name alone.
  let claim;
  if ('config' in patch) {
    assertSlugAllowed(patch.config?.publish?.slug);
    claim = slugOfConfig(row.config);
    // /p/<key> tries a page id first, so a name equal to ANY page id could never be reached: refuse it as taken.
    if (claim && !slugColumnKnownMissing()) {
      const { data: same } = await db.from('landing_pages').select('id').ilike('id', claim).neq('id', pageId).limit(1);
      if (same?.length) throw new HttpError(409, 'SLUG_TAKEN', SLUG_TAKEN_MESSAGE);
    }
    // Private page (VP-111): only when the database refuses anonymous reads of it. Otherwise a "private" page would still open for anyone with the link.
    const wantsPrivate = sanitizePublish(row.config?.publish).visibility === 'private';
    const wasPrivate = sanitizePublish(current.config?.publish).visibility === 'private';
    if (wantsPrivate && !wasPrivate && !(await privateEnforced(db))) throw new HttpError(409, 'PRIVATE_UNAVAILABLE', PRIVATE_UNAVAILABLE_MESSAGE);
  }
  if ('config' in patch && live) assertPublishSettings(patch.config?.publish);
  const gatePage = { video_url: current.video_url, title: row.title ?? current.title, poster_url: 'poster_url' in row ? row.poster_url : current.poster_url };
  if (row.published === true) assertPublishable({ config: row.config ?? current.config, page: gatePage });
  // Already live: a save may not add a critical problem the page did not have (an API caller sending only `config` cannot bypass the gate).
  else if (live && current.published && 'config' in patch) assertNoNewCritical({ before: current.config, after: row.config, page: gatePage });
  const save = (r) => db.from('landing_pages').update(r).eq('id', pageId).eq('clerk_user_id', userId)
    .select('id, title, video_url, poster_url, config, published, updated_at').single();
  let res;
  if (claim !== undefined && !slugColumnKnownMissing()) {
    // The claim and the save are ONE statement: a taken name saves nothing, and the unique index decides races.
    res = await save({ ...row, slug: claim || null });
    if (res.error && isMissingSlugColumn(res.error)) { markSlugColumnMissing(); res = await save(row); } // migration not applied yet: the name stays in config only
    else if (res.error && isSlugConflict(res.error)) throw new HttpError(409, 'SLUG_TAKEN', SLUG_TAKEN_MESSAGE);
    else if (!res.error) markSlugColumnPresent();
  } else res = await save(row);
  if (res.error) throw new HttpError(500, 'DB_ERROR', 'Could not save the page');
  return withClaimedSlug(res.data, await readClaimedSlug(db, userId, pageId));
}

const OWNER_ACTIONS = new Set(['revoke', 'restore', 'regenerate', 'variant', 'save', 'interactions', 'library', 'capabilities', 'owner']);
// Public actions that also read a sign-in when one is sent, only to leave the page's own owner out of its numbers (no sign-in is ever required).
const OPTIONAL_AUTH_ACTIONS = new Set(['events', 'contact']);

/** Does the signed-in user own this page? Never throws; a lookup failure answers false (the visit is then counted). */
async function ownsPage(db, userId, pageId) {
  if (!userId || !validPageId(pageId)) return false;
  try { const { data } = await db.from('landing_pages').select('id').eq('id', pageId).eq('clerk_user_id', userId).maybeSingle(); return !!data; } catch { return false; }
}
// These act on the owner's account, not on one page, so they carry no pageId.
const ACCOUNT_ACTIONS = new Set(['library', 'capabilities']);

export async function handle(body, { db, userId = null, addressKey = 'unknown' } = {}) {
  try {
    const b = body && typeof body === 'object' ? body : {};
    if (!ACCOUNT_ACTIONS.has(b.action) && !validPageId(b.pageId)) throw new HttpError(400, 'BAD_PAGE', 'Bad page id');
    if (OWNER_ACTIONS.has(b.action) && !userId) throw new HttpError(401, 'UNAUTHORIZED', 'Sign in to manage your pages');
    switch (b.action) {
      case 'capabilities': return json(200, { ok: true, ...(await capabilities(db)) });
      case 'library': {
        if (b.op === 'list') return json(200, { ok: true, ...(await listLibrary(db, userId)) });
        if (b.op === 'save') return json(200, { ok: true, ...(await saveLibraryItem(db, userId, b.kind, b.item)) });
        if (b.op === 'remove') return json(200, { ok: true, ...(await removeLibraryItem(db, userId, b.kind, b.id)) });
        throw new HttpError(400, 'BAD_ACTION', 'Unknown library operation');
      }
      case 'contact': {
        // `preview: true` from the page's own VERIFIED owner (a Clerk session verified in the handler, then owns-this-page checked here) also reads a turned-off link, so the
        // owner can see what they are about to approve. Anyone else, with or without a token, gets exactly the public answer.
        const ownerPreview = b.preview === true && !!userId && (await ownsPage(db, userId, b.pageId));
        const { tokens, variant } = await resolvePublicContact(db, b.pageId, b.contactId, { ownerPreview });
        const held = !ownerPreview && !variant && !Object.keys(tokens).length && (await isContactHeld(db, b.pageId, b.contactId));
        return json(200, { ok: true, tokens, variant, ...(held ? { held: true } : {}) });
      }
      case 'owner': return json(200, { ok: true, owner: await ownsPage(db, userId, b.pageId) });
      case 'events': {
        // The page's own signed-in owner looking at the live page is not a visitor.
        if (userId && (await ownsPage(db, userId, b.pageId))) return json(200, { ok: true, accepted: 0, stored: false, ignored: 'owner' });
        if (!(await underEventLimits(db, b.pageId, addressKey))) return json(429, { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many events' } });
        const r = await recordInteractions(db, b.pageId, b, b.contactId ?? null);
        return json(200, { ok: true, ...r });
      }
      case 'heat': {
        if (!(await underEventLimits(db, b.pageId, addressKey))) return json(429, { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many events' } });
        return json(200, { ok: true, ...(await recordHeat(db, b.pageId, b, b.contactId ?? null)) });
      }
      case 'interactions': return json(200, { ok: true, ...(await listInteractions(db, userId, b.pageId, { since: b.since, limit: b.limit })) });
      case 'revoke':
      case 'restore': {
        await setLinkRevoked(db, userId, b.pageId, b.contactId, b.action === 'revoke');
        return json(200, { ok: true, revoked: b.action === 'revoke' });
      }
      case 'regenerate': {
        const c = await regenerateContactLink(db, userId, b.pageId, b.contactId);
        return json(200, { ok: true, contactId: c.id });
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
  if (OWNER_ACTIONS.has(body?.action) || OPTIONAL_AUTH_ACTIONS.has(body?.action)) {
    const token = String(event.headers?.authorization || event.headers?.Authorization || '').replace(/^Bearer\s+/i, '');
    const verified = token ? await verifyClerkToken(token) : null;
    userId = verified?.userId || null;
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const addressKey = event.headers?.['x-nf-client-connection-ip'] || String(event.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  return handle(body, { db, userId, addressKey });
};
