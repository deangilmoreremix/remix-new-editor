/**
 * Landing pages data layer (public.landing_pages and friends,
 * supabase/migrations/20261113120000_create_landing_pages.sql).
 *
 * Owner calls take a signed-in supabase-js client (RLS on the Clerk `sub`).
 * Viewer calls use the REST API with the anon key and no SDK, like
 * src/lib/editor/publish/publishClient.js, so the public page stays light.
 */
import { sanitizeFormSettings } from './formSettings.js';
import { safeLeadKind } from './leadPipeline.js';
import { makeSlug } from '../editor/publish/publishClient.js';
import { mirrorPublished, refreshPageVideo } from './retargetLink.js';
import { sanitizeConfig, safeImageUrl } from './templates.js';
import { isHttpsUrl, validateWindow, MAX_EXPIRED_MESSAGE } from './availability.js';
import { notify } from '../notifications/index.js';
import { callPagesServer, clerkToken, serverError } from './serverClient.js';
import { publicPath, validateSlug } from './enhance/publishing.js';
import { pageVersion, STALE_PAGE_MESSAGE } from './pageVersion.js';

export const PAGE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
export const CONTACT_ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
export const PAGE_EVENT_KINDS = Object.freeze(['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'like', 'form_start', 'form_submit', 'ab_view_a', 'ab_view_b', 'ab_cta_a', 'ab_cta_b']);

export const pageUrl = (id, origin = globalThis.location?.origin || '') => `${origin}/p/${encodeURIComponent(id)}`;
/** The link to share for a page: its claimed custom name (page.slug, VP-105) when the server returned one, otherwise the page id (always works). */
export const pageShareUrl = (page, origin = globalThis.location?.origin || '') => `${origin}${publicPath(page)}`;
export const personalUrl = (id, contactId, origin) => `${pageUrl(id, origin)}?c=${encodeURIComponent(contactId)}`;

export function embedCode(id, origin) {
  const src = `${pageUrl(id, origin)}?embed=1`;
  return `<iframe src="${src}" width="960" height="540" style="border:0;max-width:100%;aspect-ratio:16/9;height:auto" allow="autoplay; fullscreen" allowfullscreen title="Video"></iframe>`;
}

const fail = (error, fallback) => {
  if (!error) return;
  const msg = /JWT|permission|row-level|401|403/i.test(error.message || '') ? 'Sign in to manage landing pages' : (error.message || fallback);
  throw new Error(msg);
};

const PAGE_COLUMNS_BASE = 'id, title, video_url, poster_url, duration, source, config, published, view_count, created_at, updated_at, go_live_at, expires_at, expired_message, expired_redirect_url';
// ---------------------------------------------------------------- optional database updates (custom link names, private pages, account library)
// The owner's reads include the `slug` column only once the server confirmed it exists (migration 20261227000000_landing_page_slugs.sql);
// selecting a column that is missing would fail the whole query, so before that the column is simply not asked for.
let slugColumnReady = false;
let capabilitiesState = { slugs: false, private: false, library: false, known: false };
const pageColumns = () => (slugColumnReady ? `${PAGE_COLUMNS_BASE}, slug` : PAGE_COLUMNS_BASE);

/** What the database can do right now: { slugs, private, library, known }. Never throws; { known: false } means the server could not tell (older behaviour). */
export async function loadCapabilities(opts = {}) {
  try {
    const token = await (opts.getToken || clerkToken)();
    if (!token) return capabilitiesState;
    const r = await callPagesServer({ action: 'capabilities' }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
    if (!r.reachable || !r.ok) return capabilitiesState;
    capabilitiesState = { slugs: r.body.slugs === true, private: r.body.private === true, library: r.body.library === true, known: true };
    slugColumnReady = capabilitiesState.slugs;
  } catch { /* keep the previous answer */ }
  return capabilitiesState;
}
export const getCapabilities = () => capabilitiesState;
/** For tests. */
export function resetCapabilities() { slugColumnReady = false; capabilitiesState = { slugs: false, private: false, library: false, known: false }; }


// ---------------------------------------------------------------- private page data
// supabase/migrations/20261223110000_landing_pages_private_profile.sql moves config.businessProfile and config.imports out of the
// public page row into landing_page_private (owner-only). The owner's own reads put them back so the editor sees one config.
// Without that migration the keys are still in config and a failed read of the table changes nothing.
const PRIVATE_KEYS = ['businessProfile', 'imports'];

/** Owner reads: merge each page's private keys back into its config. Rows pass through unchanged when none are stored. */
export async function withPrivateData(client, rows) {
  const list = Array.isArray(rows) ? rows : (rows ? [rows] : []);
  const ids = list.map((r) => r?.id).filter(Boolean);
  if (!ids.length) return rows;
  let data;
  try {
    const res = await client.from('landing_page_private').select('page_id, data').in('page_id', ids);
    if (res?.error) return rows; // table absent (migration not applied): nothing was moved, the keys are still in config
    data = res?.data;
  } catch (e) {
    // The page itself was already saved or read; failing to read the private copy back must not turn that into an error.
    console.warn('[landingPages] could not read the private page data:', e?.message || e);
    return rows;
  }
  if (!Array.isArray(data) || !data.length) return rows;
  const byId = new Map(data.map((d) => [d.page_id, d.data || {}]));
  const merge = (r) => {
    const priv = byId.get(r?.id);
    if (!priv) return r;
    const add = Object.fromEntries(PRIVATE_KEYS.filter((k) => priv[k] !== undefined).map((k) => [k, priv[k]]));
    return { ...r, config: { ...(r.config || {}), ...add } };
  };
  return Array.isArray(rows) ? rows.map(merge) : merge(rows);
}

// ------------------------------------------------------------------ owner API

export async function createPage(client, { title, videoUrl, posterUrl = null, duration = null, source = {}, config }, { linkVideo = true } = {}) {
  if (!/^https:\/\//i.test(String(videoUrl || ''))) throw new Error('The video needs a permanent https link before it can be published');
  // Give the page's video analytics and Retarget (best effort; the page is created either way).
  const videoId = linkVideo ? await (await import('./retargetLink.js')).publishPageVideo(client, { videoUrl, title, duration }) : null;
  const row = {
    id: makeSlug(10),
    title: String(title || 'Untitled page').slice(0, 200),
    video_url: videoUrl,
    poster_url: safeImageUrl(posterUrl) || null,
    duration: Number.isFinite(Number(duration)) ? Number(duration) : null,
    source: { ...(source && typeof source === 'object' ? source : {}), ...(videoId ? { videoId } : {}) },
    config: sanitizeConfig(config),
    published: false,
  };
  const { data, error } = await client.from('landing_pages').insert(row).select(pageColumns()).single();
  fail(error, 'Could not create the page');
  return withPrivateData(client, data);
}

// What the server function's 'save' action takes (and gates). Everything else a patch can carry is written directly, after the gate said yes.
const GATED_PATCH_KEYS = ['title', 'config', 'posterUrl', 'published'];

/**
 * Save through the server function when the owner is signed in: it runs the publish quality gate (also on saves to a live page) and
 * keeps the saved business profile. Resolves the saved row, or null when the function could not be reached / could not tell who the
 * caller is (the caller then writes directly, as before). A rejection from the function THROWS: it is never worked around.
 */
async function saveViaServer(id, patch, opts) {
  if (!GATED_PATCH_KEYS.some((k) => k in patch)) return null;
  const token = await (opts.getToken || clerkToken)();
  if (!token) return null;
  const sent = Object.fromEntries(GATED_PATCH_KEYS.filter((k) => k in patch).map((k) => [k, patch[k]]));
  const r = await callPagesServer({ action: 'save', pageId: id, patch: sent, ...(opts.expectedVersion ? { expectedVersion: opts.expectedVersion } : {}), ...(opts.overwrite ? { overwrite: true } : {}) }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) return null;
  if (r.status === 401) return null; // the function could not identify the caller (guest or expired token): row security still decides, below
  if (!r.ok) throw serverError(r, 'Could not save the page');
  return r.body.page || {};
}

/** The older (direct) save path: read the stored title and config and refuse when they are no longer the version the caller opened. */
async function assertNotStale(client, id, expectedVersion) {
  const res = await client.from('landing_pages').select('title, config').eq('id', id).single();
  if (res.error || !res.data) return; // cannot tell: never block a save on the check itself
  const now = pageVersion(res.data);
  if (now !== expectedVersion) { const e = new Error(STALE_PAGE_MESSAGE); e.code = 'STALE_PAGE'; e.status = 409; e.version = now; throw e; }
}

/**
 * Save changes to one page. `opts.expectedVersion` (the pageVersion of the title and config the caller opened or last saved) turns on conflict
 * detection: a page changed elsewhere in between refuses the save with an error whose `code` is 'STALE_PAGE' (and `version` the stored one);
 * `opts.overwrite` skips the check after the owner chose to replace the newer version.
 */
export async function updatePage(client, id, patch = {}, opts = {}) {
  const row = {};
  if ('title' in patch) row.title = String(patch.title || 'Untitled page').slice(0, 200);
  if ('config' in patch) row.config = sanitizeConfig(patch.config);
  // The page's video (or, for a picture-only page, its picture): https only, like the table's own check.
  if ('videoUrl' in patch) {
    const u = String(patch.videoUrl || '').trim();
    if (/^https:\/\/[^\s"'<>()\\]+$/i.test(u) && u.length <= 2048) row.video_url = u;
  }
  if ('posterUrl' in patch) row.poster_url = safeImageUrl(patch.posterUrl) || null;
  if ('published' in patch) row.published = !!patch.published;
  // Schedule: ISO strings or null (null = no limit). The database enforces the window; this only validates early.
  if ('goLiveAt' in patch) row.go_live_at = patch.goLiveAt || null;
  if ('expiresAt' in patch) row.expires_at = patch.expiresAt || null;
  if ('expiredMessage' in patch) row.expired_message = String(patch.expiredMessage || '').trim().slice(0, MAX_EXPIRED_MESSAGE) || null;
  if ('expiredRedirectUrl' in patch) row.expired_redirect_url = isHttpsUrl(patch.expiredRedirectUrl) ? String(patch.expiredRedirectUrl).trim() : null;
  if ('goLiveAt' in patch || 'expiresAt' in patch) {
    const bad = validateWindow({ goLiveAt: row.go_live_at, expiresAt: row.expires_at });
    if (bad) throw new Error(bad);
  }
  let saved;
  const viaServer = await saveViaServer(id, patch, opts);
  if (!viaServer && opts.expectedVersion && !opts.overwrite && ('config' in patch || 'title' in patch)) await assertNotStale(client, id, opts.expectedVersion);
  if (viaServer) {
    // The gated part is saved. The rest (video, schedule) is written directly; the full row is then read back in the usual shape.
    const rest = Object.fromEntries(Object.entries(row).filter(([k]) => !['title', 'config', 'poster_url', 'published'].includes(k)));
    const q = Object.keys(rest).length ? client.from('landing_pages').update(rest) : client.from('landing_pages').select(pageColumns());
    const res = await (Object.keys(rest).length ? q.eq('id', id).select(pageColumns()).single() : q.eq('id', id).single());
    fail(res.error, 'Could not save the page');
    saved = res.data;
  } else {
    const res = await client.from('landing_pages').update(row).eq('id', id).select(pageColumns()).single();
    fail(res.error, 'Could not save the page');
    saved = res.data;
  }
  const data = await withPrivateData(client, saved);
  // The page's video record follows the page: published and hidden with it, and refreshed when the page's video is replaced.
  // Done here, not in the callers, so the editor's own Save / Publish buttons are covered too.
  if ('published' in patch) await mirrorPublished(client, data, data.published);
  if (row.video_url) await refreshPageVideo(client, data);
  // Going live is a result the person wants confirmed (and may have started from a button that shows nothing): record it. Only a
  // publish counts, never a save or an unpublish. The key includes the save time, so publishing again later is a new record.
  if (patch.published === true && data?.published === true) {
    try {
      notify({ type: 'landing.published', category: 'personalization', title: 'Page published', message: 'Your page is live.', awayOnly: true, // the editor (a modal, no route of its own) already shows it
          // not the page title: it is usually a business name, and push text can appear on a lock screen
         url: pageUrl(data.id, ''), resourceType: 'landing_page', resourceId: String(data.id), dedupe: `landing.published:${data.id}:${Date.parse(data.updated_at || '') || Date.now()}` });
    } catch { /* a notification problem never fails a publish */ }
  }
  return data;
}

export const setPagePublished = (client, id, published, opts) => updatePage(client, id, { published }, opts);

/**
 * The signed-in owner's pages. Filtered by owner, not left to row security alone: anyone may read a published page
 * (that is what makes its public link work), so an unfiltered list would show everyone's published pages as "My pages".
 */
export async function listPages(client, ownerId) {
  if (!ownerId) return [];
  const { data, error } = await client.from('landing_pages').select(pageColumns()).eq('clerk_user_id', ownerId)
    .order('updated_at', { ascending: false });
  fail(error, 'Could not load your pages');
  return Array.isArray(data) ? withPrivateData(client, data) : [];
}

export async function deletePage(client, id) {
  const { error } = await client.from('landing_pages').delete().eq('id', id);
  fail(error, 'Could not delete the page');
}

const num = (v) => Number(v) || 0;

export async function fetchPageStats(client, id) {
  const { data, error } = await client.rpc('page_stats', { page_id: id });
  if (error) throw error;
  const r = (Array.isArray(data) ? data[0] : data) || {};
  return {
    views: num(r.views), plays: num(r.plays), completes: num(r.completes),
    ctaClicks: num(r.cta_clicks), leads: num(r.leads), likes: num(r.likes), uniqueContacts: num(r.unique_contacts),
  };
}

/** Form-funnel and A/B counters (page_funnel_stats). Throws if the database update that adds it has not been applied. */
export async function fetchFunnelStats(client, id) {
  const { data, error } = await client.rpc('page_funnel_stats', { page_id: id });
  if (error) throw error;
  const r = (Array.isArray(data) ? data[0] : data) || {};
  return { formStarts: num(r.form_starts), formSubmits: num(r.form_submits), views_a: num(r.views_a), views_b: num(r.views_b), cta_a: num(r.cta_a), cta_b: num(r.cta_b) };
}

export async function fetchContactStats(client, id) {
  const { data, error } = await client.rpc('page_events_by_contact', { page_id: id });
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map((r) => ({
    contactId: r.contact_id,
    views: num(r.views), plays: num(r.plays), maxProgress: num(r.max_progress),
    completes: num(r.completes), ctaClicks: num(r.cta_clicks), leads: num(r.leads),
    lastSeen: r.last_seen || null,
  }));
}

// -------------------------------------------------------------------- contacts

export const makeContactId = () => makeSlug(12);

/**
 * Insert contacts (already parsed/deduped, see csv.js) in chunks.
 * @returns {Promise<Array>} stored rows `{id, fields}`
 */
export async function addContacts(client, pageId, contacts, { chunk = 200 } = {}) {
  const rows = contacts.map((c) => ({ id: makeContactId(), page_id: pageId, fields: c.fields || {} }));
  const stored = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const { data, error } = await client.from('landing_page_contacts').insert(rows.slice(i, i + chunk)).select('id, fields, external, created_at');
    fail(error, 'Could not save contacts');
    stored.push(...(data || []));
  }
  return stored;
}

/**
 * Give each contact's personal link its own cover picture. A contact row's `image` is what the page's player shows as its
 * poster for that link (?c=<id>); the address bar can never supply it. Rows are keyed by the contact's own id, so saving
 * again replaces the picture. Only the picture is stored (no name, no email), and only for the owner's own page.
 * A row that cannot be saved is skipped and counted, never fatal. An id that already belongs to a DIFFERENT page is never
 * written (it is skipped), and a row already on this page keeps its other fields; only its image changes.
 * @param {Array<{id:string, image:string}>} rows
 * @returns {Promise<{saved:number, skipped:number}>}
 */
export async function setContactPosters(client, pageId, rows, { chunk = 100 } = {}) {
  const clean = [];
  let skipped = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const image = safeImageUrl(r?.image);
    if (!CONTACT_ID_RE.test(String(r?.id || '')) || !image || !/^https:\/\//i.test(image)) { skipped += 1; continue; }
    const fields = { image };
    clean.push({ id: r.id, page_id: pageId, fields });
  }
  let saved = 0;
  const T = 'landing_page_contacts';
  // Inserts that do nothing when the id already exists, and say which rows really went in.
  const insertNew = async (rows) => {
    const r = await client.from(T).upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id');
    return r.error ? null : (Array.isArray(r.data) ? r.data.length : rows.length);
  };
  for (let i = 0; i < clean.length; i += chunk) {
    // An id is unique across ALL pages. Look the ids up first: a row on another page is skipped, and a row already on
    // this page keeps its other fields. The writes below cannot overwrite a row that appears after the lookup: new rows
    // are inserted with "do nothing on conflict", and existing rows are updated only where they still belong to this page.
    const wanted = clean.slice(i, i + chunk);
    const found = await client.from(T).select('id, page_id, fields').in('id', wanted.map((r) => r.id));
    if (found.error) { skipped += wanted.length; continue; } // cannot tell whose they are, so write nothing
    const have = new Map((found.data || []).map((r) => [r.id, r]));
    const fresh = [];
    const mine = [];
    for (const row of wanted) {
      const old = have.get(row.id);
      if (!old) fresh.push(row);
      else if (old.page_id === pageId) mine.push({ ...row, fields: { ...(old.fields && typeof old.fields === 'object' ? old.fields : {}), ...row.fields } });
      else skipped += 1;
    }
    if (fresh.length) {
      const n = await insertNew(fresh);
      if (n !== null) { saved += n; skipped += fresh.length - n; }
      else {
        for (const row of fresh) {
          const one = await insertNew([row]);
          if (one) saved += 1; else skipped += 1;
        }
      }
    }
    for (const row of mine) {
      const u = await client.from(T).update({ fields: row.fields }).eq('id', row.id).eq('page_id', pageId).select('id');
      if (!u.error && Array.isArray(u.data) && u.data.length) saved += 1; else skipped += 1;
    }
  }
  return { saved, skipped };
}

/**
 * Make sure ONE contact row exists on THIS page under this id (the link a campaign already sends is `?c=<id>`), so an approved variant can be stored for it. A row already on this
 * page is kept as it is (its other fields untouched; only the public name tokens it lacks are added); a row that belongs to a DIFFERENT page is never touched and THROWS, so a
 * variant can never end up on, or be read from, another page. Only the owner's own client can do this (the table's own row rules). Public name tokens only: never an email or notes.
 * @returns {Promise<boolean>} true when the row was created, false when it was already there
 */
export async function ensureContactRow(client, pageId, contactId, tokens = {}) {
  if (!PAGE_ID_RE.test(String(pageId || '')) || !CONTACT_ID_RE.test(String(contactId || ''))) throw new Error('That personal link cannot be used.');
  const fields = {};
  for (const k of ['firstname', 'lastname', 'company', 'role']) { const v = typeof tokens?.[k] === 'string' ? tokens[k].replace(/\s+/g, ' ').trim().slice(0, 80) : ''; if (v) fields[k] = v; }
  const T = 'landing_page_contacts';
  const found = await client.from(T).select('id, page_id, fields').eq('id', contactId).maybeSingle();
  fail(found.error, 'Could not read the personal link');
  if (found.data) {
    if (found.data.page_id !== pageId) throw new Error('That personal link belongs to another page, so nothing was changed.');
    const have = found.data.fields && typeof found.data.fields === 'object' ? found.data.fields : {};
    const missing = Object.fromEntries(Object.entries(fields).filter(([k]) => !have[k]));
    if (Object.keys(missing).length) {
      const up = await client.from(T).update({ fields: { ...have, ...missing } }).eq('id', contactId).eq('page_id', pageId).select('id');
      fail(up.error, 'Could not save the personal link');
    }
    return false;
  }
  const ins = await client.from(T).insert({ id: contactId, page_id: pageId, fields }).select('id');
  fail(ins.error, 'Could not save the personal link');
  return true;
}

export async function listContacts(client, pageId) {
  const { data, error } = await client.from('landing_page_contacts')
    .select('id, fields, external, created_at').eq('page_id', pageId).order('created_at', { ascending: true });
  fail(error, 'Could not load contacts');
  return Array.isArray(data) ? data : [];
}

export async function removeContact(client, id) {
  const { error } = await client.from('landing_page_contacts').delete().eq('id', id);
  fail(error, 'Could not remove the contact');
}

/**
 * Owner: turn one contact's personal link off (revoked = true: it shows the generic page) or back on. Only the server function can do
 * this, so when it cannot be reached or refuses, this THROWS and nothing has changed: the link is never reported as off when it is not.
 * @returns {Promise<boolean>} the link's new state: true when it is off
 */
export async function setContactLinkOff(pageId, contactId, revoked, opts = {}) {
  const token = await (opts.getToken || clerkToken)();
  if (!token) throw new Error('Sign in to turn a personal link off or on.');
  const r = await callPagesServer({ action: revoked ? 'revoke' : 'restore', pageId, contactId }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) throw new Error('Could not reach the server, so the link was not changed. Try again in a moment.');
  if (!r.ok) throw serverError(r, 'Could not change the link');
  return !!r.body.revoked;
}

/**
 * Owner: replace one contact's personal link with a NEW one (new opaque id; the old link then shows the standard page).
 * THROWS when it did not happen (the old link keeps working). @returns {Promise<string>} the new contact id
 */
export async function regenerateContactLink(pageId, contactId, opts = {}) {
  const token = await (opts.getToken || clerkToken)();
  if (!token) throw new Error('Sign in to make a new link.');
  const r = await callPagesServer({ action: 'regenerate', pageId, contactId }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) throw new Error('Could not reach the server, so the link was not changed. Try again in a moment.');
  if (!r.ok) throw serverError(r, 'Could not make a new link');
  return String(r.body.contactId || '');
}

/**
 * Owner: save one contact's approved personal page (the variant). Only the server function can do this: it re-checks and sanitizes the
 * variant, so a browser can never store anything outside the allow-list. THROWS when it cannot be reached or refuses (nothing is stored then).
 */
export async function setContactVariant(pageId, contactId, variant, opts = {}) {
  const token = await (opts.getToken || clerkToken)();
  if (!token) throw new Error('Sign in to save a personal page.');
  const r = await callPagesServer({ action: 'variant', pageId, contactId, variant }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) throw new Error('Could not reach the server, so the personal page was not saved. Try again in a moment.');
  if (!r.ok) throw serverError(r, 'Could not save the personal page');
}

/** Owner: remove one contact's personal page; that link shows the standard page again. THROWS when it did not happen. */
export async function clearContactVariant(pageId, contactId, opts = {}) {
  const token = await (opts.getToken || clerkToken)();
  if (!token) throw new Error('Sign in to remove a personal page.');
  const r = await callPagesServer({ action: 'variant', pageId, contactId, variant: null }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) throw new Error('Could not reach the server, so nothing was removed. Try again in a moment.');
  if (!r.ok) throw serverError(r, 'Could not remove the personal page');
}

// ------------------------------------------------------- public API (viewers)

function env() {
  const e = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  return { url: String(e.VITE_SUPABASE_URL || '').replace(/\/$/, ''), key: e.VITE_SUPABASE_ANON_KEY || '' };
}

const anonHeaders = (key, extra = {}) => ({ apikey: key, Authorization: `Bearer ${key}`, ...extra });

/**
 * Load a published page for a viewer by its id OR its custom link name (VP-105: /p/<name>). A page id always wins; a name is looked up
 * case-insensitively on the `slug` column. Null when missing, unpublished, private or scheduled/ended (the database withholds those rows).
 * Before the slug migration is applied the column does not exist: that lookup then fails soft (null) and pages keep opening by id.
 */
export async function fetchPublicPage(key, { url, key: anon, fetchImpl = fetch } = env()) {
  const k = String(key || '');
  const asId = PAGE_ID_RE.test(k);
  const asSlug = validateSlug(k);
  if (!asId && !asSlug.ok) return null;
  if (!url || !anon) throw new Error('Page service is not configured');
  const base = 'select=id,title,video_url,poster_url,duration,source,config,updated_at';
  const get = async (filter, select) => {
    const res = await fetchImpl(`${url}/rest/v1/landing_pages?${filter}&published=eq.true&${select}`, { headers: anonHeaders(anon, { Accept: 'application/json' }) });
    return res;
  };
  if (asId) {
    // ask for the claimed name too (for the address-bar redirect); retry without it when the column is not there yet
    let res = await get(`id=eq.${encodeURIComponent(k)}`, `${base},slug`);
    if (!res.ok && res.status === 400) res = await get(`id=eq.${encodeURIComponent(k)}`, base);
    if (!res.ok) throw new Error(`Could not load the page (HTTP ${res.status})`);
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0]) return rows[0];
  }
  if (asSlug.ok) {
    const res = await get(`slug=eq.${encodeURIComponent(asSlug.slug)}`, `${base},slug`);
    if (!res.ok) { if (res.status === 400) return null; throw new Error(`Could not load the page (HTTP ${res.status})`); }
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0]) return rows[0];
  }
  return null;
}

/**
 * Why a page did not load: the database tells a visitor only the status and, once expired, the owner's own
 * fallback message / https redirect. Never content. Returns { status: 'scheduled'|'expired'|'live'|'missing', message, redirectUrl }.
 */
export async function fetchPageAvailability(id, { url, key, fetchImpl = fetch } = env()) {
  const none = { status: 'missing', message: '', redirectUrl: '' };
  if (!PAGE_ID_RE.test(String(id || '')) || !url || !key) return none;
  try {
    const res = await fetchImpl(`${url}/rest/v1/rpc/landing_page_availability`, {
      method: 'POST',
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_page_id: id }),
    });
    if (!res.ok) return none;
    const rows = await res.json();
    const r = Array.isArray(rows) ? rows[0] : rows;
    if (!r || !['scheduled', 'expired', 'live'].includes(r.status)) return none;
    return { status: r.status, message: String(r.message || '').slice(0, MAX_EXPIRED_MESSAGE), redirectUrl: isHttpsUrl(r.redirect_url) ? String(r.redirect_url) : '' };
  } catch {
    return none;
  }
}

/** Display tokens for one contact (?c=<contactId>); never includes email. */
export async function fetchContactTokens(pageId, contactId, opts) {
  return (await fetchContactPage(pageId, contactId, opts)).tokens;
}

/** The contact's public tokens AND the approved page variant (the server `contact` action only; the RPC fallback has no variant). Never throws. */
export async function fetchContactPage(pageId, contactId, opts = {}) {
  const { url, key, fetchImpl = fetch, serverUrl } = { ...env(), ...opts };
  const { preview = false, getToken } = opts;
  const empty = { tokens: {}, variant: null };
  if (!CONTACT_ID_RE.test(String(contactId || ''))) return empty;
  const plain = (t) => (t && typeof t === 'object' && !Array.isArray(t) ? t : {});
  // The server function first: it returns only the public fields, drops unapproved assets and answers a turned-off link with nothing.
  // Any answer from it is final (an empty one included); the direct RPC below is only for when it cannot be reached.
  // An owner preview (`preview: true`, only after the page server confirmed the viewer owns the page) carries the owner's sign-in so the server may also answer for a turned-off link.
  // Without a token the server answers as it does for any visitor.
  const token = preview ? await Promise.resolve((getToken || clerkToken)()).catch(() => null) : null;
  const viaServer = await callPagesServer({ action: 'contact', pageId, contactId, ...(token ? { preview: true } : {}) }, { fetchImpl, serverUrl, ...(token ? { token } : {}) });
  if (viaServer.reachable) {
    if (!viaServer.ok) return empty;
    const v = viaServer.body.variant;
    return { tokens: plain(viaServer.body.tokens), variant: v && typeof v === 'object' && !Array.isArray(v) ? v : null, ...(viaServer.body.held === true ? { held: true } : {}) };
  }
  if (!url || !key) return empty;
  try {
    const res = await fetchImpl(`${url}/rest/v1/rpc/landing_page_contact_tokens`, {
      method: 'POST',
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ page_id: pageId, contact_id: contactId }),
    });
    if (!res.ok) return empty;
    return { tokens: plain(await res.json()), variant: null };
  } catch {
    return empty;
  }
}

/** Best-effort viewer analytics; personal links attribute events to the contact. */
export async function recordPageEvent(pageId, { kind, contactId = null } = {}, { url, key, fetchImpl = fetch } = env()) {
  if (!url || !key || !PAGE_EVENT_KINDS.includes(kind)) return;
  try {
    await fetchImpl(`${url}/rest/v1/rpc/record_page_event`, {
      method: 'POST',
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        page_id: pageId,
        kind,
        contact_id: contactId && /^[A-Za-z0-9_-]{1,80}$/.test(String(contactId)) ? String(contactId) : null,
      }),
    });
  } catch { /* analytics is best-effort */ }
}

// One id per press of Send, kept for 10 minutes: a retry of the SAME answers (after a timeout, a double tap) carries the same id, so the server stores it once.
const SUBMISSION_IDS = new Map();
export function submissionIdFor(pageId, kind, data, now = Date.now()) {
  const key = `${pageId}|${kind}|${JSON.stringify(Object.entries(data || {}).sort(([a], [b]) => (a < b ? -1 : 1)))}`;
  for (const [k, v] of SUBMISSION_IDS) if (now - v.at > 600_000) SUBMISSION_IDS.delete(k);
  const hit = SUBMISSION_IDS.get(key);
  if (hit) return hit.id;
  const bytes = new Uint8Array(12);
  (globalThis.crypto || { getRandomValues: (a) => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(bytes);
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  SUBMISSION_IDS.set(key, { id, at: now });
  return id;
}
/** The hidden field no person sees (a script fills it): sent next to the answers so the server drops script submissions. */
const honeypotValue = () => { try { return String(globalThis.document?.querySelector?.('[data-pk-hp]')?.value || '').slice(0, 200); } catch { return ''; } };

/** Send a lead-form submission to the page owner (lead-capture edge function). */
export async function submitPageLead({ pageId, contactId = null, session, data, kind = 'lead-form', consent, hp }, { url, key, fetchImpl = fetch } = env()) {
  if (!url || !key) return { stored: false, error: 'Lead service is not configured' };
  try {
    const res = await fetchImpl(`${url}/functions/v1/lead-capture`, {
      method: 'POST',
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        pageId, contactId, kind: safeLeadKind(kind), data,
        ...(typeof session === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(session) ? { session } : {}),
        ...(typeof consent === 'boolean' ? { consent } : {}),
        signals: { hp: typeof hp === 'string' ? hp.slice(0, 200) : honeypotValue() },
        source: { page: globalThis.location?.href || null, userAgent: globalThis.navigator?.userAgent || null, submissionId: submissionIdFor(pageId, safeLeadKind(kind), data) },
      }),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok && body.ok ? { stored: !!body.stored, error: null } : { stored: false, error: body.error || `HTTP ${res.status}`, status: res.status, ...(typeof body.code === 'string' ? { code: body.code.slice(0, 40) } : {}) };
  } catch (err) {
    return { stored: false, error: err?.message || String(err), code: 'NETWORK' };
  }
}

// -------------------------------------------------------------------- form delivery settings (owner only)

export async function loadFormSettings(client, pageId) {
  const { data, error } = await client.from('landing_page_form_settings').select('settings').eq('page_id', pageId).maybeSingle();
  if (error) throw error;
  return sanitizeFormSettings(data?.settings);
}

export async function saveFormSettings(client, pageId, settings) {
  const clean = sanitizeFormSettings(settings);
  const { error } = await client.from('landing_page_form_settings')
    .upsert({ page_id: pageId, settings: clean, updated_at: new Date().toISOString() }, { onConflict: 'page_id' });
  if (error) throw error;
  return clean;
}

/**
 * Owner: the stored visit events of one page (views, plays, milestones, clicks, ...), from the server function. Only the page's owner gets
 * rows (the function answers 404 for anyone else). Resolves { available:false } when there is no sign-in, the function cannot be reached or
 * the table is not set up, so the dashboard shows dashes instead of invented numbers.
 * @returns {Promise<{ available: boolean, rows: object[], reason?: string }>}
 */
export async function fetchPageInteractions(pageId, opts = {}) {
  const token = await (opts.getToken || clerkToken)();
  if (!token) return { available: false, rows: [], reason: 'signed-out' };
  const r = await callPagesServer({ action: 'interactions', pageId, ...(opts.since ? { since: opts.since } : {}), ...(opts.limit ? { limit: opts.limit } : {}) }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
  if (!r.reachable) return { available: false, rows: [], reason: 'unreachable' };
  if (!r.ok) throw serverError(r, 'Could not load the visit events');
  return { available: r.body.available !== false, rows: Array.isArray(r.body.rows) ? [...r.body.rows].sort((a, b) => (a.ts || 0) - (b.ts || 0)) : [] };
}

// -------------------------------------------------------------------- heat maps

/** Best-effort heat samples from the public page (record_page_heat); a failed send is dropped. */
export async function recordPageHeat(pageId, { session, events, contactId = null } = {}, { url, key, fetchImpl = fetch, serverUrl } = env()) {
  if (!url || !key || !Array.isArray(events) || !events.length || !/^[A-Za-z0-9_-]{8,40}$/.test(String(session || ''))) return;
  // Through the server function first (live-page check, limits). Only an unreachable function falls back to the database call.
  const viaServer = await callPagesServer({ action: 'heat', pageId, session: String(session), events: events.slice(0, 40), contactId }, { fetchImpl, serverUrl, keepalive: true });
  if (viaServer.reachable) return;
  try {
    await fetchImpl(`${url}/rest/v1/rpc/record_page_heat`, {
      method: 'POST',
      keepalive: true,
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        p_page_id: pageId, p_session: String(session), p_events: events.slice(0, 40),
        p_contact_id: contactId && /^[A-Za-z0-9_-]{1,80}$/.test(String(contactId)) ? String(contactId) : null,
      }),
    });
  } catch { /* analytics is best-effort */ }
}

/**
 * Is the signed-in viewer the owner of this page? Visitors with no sign-in never make a request (false). Used so the owner opening their own
 * live page is not counted as a visitor. Any failure answers false (the visit is counted).
 */
export async function isPageOwner(pageId, opts = {}) {
  try {
    const token = await (opts.getToken || clerkToken)();
    if (!token) return false;
    const r = await callPagesServer({ action: 'owner', pageId }, { fetchImpl: opts.fetchImpl, serverUrl: opts.serverUrl, token });
    return !!(r.reachable && r.ok && r.body.owner === true);
  } catch { return false; }
}

/** Best-effort viewer interaction events (record_page_interaction): cue shown / clicked, seeks, form steps. A failed send is dropped. */
export async function recordPageInteraction(pageId, { session, events, contactId = null } = {}, { url, key, fetchImpl = fetch, serverUrl } = env()) {
  if (!url || !key || !Array.isArray(events) || !events.length || !/^[A-Za-z0-9_-]{6,40}$/.test(String(session || ''))) return;
  // Through the server function (validation, per-page and per-address limits). A "no" from it (rate limit, bad batch) drops the batch;
  // only an unreachable function falls back to the database call.
  const viaServer = await callPagesServer({ action: 'events', pageId, session: String(session), events: events.slice(0, 20), contactId }, { fetchImpl, serverUrl, keepalive: true });
  if (viaServer.reachable) return;
  try {
    await fetchImpl(`${url}/rest/v1/rpc/record_page_interaction`, {
      method: 'POST',
      keepalive: true,
      headers: anonHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        p_page_id: pageId, p_session: String(session), p_events: events.slice(0, 20),
        p_contact_id: contactId && /^[A-Za-z0-9_-]{1,80}$/.test(String(contactId)) ? String(contactId) : null,
      }),
    });
  } catch { /* analytics is best-effort */ }
}

const rpcRows = async (client, name, args) => {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

/** Everything behind the page's heat maps; rows below 3 sessions are never returned by the database. */
export async function fetchPageHeat(client, pageId, { from, to, viewport = 'all' } = {}) {
  const range = { ...(from ? { p_from: from } : {}), ...(to ? { p_to: to } : {}), p_viewport: viewport === 'all' ? null : viewport };
  const [clicks, scroll, watch, contacts] = await Promise.all([
    rpcRows(client, 'page_heat_clicks', { p_page_id: pageId, ...range }),
    rpcRows(client, 'page_heat_scroll', { p_page_id: pageId, ...range }),
    rpcRows(client, 'page_heat_watch', { p_page_id: pageId, ...range }),
    rpcRows(client, 'page_heat_by_contact', { p_page_id: pageId }),
  ]);
  return {
    clicks, scroll, watch,
    contacts: contacts.map((r) => ({ contactId: r.contact_id, sessions: num(r.sessions), clicks: num(r.clicks), maxScroll: num(r.max_scroll), watchedSeconds: num(r.watched_seconds), lastSeen: r.last_seen || null })),
  };
}
