// getUserKey here is the shared-database identity: the verified Clerk id when signed in, else 'anonymous'
// (not the offline per-MuAPI-key hash from userKey.js), so rows are owned by the account.
import { supabase, isSupabaseConfigured, getUserKey, getClerkUserId, primeSupabaseIdentity } from './supabase.js';
import { uploadFileToStorage } from '../lib/uploadService.js';
import { formatErrorMessage } from './errorMessages.js';
import { SAVED_KEY, SAVED_OWNER_KEY, SAVED_OWED_PREFIX, reserveSavedItems } from './savedClaim.js';

// ── Saved content ────────────────────────────────────────────────────────
// "Content" is where people keep what they want to come back to: generations
// they saved from a studio or the Library, plus uploads and stock media.
// Signed in, a saved item is a `content_library` row with source 'saved' and no
// storage file (storage_path ''), so it follows the account to any browser and
// deleting it never touches a storage bucket. Signed out, it is kept in this
// browser only (sv_saved_content).
//   - The browser's signed-out list moves to the first account that signs in
//     here (SAVED_OWNER_KEY records which one), once. Another account signing
//     in on this browser later never sees it.
//   - Items saved while signed in wait in sv_saved_content:<account> until the
//     account has them, so a failed write is retried instead of lost.
export { SAVED_KEY, SAVED_OWNER_KEY };
const pendingKey = (ownerId) => `${SAVED_KEY}:${ownerId}`;
// Links removed while signed in whose account delete hasn't gone through yet: retried on each load, and hidden meanwhile.
const deletedKey = (ownerId) => `sv_saved_deleted:${ownerId}`;
// How long Content waits for this browser's pending account writes before it lists anyway (they carry on in the background).
export const SYNC_WAIT_MS = 8000;
// Postgres unique_violation: the account already has a saved row for that link.
const UNIQUE_VIOLATION = '23505';
// Saved URLs known to be in each account (filled when Content is listed), for isSavedToContent. Kept per account, so
// another account, or a late write for one, never changes what the person signed in now sees.
const knownByOwner = new Map();
const accountUrls = (ownerId) => {
  if (!knownByOwner.has(ownerId)) knownByOwner.set(ownerId, new Set());
  return knownByOwner.get(ownerId);
};

function readList(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Returns false when the browser refused the write (storage full or blocked). */
function writeList(key, list) {
  try { if (list.length) localStorage.setItem(key, JSON.stringify(list)); else localStorage.removeItem(key); return true; } catch { return false; }
}
function notify() {
  try { window.dispatchEvent(new CustomEvent('sv:content-saved')); } catch { /* non-browser */ }
}

/** The signed-in account's id, or null (signed out, or no shared database). */
function savedOwner() {
  return isSupabaseConfigured() ? getClerkUserId() || null : null;
}

/**
 * Hands this browser's signed-out list to `ownerId` if no account has claimed it yet. Synchronous. The claim is reserved
 * first, in one write (`pending:<id>` in the owner key), so it stays with this account; the list leaves the signed-out
 * key only once its copy is stored, and the owner key becomes plain `<id>` after that. If the browser refuses the copy
 * (storage full), the list stays put, still reserved, and only this account retries it.
 */
function claimBrowserList(ownerId) {
  if (!reserveSavedItems(ownerId)) return;
  const unowned = readList(SAVED_KEY);
  const queued = readList(pendingKey(ownerId));
  const seen = new Set(queued.map((i) => i.url));
  const moved = !unowned.length
    || (writeList(pendingKey(ownerId), [...queued, ...unowned.filter((i) => i.url && !seen.has(i.url))]) && writeList(SAVED_KEY, []));
  // If this write fails the reservation stays `pending:`, and the next try finds an empty list and just finishes it.
  if (moved) { try { localStorage.setItem(SAVED_OWNER_KEY, ownerId); } catch { /* retried */ } }
}

/** Gives the browser's signed-out saved items to the account signed in now, if none has them yet (see router.js). */
export function claimSavedItems() {
  const ownerId = savedOwner();
  if (ownerId) claimBrowserList(ownerId);
}

/**
 * Finishes a claim savedClaim.js reserved for `userId` before this module loaded: it goes to that account even if
 * someone else is signed in by now. Without a shared database there is no account to keep it, so the reservation is
 * undone and the list stays this browser's.
 */
export function claimSavedItemsFor(userId) {
  if (!userId) return;
  if (!isSupabaseConfigured()) {
    try { if (localStorage.getItem(SAVED_OWNER_KEY) === SAVED_OWED_PREFIX + userId) localStorage.removeItem(SAVED_OWNER_KEY); } catch { /* blocked */ }
    return;
  }
  claimBrowserList(userId);
}

/** The list this browser shows for whoever is here now: the account's waiting items, or the signed-out list. */
function localKey() {
  const ownerId = savedOwner();
  if (!ownerId) return SAVED_KEY;
  claimBrowserList(ownerId);
  return pendingKey(ownerId);
}

function readSaved() { return readList(localKey()); }

function inferType(url, type) {
  if (type === 'video' || type === 'audio' || type === 'image' || type === 'pdf') return type;
  const ext = (String(url).split('?')[0].split('.').pop() || '').toLowerCase();
  if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'oga'].includes(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  return 'image';
}

const MIME_FOR = { video: 'video/mp4', audio: 'audio/mpeg', pdf: 'application/pdf', image: 'image/png' };

/** A saved entry as a `content_library` row: no storage file, prompt in title, model in description. */
export function savedRow(entry, ownerId) {
  return {
    filename: String(entry.filename || 'saved').slice(0, 200),
    type: entry.type,
    url: entry.url,
    storage_path: '',
    size: 0,
    mime_type: MIME_FOR[entry.type] || 'application/octet-stream',
    title: String(entry.prompt || '').slice(0, 2000),
    description: String(entry.model || '').slice(0, 200),
    source: 'saved',
    uploaded_by: ownerId,
    ...(entry.attribution ? { attribution: String(entry.attribution) } : {}),
  };
}

/** A saved `content_library` row as the entry Content shows. */
export function fromSavedRow(row) {
  return { ...row, prompt: row.title || '', model: row.description || '' };
}

/** Settles with `work`, or with `false` after SYNC_WAIT_MS, so a hung request never keeps Content from loading. */
function withinSyncWait(work) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(false), SYNC_WAIT_MS); });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

// One account write at a time per account, saves and removals alike, in the order they were asked for: the next starts
// only once the previous has really finished, never on a timer, so two writes for the same link can't overlap. Each run
// reads the queues as they are when it starts, so it acts on the latest intent: a save right after a load can't insert
// twice, and a removal and a re-save of the same link can't finish out of order. If a request hangs, later writes wait
// in this browser's queues (still shown in Content, whose own wait is capped at SYNC_WAIT_MS) and go on the next load.
const inFlight = new Map();
function enqueue(ownerId, run) {
  const next = (inFlight.get(ownerId) || Promise.resolve()).then(() => run(ownerId));
  inFlight.set(ownerId, next);
  next.finally(() => { if (inFlight.get(ownerId) === next) inFlight.delete(ownerId); });
  return next;
}
const sendSaved = (ownerId) => enqueue(ownerId, sendSavedOnce);
const sendDeletes = (ownerId) => enqueue(ownerId, sendDeletesOnce);

/** Writes `ownerId`'s waiting items to the account (skipping URLs it already has); each leaves the queue once written. */
async function sendSavedOnce(ownerId) {
  const queued = readList(pendingKey(ownerId));
  if (!queued.length) return true;
  let ok = true;
  try {
    await primeSupabaseIdentity();
    // Another account is signed in now: its token can't write this account's rows. Kept for this account's next load.
    if (getClerkUserId() !== ownerId) return false;
    const { data: have, error } = await supabase.from('content_library').select('url')
      .eq('uploaded_by', ownerId).eq('source', 'saved').in('url', queued.map((i) => i.url));
    if (error) return false;
    const present = new Set((have || []).map((r) => r.url));
    const fresh = queued.filter((i) => !present.has(i.url));
    if (fresh.length) {
      const { error: insertError } = await supabase.from('content_library').insert(fresh.map((i) => savedRow(i, ownerId)));
      if (insertError?.code === UNIQUE_VIOLATION) {
        // Another browser saved one of these links between the check and the insert (index content_library_saved_owner_url),
        // which fails the whole batch: send them one at a time, counting "already saved" as saved.
        for (const item of fresh) {
          const { error: oneError } = await supabase.from('content_library').insert(savedRow(item, ownerId));
          if (oneError && oneError.code !== UNIQUE_VIOLATION) { console.error('Failed to save to Content:', oneError); ok = false; }
        }
      } else if (insertError) { console.error('Failed to save to Content:', insertError); ok = false; }
    }
    if (ok) {
      queued.forEach((i) => accountUrls(ownerId).add(i.url));
      const sent = new Set(queued.map((i) => i.url));
      writeList(pendingKey(ownerId), readList(pendingKey(ownerId)).filter((i) => !sent.has(i.url)));
    }
  } catch (e) {
    console.error('Failed to save to Content:', e);
    ok = false;
  }
  return ok;
}

export function isSavedToContent(url) {
  const ownerId = savedOwner();
  return (ownerId ? accountUrls(ownerId).has(url) : false) || readSaved().some((i) => i.url === url);
}

/** Save a generation (or any media URL) to Content. Returns the saved entry. */
export function saveToContent({ url, type, prompt = '', model = '', studio = '', filename, source = 'saved', attribution } = {}) {
  if (!url) return null;
  const key = localKey();
  const list = readList(key);
  const existing = list.find((i) => i.url === url);
  if (existing) return existing;
  const kind = inferType(url, type);
  const entry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    url,
    type: kind,
    filename: filename || (prompt ? prompt.slice(0, 60) : `${studio || 'saved'}-${kind}`),
    prompt,
    model,
    studio,
    source,
    ...(attribution ? { attribution } : {}),
    created_at: new Date().toISOString(),
  };
  list.unshift(entry);
  writeList(key, list);
  const ownerId = savedOwner();
  // Saved again after a removal that hadn't reached the account yet: don't delete it after all.
  if (ownerId) writeList(deletedKey(ownerId), readList(deletedKey(ownerId)).filter((u) => u !== url));
  notify();
  // Signed in: the account keeps it (the entry stays queued here until that write succeeds).
  if (ownerId && source === 'saved') void sendSaved(ownerId).then(notify);
  return entry;
}

/**
 * Deletes the links `ownerId` removed from the account; each leaves the queue only once the delete succeeded. `extra`
 * are links that couldn't be queued (storage full): they are tried in this run only.
 */
async function sendDeletesOnce(ownerId, extra = []) {
  const urls = [...new Set([...readList(deletedKey(ownerId)), ...extra])];
  if (!urls.length) return true;
  try {
    await primeSupabaseIdentity();
    // Another account's token would delete nothing, without an error: keep the links queued for this account instead.
    if (getClerkUserId() !== ownerId) return false;
    const { error } = await supabase.from('content_library').delete().eq('uploaded_by', ownerId).eq('source', 'saved').in('url', urls);
    if (error) { console.error('Failed to remove from Content:', error); return false; }
    const done = new Set(urls);
    writeList(deletedKey(ownerId), readList(deletedKey(ownerId)).filter((u) => !done.has(u)));
    return true;
  } catch (e) {
    console.error('Failed to remove from Content:', e);
    return false;
  }
}

/**
 * Queues `urls` for removal from `ownerId`'s account: dropped from its waiting saves and its "already saved" cache,
 * and hidden until the delete goes through (retried on each load). The delete runs in the same queue as saves.
 */
function queueRemoval(ownerId, urls) {
  // The removal is recorded before the waiting save is dropped. If the browser refuses that record (storage full), the
  // delete is still sent now, with the links held in memory; it just can't be retried on a later load.
  const queued = writeList(deletedKey(ownerId), [...new Set([...readList(deletedKey(ownerId)), ...urls])]);
  writeList(pendingKey(ownerId), readList(pendingKey(ownerId)).filter((i) => !urls.has(i.url)));
  urls.forEach((u) => accountUrls(ownerId).delete(u));
  return queued ? sendDeletes(ownerId) : enqueue(ownerId, (id) => sendDeletesOnce(id, [...urls]));
}

/** Removes a saved item, from this browser and (signed in) from the account. */
export function removeSavedContent(idOrUrl) {
  const key = localKey();
  const list = readList(key);
  const gone = list.filter((i) => i.id === idOrUrl || i.url === idOrUrl);
  writeList(key, list.filter((i) => !gone.includes(i)));
  const ownerId = savedOwner();
  const urls = new Set([...gone.map((i) => i.url), ...(String(idOrUrl).startsWith('local-') ? [] : [idOrUrl])]);
  if (ownerId && urls.size) void queueRemoval(ownerId, urls).then(notify);
  notify();
}

export async function listContentLibrary() {
  // Only the signed-in account's own rows (the table's policies also allow only those, see 20261210120000).
  const ownerId = savedOwner();
  if (!ownerId) return readList(SAVED_KEY);
  claimBrowserList(ownerId);
  // Send what this browser still owes the account, but never let a hung request keep Content from loading. The
  // sign-in token is readied even when nothing is owed, or the owner-only query below would come back empty.
  await withinSyncWait(Promise.all([primeSupabaseIdentity().catch(() => {}), sendSaved(ownerId), sendDeletes(ownerId)]));
  const removed = new Set(readList(deletedKey(ownerId)));
  const waiting = readList(pendingKey(ownerId)).filter((i) => !removed.has(i.url));
  const { data, error } = await supabase
    .from('content_library')
    .select('*')
    .eq('uploaded_by', ownerId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to list content library:', error);
    return waiting;
  }

  const rows = (data || []).filter((r) => !(r.source === 'saved' && removed.has(r.url))).map((r) => (r.source === 'saved' ? fromSavedRow(r) : r));
  knownByOwner.set(ownerId, new Set(rows.filter((r) => r.source === 'saved').map((r) => r.url)));
  const seen = new Set(rows.map((i) => i.url));
  return [...waiting.filter((i) => !seen.has(i.url)), ...rows]
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

export async function uploadToContentLibrary(file) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }

  // Validate file type
  const isPdf = file.type === 'application/pdf';
  const isVideo = file.type.startsWith('video/');
  const isAudio = file.type.startsWith('audio/');

  if (!isPdf && !isVideo && !isAudio) {
    throw new Error('Only PDF, video and audio files are allowed.');
  }

  // 1. Upload file to storage
  let url;
  try {
    url = await uploadFileToStorage(file);
  } catch (e) {
    throw new Error(formatErrorMessage(e, 'Upload failed'), { cause: e });
  }

  // 2. Derive full storage path from URL
  const urlPath = new URL(url).pathname;
  const storagePath = urlPath.split('/').slice(-2).join('/'); // e.g. "userKey/filename.pdf"

  // 3. Determine type
  const type = isPdf ? 'pdf' : isAudio ? 'audio' : 'video';

  // 4. Write metadata record
  const { data, error } = await supabase
    .from('content_library')
    .insert({
      filename: file.name,
      type,
      url,
      storage_path: storagePath,
      size: file.size,
      mime_type: file.type,
      uploaded_by: getUserKey(),
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save content library metadata: ${error.message}`);
  }

  return data;
}

export async function saveContentLibraryEntry(url, meta = {}) {
  // Without Supabase keep the entry locally so uploads/stock picks still show up.
  if (!isSupabaseConfigured()) {
    return saveToContent({ url, type: meta.type, filename: meta.filename, source: meta.source || 'upload', attribution: meta.attribution });
  }

  try {
    const urlPath = new URL(url).pathname;
    const filename = decodeURIComponent(urlPath.split('/').pop()?.split('?')[0] || 'upload');
    const ext = (filename.split('.').pop() || '').toLowerCase();

    let type = meta.type || 'pdf';
    if (!meta.type) {
      if (ext === 'mp4' || ext === 'webm' || ext === 'mov' || ext === 'avi' || ext === 'mkv' || ext === 'm4v' || ext === 'flv' || ext === 'wmv' || ext === '3gp' || ext === 'ogv') {
        type = 'video';
      } else if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'oga'].includes(ext)) {
        type = 'audio';
      } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || ext === 'gif' || ext === 'svg' || ext === 'bmp') {
        type = 'image';
      } else if (ext !== 'pdf') {
        type = 'pdf';
      }
    }

    const storagePath = urlPath.split('/').slice(-2).join('/');

    let fileSize = 0;
    let mimeType = type === 'pdf' ? 'application/pdf' : type === 'video' ? 'video/mp4' : type === 'audio' ? 'audio/mpeg' : 'image/jpeg';
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (head.ok) {
        const contentLength = head.headers.get('content-length');
        if (contentLength) fileSize = parseInt(contentLength, 10);
        const contentType = head.headers.get('content-type');
        if (contentType) mimeType = contentType;
      }
    } catch {
      // ignore fetch errors; defaults are fine
    }

    const record = {
      filename,
      type,
      url,
      storage_path: storagePath,
      size: fileSize,
      mime_type: mimeType,
      uploaded_by: getUserKey(),
    };

    if (meta.attribution !== undefined) record.attribution = meta.attribution;
    if (meta.pexelsId !== undefined) record.pexels_id = meta.pexelsId;
    // Always send a source: the column's old default was 'pexels', which tagged
    // every plain upload as stock media. Pexels picks pass source: 'pexels'.
    record.source = meta.source || 'upload';
    if (meta.thumb !== undefined) record.thumb = meta.thumb;
    if (meta.width !== undefined) record.width = meta.width;
    if (meta.height !== undefined) record.height = meta.height;
    if (meta.duration !== undefined) record.duration = meta.duration;

    const { data, error } = await supabase
      .from('content_library')
      .insert(record)
      .select()
      .single();

    if (error) {
      console.error('Failed to save content library entry:', error);
      return null;
    }

    return data;
  } catch (err) {
    console.error('Error saving content library entry:', err);
    return null;
  }
}

/**
 * Deletes a Content item. Pass the item's `url` too: an item shown while its save was still waiting has a `local-` id
 * that is gone once the save reaches the account, and the link is what finds it then.
 */
export async function deleteFromContentLibrary(id, url) {
  if (typeof id === 'string' && id.startsWith('local-')) {
    removeSavedContent(url || id);
    return;
  }
  if (!isSupabaseConfigured()) return;

  // First, fetch the record to get the storage path
  const { data, error: fetchError } = await supabase
    .from('content_library')
    .select('storage_path, source, url, uploaded_by')
    .eq('id', id)
    .single();

  if (fetchError || !data) {
    console.error('Failed to fetch content library entry for deletion:', fetchError);
    return;
  }

  // A saved item has no file of ours: its link is the original result, which stays in the Library. Its row is removed
  // through the same queue as saves, under the row's own account, so a re-save at the same moment keeps the user's
  // order, and a failed delete stays hidden and is retried when Content opens.
  if (data.source === 'saved') {
    const ownerId = data.uploaded_by || savedOwner();
    if (ownerId) await withinSyncWait(queueRemoval(ownerId, new Set([data.url])));
    notify();
    return;
  }
  if (data.storage_path) {
    // Signed-in users' files are deleted on the server (see uploadService.deleteUploadedFiles); never throws.
    const { deleteUploadedFiles } = await import('./uploadService.js');
    await deleteUploadedFiles([data.storage_path]);
  }

  // Delete the metadata record
  const { error: deleteError } = await supabase
    .from('content_library')
    .delete()
    .eq('id', id);

  if (deleteError) {
    console.error('Failed to delete from content library:', deleteError);
    throw deleteError;
  }
}
