/**
 * "Videos you already made", kept per signed-in account (public.smartvideo_generations, owner-only RLS on the
 * verified Clerk `sub`; supabase/migrations/20261201120000_smartvideo_generations.sql).
 *
 * generationHistory.js still keeps a browser copy in localStorage (muapi_history / video_history), which the studios
 * read directly. This module ties that copy to one account:
 *   - HISTORY_OWNER_KEY records which account the browser copy belongs to.
 *   - The first time an account signs in on a browser whose copy has no owner, that copy is uploaded to the account
 *     and the browser copy becomes that account's.
 *   - When a different account signs in, the previous account's browser copy is cleared (it is in that account's
 *     cloud history), so the next person on a shared browser never sees it.
 *
 * Every function takes its client/storage so it can be tested without a browser or a database.
 */

export const TABLE = 'smartvideo_generations';
export const HISTORY_OWNER_KEY = 'sv_history_owner';
export const LOCAL_HISTORY_KEYS = ['muapi_history', 'video_history'];

const TYPES = new Set(['image', 'video', 'audio']);
const cut = (v, n) => String(v ?? '').slice(0, n);
const httpsUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) && u.length <= 2048 ? u : null);

/** Local history entry -> table row (no owner: the database fills it from the caller's token). null when unusable. */
export function toRow(entry) {
  const url = httpsUrl(entry?.url);
  if (!url) return null;
  let parameters = entry.parameters && typeof entry.parameters === 'object' ? entry.parameters : {};
  if (entry.request_id) parameters = { ...parameters, muapi_request_id: entry.request_id };
  if (JSON.stringify(parameters).length > 60000) parameters = {};
  return {
    studio: cut(entry.studio || 'image', 40),
    type: TYPES.has(entry.type) ? entry.type : 'image',
    url,
    thumbnail_url: httpsUrl(entry.thumbnail_url),
    prompt: cut(entry.prompt, 4000),
    model: cut(entry.model, 200),
    parameters,
    ...(entry.timestamp && !Number.isNaN(Date.parse(entry.timestamp)) ? { created_at: new Date(entry.timestamp).toISOString() } : {}),
  };
}

/** Table row -> the entry shape loadGenerationHistory() returns. */
export function fromRow(row) {
  return {
    id: row.id,
    url: row.url,
    prompt: row.prompt || '',
    model: row.model || '',
    studio: row.studio,
    type: TYPES.has(row.type) ? row.type : 'image',
    timestamp: row.created_at,
    parameters: row.parameters || {},
    thumbnail_url: row.thumbnail_url || row.url,
    source: 'cloud',
  };
}

/** Saves entries to the signed-in account. Already-saved URLs are left as they are. Returns true on success. */
export async function saveToAccount(client, entries) {
  const rows = (Array.isArray(entries) ? entries : [entries]).map(toRow).filter(Boolean);
  if (!rows.length) return true;
  // Unique (clerk_user_id, url): a URL the account already has is skipped, not duplicated.
  const seen = new Set();
  const unique = rows.filter((r) => (seen.has(r.url) ? false : seen.add(r.url)));
  const { error } = await client.from(TABLE).upsert(unique, { onConflict: 'clerk_user_id,url', ignoreDuplicates: true });
  return !error;
}

/** The signed-in account's history, newest first (RLS returns only the caller's rows; the filter is a second guard). */
export async function listAccount(client, ownerId, limit = 500) {
  if (!ownerId) return [];
  const { data, error } = await client.from(TABLE).select('*').eq('clerk_user_id', ownerId)
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data || []).map(fromRow);
}

export async function deleteFromAccount(client, ownerId, url) {
  if (!ownerId || !url) return false;
  const { error } = await client.from(TABLE).delete().eq('clerk_user_id', ownerId).eq('url', url);
  return !error;
}

function readLocal(storage) {
  const out = [];
  for (const key of LOCAL_HISTORY_KEYS) {
    try { out.push(...JSON.parse(storage.getItem(key) || '[]')); } catch { /* ignore a broken list */ }
  }
  return out;
}

/**
 * Synchronous part of the ownership rule, safe to call before any local write: when the browser copy belongs to a
 * different account, clear it and hand the browser to `ownerId`. Returns the state: 'mine' | 'unclaimed' | 'switched'.
 */
export function ensureBrowserOwner(storage, ownerId) {
  if (!ownerId) return 'unclaimed';
  let owner = null;
  try { owner = storage.getItem(HISTORY_OWNER_KEY); } catch { return 'unclaimed'; }
  if (owner === ownerId) return 'mine';
  if (!owner) return 'unclaimed';
  try {
    LOCAL_HISTORY_KEYS.forEach((k) => storage.removeItem(k));
    storage.setItem(HISTORY_OWNER_KEY, ownerId);
  } catch { /* storage unavailable */ }
  return 'switched';
}

/**
 * Ties the browser copy to the signed-in account: an unowned copy is uploaded to the account (once), another
 * account's copy is cleared. Returns 'mine' | 'claimed' | 'switched' | 'failed' (upload failed; retried next time).
 */
export async function claimBrowserHistory(client, storage, ownerId) {
  const state = ensureBrowserOwner(storage, ownerId);
  if (state !== 'unclaimed' || !ownerId) return state;
  const ok = await saveToAccount(client, readLocal(storage)).catch(() => false);
  if (!ok) return 'failed';
  try { storage.setItem(HISTORY_OWNER_KEY, ownerId); } catch { /* storage unavailable */ }
  return 'claimed';
}
