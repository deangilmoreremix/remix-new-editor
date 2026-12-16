/**
 * "Videos you already made", kept per signed-in account (public.smartvideo_generations, owner-only RLS on the
 * verified Clerk `sub`; supabase/migrations/20261201120000_smartvideo_generations.sql).
 *
 * The account is the source of truth: the picker and the Library list the account's history when signed in.
 * generationHistory.js still keeps a browser copy in localStorage (muapi_history / video_history), which the studios'
 * sidebars read; this module only decides whose that copy is:
 *   - HISTORY_OWNER_KEY records which account the browser copy belongs to.
 *   - The first time an account signs in on a browser whose copy has no owner, that copy is uploaded to the account
 *     once (HISTORY_CLAIM_PREFIX marks the upload as still to do, so a failed one is retried).
 *   - When a different account signs in, the previous account's browser copy is cleared (it is in that account's
 *     history), so the next person on a shared browser never sees it.
 *   - A result whose upload failed waits in a small per-account queue (HISTORY_UNSENT_PREFIX) and is retried on the
 *     next load, so something made offline still reaches the account once the app is used online again.
 *
 * Every function takes its client/storage so it can be tested without a browser or a database.
 */

export const TABLE = 'smartvideo_generations';
export const HISTORY_OWNER_KEY = 'sv_history_owner';
export const HISTORY_CLAIM_PREFIX = 'sv_history_claim:';
export const HISTORY_UNSENT_PREFIX = 'sv_history_unsent:';
// Thumbnail changes the account has not taken yet (its lookup failed): [{ url, thumbnail_url }], retried on the next load.
export const HISTORY_THUMB_PREFIX = 'sv_history_thumb:';
export const LOCAL_HISTORY_KEYS = ['muapi_history', 'video_history'];

const TYPES = new Set(['image', 'video', 'audio']);
const MAX_UNSENT = 200;
// Postgres text and jsonb refuse the NUL character, so it is removed rather than failing the row.
const cut = (v, n) => String(v ?? '').replaceAll('\u0000', '').slice(0, n);

/** An https URL the table accepts (its check is case-sensitive, so the scheme is written in lower case). */
export function httpsUrl(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return null;
  const url = `https://${u.slice(8)}`;
  return url.length <= 2048 ? url : null;
}

/** Local history entry -> table row (owner set by saveToAccount). null when the table would refuse it. */
export function toRow(entry) {
  const url = httpsUrl(entry?.url);
  if (!url) return null;
  let parameters = entry.parameters && typeof entry.parameters === 'object' ? entry.parameters : {};
  if (entry.request_id) parameters = { ...parameters, muapi_request_id: entry.request_id };
  // The entry's own id is what the studios use (Video Studio sends it as request_id for Extend / 4K): keep it.
  if (entry.id != null && String(entry.id) !== String(entry.request_id ?? '')) parameters = { ...parameters, local_id: String(entry.id) };
  // The table allows < 64 KB (pg_column_size, bytes); measure bytes, not UTF-16 units, with a margin.
  try {
    const json = JSON.stringify(parameters);
    if (json.includes('\\u0000')) parameters = JSON.parse(json.replace(/(?<!\\)\\u0000/g, ''));
    if (new TextEncoder().encode(JSON.stringify(parameters)).length > 48000) parameters = {};
  } catch { parameters = {}; }
  const when = entry.timestamp && !Number.isNaN(Date.parse(entry.timestamp)) ? new Date(entry.timestamp) : new Date();
  return {
    studio: cut(entry.studio || 'image', 40),
    type: TYPES.has(entry.type) ? entry.type : 'image',
    url,
    thumbnail_url: httpsUrl(entry.thumbnail_url),
    prompt: cut(entry.prompt, 4000),
    model: cut(entry.model, 200),
    parameters,
    // Always set, so a bulk upsert never sends null for a NOT NULL column.
    created_at: when.toISOString(),
  };
}

/** Table row -> the entry shape loadGenerationHistory() returns. */
export function fromRow(row) {
  const p = row.parameters || {};
  const requestId = p.muapi_request_id || null;
  return {
    // The studios' own id (the provider request id for Video Studio), not the table row's id.
    id: p.local_id || requestId || row.id,
    ...(requestId ? { request_id: requestId } : {}),
    account_row_id: row.id,
    url: row.url,
    prompt: row.prompt || '',
    model: row.model || '',
    studio: row.studio,
    type: TYPES.has(row.type) ? row.type : 'image',
    timestamp: row.created_at,
    parameters: p,
    thumbnail_url: row.thumbnail_url || row.url,
    // Video Studio's sidebar and Open in Render read these at the top level.
    ...(p.aspect_ratio != null ? { aspect_ratio: p.aspect_ratio } : {}),
    ...(p.duration != null ? { duration: p.duration } : {}),
    source: 'cloud',
  };
}

// A data error (SQLSTATE class 22 or 23) is about a row, not the connection: retrying it cannot help.
const rowProblem = (error) => /^2[23]/.test(String(error?.code || ''));
const upsertRows = (client, rows) => client.from(TABLE).upsert(rows, { onConflict: 'clerk_user_id,url', ignoreDuplicates: true });

/**
 * Saves entries to `ownerId`'s history. Already-saved URLs are left as they are; entries the table would refuse
 * (blob:, data:, http: URLs) are skipped. If the database refuses the batch because of a row, the rows are sent one by
 * one so the others still save, and a refused row is dropped (it could never be saved). Returns true when nothing is
 * left to retry, false when something failed for another reason (offline, server error) and should be sent again.
 */
export async function saveToAccount(client, entries, ownerId) {
  const seen = new Set();
  const rows = (Array.isArray(entries) ? entries : [entries]).map(toRow)
    .filter((r) => r && !seen.has(r.url) && seen.add(r.url))
    .map((r) => ({ ...r, clerk_user_id: ownerId }));
  if (!rows.length) return true;
  const { error } = await upsertRows(client, rows);
  if (!error) return true;
  if (!rowProblem(error)) return false;
  let ok = true;
  for (const row of rows) {
    const { error: e } = await upsertRows(client, [row]);
    if (e && rowProblem(e)) console.warn('[accountHistory] a result the database refused was not saved:', e.message);
    else if (e) ok = false;
  }
  return ok;
}

/** The account's history, newest first (RLS returns only the caller's rows; the filter is a second guard). */
export async function listAccount(client, ownerId, limit = 500) {
  if (!ownerId) return [];
  const { data, error } = await client.from(TABLE).select('*').eq('clerk_user_id', ownerId)
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data || []).map(fromRow);
}

export async function deleteFromAccount(client, ownerId, url) {
  if (!ownerId || !url) return false;
  const { error } = await client.from(TABLE).delete().eq('clerk_user_id', ownerId).eq('url', httpsUrl(url) || url);
  return !error;
}

/**
 * Swaps the thumbnail of one saved result in the account's history. The table lets an owner read, insert and delete
 * their rows but not update them, so this deletes the row and writes it back with the new thumbnail (same id and
 * date). Before the delete the new row is kept in this browser's retry queue, and the delete is not attempted if that
 * copy can't be kept. So if the connection drops between the delete and the write-back, the result is not lost: it
 * stays in the queue and goes back up, with the new thumbnail, the next time the account is reachable.
 * Returns 'updated', 'queued' (the swap was interrupted; the result is safe in the retry queue), or 'missing' when
 * the account has no row for this result (it is still waiting to upload, or lives only in this browser). Throws,
 * with the original row restored, if the account refuses the new row. `thumbnailUrl` is an https address, or null
 * to go back to the result's own picture.
 */
export async function replaceThumbnailInAccount(client, ownerId, url, thumbnailUrl, storage = null) {
  if (!ownerId || !url) return 'missing';
  const key = httpsUrl(url) || url;
  const { data, error } = await client.from(TABLE).select('*').eq('clerk_user_id', ownerId).eq('url', key).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return 'missing';
  const next = { ...data, thumbnail_url: httpsUrl(thumbnailUrl) };
  // A copy that survives a dropped connection: never delete the account's only copy without one.
  if (!queueUnsent(storage, ownerId, [fromRow(next)])) {
    throw new Error('The thumbnail could not be saved safely on this browser, so nothing was changed.');
  }
  const removed = await client.from(TABLE).delete().eq('clerk_user_id', ownerId).eq('url', key);
  if (removed.error) {
    dropUnsent(storage, ownerId, fromRow(next).url);
    throw new Error(removed.error.message);
  }
  const written = await client.from(TABLE).insert(next).then((r) => r, (e) => ({ error: e instanceof Error ? e : new Error(String(e)) }));
  if (!written.error) {
    dropUnsent(storage, ownerId, fromRow(next).url);
    return 'updated';
  }
  // The new row was refused. Put the original back; if even that can't be sent the new row stays queued, so the
  // result still comes back (with the new thumbnail) once the account can be reached.
  const restored = await client.from(TABLE).insert(data).then((r) => r, (e) => ({ error: e instanceof Error ? e : new Error(String(e)) }));
  if (!restored.error) {
    dropUnsent(storage, ownerId, fromRow(next).url);
    throw new Error(written.error.message);
  }
  return 'queued';
}

const readList = (storage, key) => { try { const v = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeList = (storage, key, list) => { try { if (list.length) storage.setItem(key, JSON.stringify(list)); else storage.removeItem(key); return true; } catch { return false; } };
// Some studios rewrite their list without `type` (Video Studio): the list an entry is in says what it is.
const typed = (key, e) => (key === 'video_history' ? { ...e, type: e.type === 'audio' ? 'audio' : 'video' } : { ...e, type: e.type || 'image' });
export const readBrowserHistory = (storage) => LOCAL_HISTORY_KEYS.flatMap((k) => readList(storage, k).filter(Boolean).map((e) => typed(k, e)));

/**
 * Makes the browser copy `ownerId`'s, synchronously (safe before any local write). Returns 'mine' | 'claimed' | 'switched'.
 *   - no owner yet: the copy becomes `ownerId`'s now, and is marked to be uploaded once (sendPending);
 *   - another owner: its copy is cleared (it is in that account's history), and the browser is handed over.
 */
export function ensureBrowserOwner(storage, ownerId) {
  if (!storage || !ownerId) return 'mine';
  let owner = null;
  try { owner = storage.getItem(HISTORY_OWNER_KEY); } catch { return 'mine'; }
  if (owner === ownerId) return 'mine';
  // The previous account's first-sign-in upload hasn't gone through: its copy moves to that account's retry queue
  // before it is cleared. It is cleared even if that write fails (storage full): the next person must never see it.
  if (owner && moveOwedToQueue(storage, owner)) {
    try { storage.removeItem(HISTORY_CLAIM_PREFIX + owner); } catch { /* ignore */ }
  }
  try {
    if (owner) LOCAL_HISTORY_KEYS.forEach((k) => storage.removeItem(k));
    else storage.setItem(HISTORY_CLAIM_PREFIX + ownerId, '1');
    storage.setItem(HISTORY_OWNER_KEY, ownerId);
  } catch { /* storage unavailable */ }
  return owner ? 'switched' : 'claimed';
}

/**
 * Signed out: a browser copy that belongs to an account is not this person's. Before a signed-out save it is
 * cleared and the browser has no owner again (the account's results are in its history), so signed-out results
 * stay separate from that account.
 */
export function releaseBrowser(storage) {
  try {
    const owner = storage?.getItem(HISTORY_OWNER_KEY);
    if (!owner) return false;
    // What that account still owes its history (a pending first-sign-in upload) moves to its retry queue first.
    if (moveOwedToQueue(storage, owner)) storage.removeItem(HISTORY_CLAIM_PREFIX + owner);
    LOCAL_HISTORY_KEYS.forEach((k) => storage.removeItem(k));
    storage.removeItem(HISTORY_OWNER_KEY);
    return true;
  } catch { return false; }
}

/** Remembers results whose upload failed, for `ownerId`, to retry on the next load. Returns false if it can't be saved. */
export function queueUnsent(storage, ownerId, entries) {
  if (!storage || !ownerId) return false;
  const key = HISTORY_UNSENT_PREFIX + ownerId;
  const seen = new Set();
  const merged = [...entries.filter((e) => toRow(e)), ...readList(storage, key)].filter((e) => !seen.has(e.url) && seen.add(e.url));
  return writeList(storage, key, merged.slice(0, MAX_UNSENT));
}

export const readUnsent = (storage, ownerId) => (storage && ownerId ? readList(storage, HISTORY_UNSENT_PREFIX + ownerId) : []);

/**
 * Sets the thumbnail of a saved result in this browser's copy and, for `ownerId`, in the retry queue (so a result still
 * waiting to upload goes up with the new thumbnail). `thumbnailUrl` null goes back to the result's own address.
 * Returns how many entries changed.
 */
export function setThumbnailInBrowser(storage, ownerId, url, thumbnailUrl) {
  if (!storage || !url) return 0;
  let changed = 0;
  const apply = (key) => {
    const list = readList(storage, key);
    let hit = false;
    const next = list.map((e) => {
      if (!e || e.url !== url) return e;
      hit = true;
      return { ...e, thumbnail_url: thumbnailUrl || e.url };
    });
    if (hit && writeList(storage, key, next)) changed += next.filter((e) => e && e.url === url).length;
  };
  LOCAL_HISTORY_KEYS.forEach(apply);
  if (ownerId) apply(HISTORY_UNSENT_PREFIX + ownerId);
  return changed;
}

/** Remembers a thumbnail change the account has not taken yet. `thumbnailUrl` null means "back to the result itself". */
export function queueThumbSwap(storage, ownerId, url, thumbnailUrl) {
  if (!storage || !ownerId || !url) return false;
  const key = HISTORY_THUMB_PREFIX + ownerId;
  const rest = readList(storage, key).filter((e) => e && e.url !== url);
  return writeList(storage, key, [{ url, thumbnail_url: httpsUrl(thumbnailUrl) }, ...rest].slice(0, MAX_UNSENT));
}

export const readThumbSwaps = (storage, ownerId) => (storage && ownerId ? readList(storage, HISTORY_THUMB_PREFIX + ownerId).filter((e) => e && e.url) : []);

export function dropThumbSwap(storage, ownerId, url) {
  if (!storage || !ownerId) return;
  const list = readThumbSwaps(storage, ownerId);
  if (list.some((e) => e.url === url)) writeList(storage, HISTORY_THUMB_PREFIX + ownerId, list.filter((e) => e.url !== url));
}

/** Drops a result from the retry queue (it was deleted before it could be sent). */
export function dropUnsent(storage, ownerId, url) {
  if (!storage || !ownerId) return;
  const list = readUnsent(storage, ownerId);
  if (list.some((e) => e.url === url)) writeList(storage, HISTORY_UNSENT_PREFIX + ownerId, list.filter((e) => e.url !== url));
}

/**
 * Uploads what this browser still owes `ownerId`'s history: the browser copy once after the first sign-in, and
 * results whose upload failed. Each is forgotten only after its upload succeeds. Returns false if anything failed.
 */
export async function sendPending(client, storage, ownerId) {
  if (!storage || !ownerId) return true;
  let ok = true;
  const claimKey = HISTORY_CLAIM_PREFIX + ownerId;
  let claimPending = false;
  try { claimPending = !!storage.getItem(claimKey); } catch { /* ignore */ }
  if (claimPending) {
    if (await saveToAccount(client, readBrowserHistory(storage), ownerId).catch(() => false)) {
      try { storage.removeItem(claimKey); } catch { /* ignore */ }
    } else ok = false;
  }
  const unsent = readUnsent(storage, ownerId);
  if (unsent.length) {
    if (await saveToAccount(client, unsent, ownerId).catch(() => false)) {
      const sent = new Set(unsent.map((e) => e.url));
      writeList(storage, HISTORY_UNSENT_PREFIX + ownerId, readUnsent(storage, ownerId).filter((e) => !sent.has(e.url)));
    } else ok = false;
  }
  // Thumbnail changes the account could not take earlier. Each is forgotten once the account has it (or is holding it
  // in the retry queue above); if the account still can't be reached it stays for the next load.
  for (const swap of readThumbSwaps(storage, ownerId)) {
    try {
      await replaceThumbnailInAccount(client, ownerId, swap.url, swap.thumbnail_url, storage);
      dropThumbSwap(storage, ownerId, swap.url);
    } catch { ok = false; }
  }
  return ok;
}

/** If `owner`'s first-sign-in upload is still pending, moves the browser copy to its retry queue. true if moved. */
function moveOwedToQueue(storage, owner) {
  let claimPending = false;
  try { claimPending = !!storage.getItem(HISTORY_CLAIM_PREFIX + owner); } catch { return false; }
  return claimPending && queueUnsent(storage, owner, readBrowserHistory(storage));
}

/**
 * Before browser storage is wiped (the Clerk session reset in AuthLayout.jsx): if the owning account's first-sign-in
 * upload of this browser's copy hasn't gone through yet, that copy moves to its retry queue, which the reset keeps.
 * If that write fails (storage full), the copy is still dropped: kept without an owner, the next account to sign in
 * would take it.
 */
export function keepOwedHistory(storage) {
  let owner = null;
  try { owner = storage.getItem(HISTORY_OWNER_KEY); } catch { return false; }
  return owner ? moveOwedToQueue(storage, owner) : false;
}
