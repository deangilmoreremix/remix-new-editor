// src/lib/apiKeySync.js
//
// Keeps the provider API keys (MuAPI, OpenAI, VideoDB, Pexels, Pixabay) on the signed-in ACCOUNT as well as in this
// browser, so a key entered once is still there after signing in on another browser or device, or when the browser
// forgot the site's storage. A key stays until the person removes it. The server side is
// netlify/functions/user-api-keys.js (AES-GCM at rest, readable only through the person's own Clerk session).
//
// The browser copy remains the working copy (apiKeyManager reads it synchronously, and it keeps working signed
// out or offline). This module only mirrors it:
//   - saving or clearing a key in ANY window goes through apiKeyManager, which calls the remote installed here;
//   - at sign-in, syncKeysWithAccount() reconciles the account and this browser, per provider.
//
// What a browser remembers about the account (localStorage `sv_keys_sync`, kept across sign-out):
//   owner    Clerk user the keys in this browser belong to. A different person signing in on a shared browser never
//            gets (or uploads) the previous person's keys: they are removed from this browser first.
//   synced   providers this browser has exchanged with the account. An account without such a key means it was
//            removed on another device, so it is removed here too; an account without a key that was never exchanged
//            means "entered before accounts existed", so it is uploaded.
//   dirty    saved here but not delivered yet (offline, signed out): uploaded next sign-in, and wins over the account.
//   removed  cleared here but not deleted from the account yet: deleted next sign-in, and never pulled back.
//   rev      per provider, how many times the person saved or cleared it. Shared by every tab, so a sign-in sync can tell
//            that a save or removal was made (in ANY tab) while it was running, even for a provider already marked `dirty`.
// `sv_keys_sync` is shared by every tab, but each tab also holds its own copy of the keys (memory and tab storage), so a
// tab remembers which account ITS copy was reconciled with and re-reads the shared copy when that differs (see reconcile).
import { apiKeyManager, KEY_STORAGE } from './apiKeyManager.js';
import { getClerkSessionToken, getClerkUserId } from './supabase.js';

export const KEYS_ENDPOINT = '/.netlify/functions/user-api-keys';
export const SYNC_STATE_KEY = 'sv_keys_sync';
const PROVIDERS = Object.keys(KEY_STORAGE);
const DEV_PLACEHOLDER = 'dev'; // the local-development stand-in (apiKeyManager.js): never a real key

// ---- state ----------------------------------------------------------------

function loadState() {
  const empty = { owner: '', synced: [], dirty: [], removed: [], rev: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return empty;
    const list = (v) => (Array.isArray(v) ? v.filter((p) => PROVIDERS.includes(p)) : []);
    const rev = {};
    for (const p of PROVIDERS) if (Number.isFinite(raw.rev?.[p])) rev[p] = raw.rev[p];
    return { owner: typeof raw.owner === 'string' ? raw.owner : '', synced: list(raw.synced), dirty: list(raw.dirty), removed: list(raw.removed), rev };
  } catch { return empty; }
}

function saveState(state) {
  try { localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(state)); } catch { /* storage blocked: sync still works this session */ }
}

/** Edit the stored state in one step: `edit` gets Sets and may set `owner`. */
function updateState(edit) {
  const s = loadState();
  const sets = { owner: s.owner, synced: new Set(s.synced), dirty: new Set(s.dirty), removed: new Set(s.removed), rev: { ...s.rev } };
  edit(sets);
  saveState({ owner: sets.owner, synced: [...sets.synced], dirty: [...sets.dirty], removed: [...sets.removed], rev: sets.rev });
}

// ---- server calls -----------------------------------------------------------

async function api(method, { query, body, fetchImpl = fetch } = {}) {
  const token = await getClerkSessionToken();
  if (!token) throw new Error('not_signed_in');
  const url = query ? `${KEYS_ENDPOINT}?${new URLSearchParams(query)}` : KEYS_ENDPOINT;
  const res = await fetchImpl(url, {
    method,
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// Account calls run one after another, so a quick save-then-revert (the "Get ready" key check) reaches the
// server in the order it happened.
let chain = Promise.resolve();
const enqueue = (task) => {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
};

// ---- the remote apiKeyManager mirrors to ------------------------------------

// The account this tab's own copy of the keys was last reconciled with ('' until the first sync).
let tabOwner = '';

// The latest local change (save or removal) per provider in this tab. A request that finishes after a newer change was
// made has not delivered what is on screen, so it must not mark the provider as delivered.
const revision = {};
const bump = (kind) => (revision[kind] = (revision[kind] || 0) + 1);

// A change is recorded only when this browser's keys are the signed-in person's (or nobody's yet). Otherwise they are someone
// else's: recording it would let the next sync act on it for the wrong account. When a person is signed in, the change also
// makes this browser theirs, so a save that cannot reach the account yet is not later taken for the next person's.
function ownsBrowserKeys(uid) {
  if (!uid) return true; // signed out: recorded, and goes up at the next sign-in
  const owner = loadState().owner;
  return !owner || owner === uid;
}

function saveRemote(kind, key) {
  const uid0 = getClerkUserId();
  if (!ownsBrowserKeys(uid0)) return Promise.resolve();
  const mine = bump(kind);
  updateState((s) => { s.dirty.add(kind); s.removed.delete(kind); s.rev[kind] = (s.rev[kind] || 0) + 1; if (uid0) s.owner = uid0; });
  return enqueue(async () => {
    const uid = getClerkUserId();
    if (!uid) return; // signed out: it stays `dirty` and goes up at the next sign-in
    const owner = loadState().owner;
    if (owner && owner !== uid) return; // this browser's keys are someone else's until the sign-in sync has run
    if (revision[kind] !== mine) return; // replaced or removed while waiting: the newer change is queued behind this one
    try {
      await api('PUT', { body: { provider: kind, key } });
      if (revision[kind] !== mine) return; // a newer change was made during the request: it stays `dirty` until delivered
      updateState((s) => { s.dirty.delete(kind); s.synced.add(kind); s.owner = uid; });
      tabOwner = uid;
    } catch { /* stays `dirty`: retried at the next sign-in */ }
  });
}

function removeRemote(kind) {
  const uid0 = getClerkUserId();
  if (!ownsBrowserKeys(uid0)) return Promise.resolve();
  bump(kind);
  updateState((s) => { s.dirty.delete(kind); s.synced.delete(kind); s.removed.add(kind); s.rev[kind] = (s.rev[kind] || 0) + 1; if (uid0) s.owner = uid0; });
  return enqueue(async () => {
    const uid = getClerkUserId();
    if (!uid) return; // stays `removed`: deleted from the account at the next sign-in
    const owner = loadState().owner;
    if (owner && owner !== uid) return; // the keys on screen are someone else's until the sign-in sync has run: not this account's to delete
    try {
      await api('DELETE', { query: { provider: kind } });
      updateState((s) => { s.removed.delete(kind); });
    } catch { /* stays `removed` */ }
  });
}

/** Start mirroring key saves and removals to the account. Call once at app start. */
export function initAccountKeySync() {
  apiKeyManager.setRemote({ save: saveRemote, remove: removeRemote, version: (kind) => loadState().rev[kind] || 0 });
}

// ---- sign-in reconciliation ---------------------------------------------------

let resolveFirstSync;
const firstSync = new Promise((resolve) => { resolveFirstSync = resolve; });
const inflight = new Map();

/**
 * Reconcile this browser with the account for `userId`. Never throws; when the account cannot be read, this browser's keys
 * are left exactly as they are. Resolves { status: 'ok' | 'unavailable' | 'error' }.
 */
export function syncKeysWithAccount(userId) {
  if (!userId) return Promise.resolve({ status: 'unavailable' });
  if (!inflight.has(userId)) {
    const run = enqueue(() => reconcile(userId))
      .catch(() => ({ status: 'error' }))
      .finally(() => { inflight.delete(userId); resolveFirstSync(); });
    inflight.set(userId, run);
  }
  return inflight.get(userId);
}

async function reconcile(userId) {
  // First, before anything is asked of the account: keep this browser from showing or sending another person's keys, even
  // when the account cannot be reached right now.
  const stored = loadState();
  if (stored.owner && stored.owner !== userId) {
    // Keys left in this browser by another account: they are not this person's, so they neither stay nor go up.
    for (const kind of PROVIDERS) await apiKeyManager.applyRemoteKey(kind, null);
    saveState({ owner: userId, synced: [], dirty: [], removed: [], rev: {} });
  } else if (tabOwner !== userId) {
    // `state.owner` is shared by every tab, but each tab also keeps its own copy of the keys (memory and tab storage). If
    // another tab already switched this browser to this account it cleared the previous account's keys from the shared
    // storage and recorded the new owner, which makes the check above pass here while THIS tab still holds the previous
    // account's keys. Read the shared copy again so those keys are never taken for this account's and uploaded to it.
    for (const kind of PROVIDERS) apiKeyManager.dropTabCopy(kind);
  }
  tabOwner = userId;

  const changesBefore = { ...revision };
  const data = await api('GET');
  if (!data.available) return { status: 'unavailable' }; // the server has no encryption secret yet: browser copy only

  const state = loadState();
  const synced = new Set(state.synced);
  const dirty = new Set(state.dirty);
  const removed = new Set(state.removed);
  const unreadable = new Set(data.unreadable || []);

  for (const kind of PROVIDERS) {
    // Saved or cleared since this sync started (in this tab or another)? That change is newer than what was read, and its
    // own request delivers it: leave this provider alone.
    if ((loadState().rev[kind] || 0) !== (state.rev[kind] || 0)) continue;

    // Only a key that was SAVED counts as this browser's: one held for a tab by "Test" is not uploaded until Save is pressed.
    const saved = apiKeyManager.getPersistedKeyFor(kind);
    const mine = saved && saved !== DEV_PLACEHOLDER ? saved : '';
    const remote = data.keys?.[kind] || '';

    // What the person did here (removed, replaced) is retried whatever the account's copy looks like: neither deleting nor
    // replacing a row needs to read it.
    if (removed.has(kind)) {
      try { await api('DELETE', { query: { provider: kind } }); removed.delete(kind); } catch { /* retried next sign-in */ }
      continue; // never pulled back while the deletion is pending
    }
    if (dirty.has(kind) && mine) {
      try { await api('PUT', { body: { provider: kind, key: mine } }); dirty.delete(kind); synced.add(kind); } catch { /* retried next sign-in */ }
      continue;
    }
    if (unreadable.has(kind)) continue; // a stored key that could not be read is "unknown", never "removed"
    if (remote) {
      if (remote !== mine) await apiKeyManager.applyRemoteKey(kind, remote);
      synced.add(kind); dirty.delete(kind);
    } else if (mine && synced.has(kind)) {
      await apiKeyManager.applyRemoteKey(kind, null); // removed on another device
      synced.delete(kind);
    } else if (mine) {
      try { await api('PUT', { body: { provider: kind, key: mine } }); synced.add(kind); } catch { dirty.add(kind); } // entered before accounts
    } else {
      synced.delete(kind);
    }
  }

  // A save or removal can be made while the requests above are running (here or in another tab). What it recorded is newer
  // than what was read at the start, so it must survive: if its request fails, it is still pending at the next sign-in.
  const now = loadState();
  for (const kind of PROVIDERS) {
    const changedHere = (revision[kind] || 0) !== (changesBefore[kind] || 0);
    const changedElsewhere = (now.rev[kind] || 0) !== (state.rev[kind] || 0)
      || ['synced', 'dirty', 'removed'].some((f) => now[f].includes(kind) !== state[f].includes(kind));
    if (!changedHere && !changedElsewhere) continue;
    const keep = (set, list) => { if (list.includes(kind)) set.add(kind); else set.delete(kind); };
    keep(synced, now.synced); keep(dirty, now.dirty); keep(removed, now.removed);
  }
  saveState({ owner: userId, synced: [...synced], dirty: [...dirty], removed: [...removed], rev: now.rev });
  return { status: 'ok' };
}

/**
 * Resolves once the first sign-in sync has finished (so "does this person have keys?" is answered from the account
 * too), at once when nobody is signed in, and after `timeoutMs` at the latest so a slow network never holds anything up.
 */
export function whenAccountKeysSynced(timeoutMs = 3000) {
  try {
    if (window.Clerk?.loaded && !window.Clerk.user) return Promise.resolve();
  } catch { /* no Clerk: wait for the timeout */ }
  return Promise.race([firstSync, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
