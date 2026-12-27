/**
 * The owner's saved sections, templates and brand kits on the server (VP-038, VP-039, VP-031), so they follow the owner to
 * another device. Same shape as drafts.js: every function takes a service-role Supabase client (`db`) and the Clerk user id and
 * filters every query by clerk_user_id; the table's RLS (migration 20261226000000_landing_page_library.sql) is the second wall.
 *
 * Nothing here trusts the browser: each item is re-cleaned with the SAME functions the browser store uses (credential-like props
 * and secret-bearing addresses removed, Puck data bounded, sizes capped) before it is stored, and again when it is read.
 * Until the migration is applied every call answers 503 LIBRARY_UNAVAILABLE and the editor keeps using this-browser storage.
 */
import { LIBRARY_LIMITS, cleanSavedSection, cleanSavedTemplate } from '../enhance/library.js';
import { KIT_LIMITS, cleanSavedKit } from '../enhance/brandKits.js';
import { sanitizePuck } from '../enhance/sanitizePuck.js';
import { HttpError } from './errors.js';

export const KINDS = Object.freeze(['section', 'template', 'brand_kit']);
export const KIND_LIMITS = Object.freeze({ section: LIBRARY_LIMITS.sections, template: LIBRARY_LIMITS.templates, brand_kit: KIT_LIMITS.kits });
export const MAX_ITEM_BYTES = 190000;
const MAX_LIST = 300;

const bad = (code, message) => new HttpError(400, code, message);
// PostgREST / Postgres codes for "the table is not there": the migration has not been applied yet.
const MISSING = new Set(['42P01', 'PGRST205', 'PGRST200', '42703']);
function dbFail(error, fallback) {
  if (!error) return;
  if (MISSING.has(error.code) || /does not exist|schema cache/i.test(String(error.message || ''))) {
    throw new HttpError(503, 'LIBRARY_UNAVAILABLE', 'Saving your library to your account is not available yet');
  }
  if (error.code === '54000') throw new HttpError(409, 'LIBRARY_FULL', 'Your library is full. Delete something you no longer use.');
  throw new HttpError(500, 'DB_ERROR', fallback || 'Could not reach your saved library');
}

export const validKind = (k) => typeof k === 'string' && KINDS.includes(k);
const validItemId = (id) => typeof id === 'string' && id.length >= 1 && id.length <= 80 && /^[A-Za-z0-9_.:-]+$/.test(id);

const pick = (o, keys) => {
  const out = Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  if ('removed' in out) out.removed = Math.max(0, Math.min(1000, Math.round(Number(out.removed)) || 0));
  if ('leftOut' in out) out.leftOut = (Array.isArray(out.leftOut) ? out.leftOut : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 30)).slice(0, 12);
  if ('schema' in out) out.schema = 1;
  if (typeof out.savedAt === 'string') out.savedAt = out.savedAt.slice(0, 40);
  return out;
};
const FIELDS = {
  section: ['id', 'kind', 'schema', 'name', 'type', 'version', 'savedAt', 'types', 'removed', 'item'],
  template: ['id', 'kind', 'schema', 'name', 'version', 'savedAt', 'removed', 'leftOut', 'config'],
  brand_kit: ['id', 'kind', 'name', 'version', 'savedAt', 'kit'],
};

/** The item as it may be stored (only the known fields, nothing else the browser sent), or null. Never throws. */
export function cleanItem(kind, raw) {
  try {
    if (kind === 'section') {
      const s = cleanSavedSection(raw);
      if (!s) return null;
      // the page data inside is bounded the same way a page's is
      return sanitizePuck({ content: [s.item], root: { props: {} }, zones: {} }) ? pick(s, FIELDS.section) : null;
    }
    if (kind === 'template') { const t = cleanSavedTemplate(raw); return t ? pick(t, FIELDS.template) : null; }
    if (kind === 'brand_kit') { const k = cleanSavedKit(raw); return k ? pick(k, FIELDS.brand_kit) : null; }
  } catch { /* fall through */ }
  return null;
}

const savedAtOf = (item) => {
  const n = typeof item.savedAt === 'number' ? item.savedAt : Date.parse(item.savedAt || '');
  return Number.isFinite(n) && n > 0 ? new Date(Math.min(n, Date.now() + 60_000)).toISOString() : new Date().toISOString();
};

const rowToItem = (kind, row) => cleanItem(kind, row?.data);

/** Everything the owner has saved, newest first: { sections, templates, kits }. */
export async function listLibrary(db, userId) {
  const { data, error } = await db.from('landing_page_library_items').select('kind, item_id, name, version, saved_at, data').eq('clerk_user_id', userId).order('saved_at', { ascending: false }).limit(MAX_LIST);
  dbFail(error, 'Could not load your saved library');
  const out = { sections: [], templates: [], kits: [] };
  const bucket = { section: out.sections, template: out.templates, brand_kit: out.kits };
  for (const row of data || []) {
    if (!validKind(row.kind) || bucket[row.kind].length >= KIND_LIMITS[row.kind]) continue;
    const item = rowToItem(row.kind, row);
    if (item) bucket[row.kind].push(item);
  }
  return out;
}

/**
 * Store (replace) one saved item. An item with the same name (any case) is replaced, like the browser store does, so two devices
 * that each saved "Spring offer" end with one. 409 LIBRARY_FULL when the owner already has the most of this kind.
 */
export async function saveLibraryItem(db, userId, kind, raw) {
  if (!validKind(kind)) throw bad('BAD_KIND', 'Unknown item kind');
  const item = cleanItem(kind, raw);
  if (!item || !validItemId(item.id)) throw bad('BAD_ITEM', 'That item is not valid');
  if (JSON.stringify(item).length > MAX_ITEM_BYTES) throw new HttpError(413, 'ITEM_TOO_LARGE', 'This item is too large to keep');
  const { data: existing, error: listError } = await db.from('landing_page_library_items').select('item_id, name').eq('clerk_user_id', userId).eq('kind', kind).limit(MAX_LIST);
  dbFail(listError, 'Could not reach your saved library');
  const rows = existing || [];
  const same = rows.filter((r) => String(r.name || '').toLowerCase() === item.name.toLowerCase() && r.item_id !== item.id).map((r) => r.item_id);
  const isNew = !rows.some((r) => r.item_id === item.id);
  if (isNew && rows.length - same.length >= KIND_LIMITS[kind]) throw new HttpError(409, 'LIBRARY_FULL', 'Your library is full. Delete something you no longer use.');
  if (same.length) {
    const { error: delError } = await db.from('landing_page_library_items').delete().eq('clerk_user_id', userId).eq('kind', kind).in('item_id', same);
    dbFail(delError, 'Could not replace the saved item');
  }
  const now = new Date().toISOString();
  const row = { clerk_user_id: userId, kind, item_id: item.id, name: item.name, version: item.version, saved_at: savedAtOf(item), data: item, updated_at: now };
  const { error } = await db.from('landing_page_library_items').upsert(row, { onConflict: 'clerk_user_id,kind,item_id' });
  dbFail(error, 'Could not save the item');
  return { item, replaced: same.length };
}

/** Delete one saved item of the owner's. Removing something that is not there is not an error. */
export async function removeLibraryItem(db, userId, kind, id) {
  if (!validKind(kind)) throw bad('BAD_KIND', 'Unknown item kind');
  if (!validItemId(id)) throw bad('BAD_ITEM', 'That item is not valid');
  const { error } = await db.from('landing_page_library_items').delete().eq('clerk_user_id', userId).eq('kind', kind).eq('item_id', id);
  dbFail(error, 'Could not delete the item');
  return {};
}
