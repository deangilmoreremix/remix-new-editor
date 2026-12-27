/**
 * Keeps the owner's saved sections, templates and brand kits (VP-038, VP-039, VP-031) in step with the server copy, so they follow
 * the owner to another device. The browser store stays the working copy and the offline fallback: every call here is best effort,
 * never throws into the UI, and a server that is not set up yet (signed out, route missing, migration not applied) simply leaves
 * everything exactly as it is, on this device.
 *
 *  - mergeLibrary(): pure. Per kind, by item id: the newer save wins (a tie keeps this device's). Two items with the same name
 *    (any case) are one: the newer wins. An item that was on the server at the last sync and is gone now was deleted on another
 *    device and is removed here instead of being sent back. A delete made here that could not be confirmed is remembered (a
 *    tombstone) and retried, so the item does not come back from the server.
 *  - createLibrarySync(): the network side (the `library` action of netlify/functions/landing-pages-server.js: list / save / remove, signed
 *    with the owner's Clerk token) plus the remembered state.
 */
import { LIBRARY_LIMITS, cleanSavedSection, cleanSavedTemplate } from './library.js';
import { KIT_LIMITS, cleanSavedKit } from './brandKits.js';
import { callPagesServer, clerkToken } from '../serverClient.js';

export const KINDS = Object.freeze(['section', 'template', 'brand_kit']);
const LIMIT = { section: LIBRARY_LIMITS.sections, template: LIBRARY_LIMITS.templates, brand_kit: KIT_LIMITS.kits };
/** Answers that mean "the server cannot keep a library for this person right now": signed out, route or table missing. */
const UNAVAILABLE = new Set([401, 403, 404, 501, 503]);

const CLEAN = { section: cleanSavedSection, template: cleanSavedTemplate, brand_kit: cleanSavedKit };
/** What the server sent for one kind, re-checked with the same rules as this browser's own storage: anything unusable is ignored. */
const cleanList = (kind, list) => (Array.isArray(list) ? list : []).map((x) => { try { return CLEAN[kind](x); } catch { return null; } }).filter(Boolean);

const ms = (v) => { const n = typeof v === 'number' ? v : Date.parse(v || ''); return Number.isFinite(n) ? n : 0; };
const nameKey = (it) => String(it?.name || '').trim().toLowerCase();

/** Newest first; the same id once; the same name once; at most the kind's limit. */
function newest(a, b) { return ms(b.savedAt) - ms(a.savedAt); }

/**
 * @param {{ local: Record<string, any[]>, remote: Record<string, any[]>, deleted?: Array<{kind:string,id:string}>, synced?: Record<string, string[]> | null }} input
 * `local` / `remote`: { section: [], template: [], brand_kit: [] }. Returns { merged, toPush, toDelete, deletedElsewhere }, each keyed by kind.
 */
export function mergeLibrary({ local, remote, deleted = [], synced = null }) {
  const merged = {}; const toPush = {}; const toDelete = {}; const deletedElsewhere = {};
  const tomb = new Set(deleted.map((d) => `${d.kind}:${d.id}`));
  for (const kind of KINDS) {
    const L = Array.isArray(local?.[kind]) ? local[kind] : [];
    const R = Array.isArray(remote?.[kind]) ? remote[kind] : [];
    const remoteIds = new Set(R.map((x) => x.id));
    const syncedIds = new Set(synced?.[kind] || []);
    const byId = new Map();
    const push = []; const del = []; const gone = [];
    for (const r of R) {
      if (tomb.has(`${kind}:${r.id}`)) { del.push(r.id); continue; }
      byId.set(r.id, { item: r, side: 'remote' });
    }
    for (const l of L) {
      if (tomb.has(`${kind}:${l.id}`)) continue;
      const have = byId.get(l.id);
      if (!have) {
        // On the server at the last sync, gone now: another device deleted it. Never send it back.
        if (syncedIds.has(l.id) && !remoteIds.has(l.id)) { gone.push(l.id); continue; }
        byId.set(l.id, { item: l, side: 'local' }); push.push(l.id); continue;
      }
      if (ms(l.savedAt) >= ms(have.item.savedAt) && JSON.stringify(l) !== JSON.stringify(have.item)) { byId.set(l.id, { item: l, side: 'local' }); push.push(l.id); }
    }
    // One item per name: the newer save wins; the loser is dropped here and, when it lives on the server, deleted there.
    const byName = new Map();
    for (const [id, e] of byId) {
      const k = nameKey(e.item);
      const other = byName.get(k);
      if (!other) { byName.set(k, id); continue; }
      const o = byId.get(other);
      const keepNew = ms(e.item.savedAt) > ms(o.item.savedAt) || (ms(e.item.savedAt) === ms(o.item.savedAt) && e.side === 'local' && o.side === 'remote');
      const [win, lose] = keepNew ? [id, other] : [other, id];
      byName.set(k, win);
      if (remoteIds.has(lose)) del.push(lose);
      byId.delete(lose);
      const pi = push.indexOf(lose); if (pi >= 0) push.splice(pi, 1);
    }
    const kept = [...byId.values()].map((e) => e.item).sort(newest).slice(0, LIMIT[kind]);
    const keptIds = new Set(kept.map((x) => x.id));
    // anything over the limit is simply not kept on this device; it stays on the server as it was
    merged[kind] = kept;
    toPush[kind] = push.filter((id) => keptIds.has(id)).map((id) => byId.get(id).item);
    toDelete[kind] = [...new Set(del)];
    deletedElsewhere[kind] = gone;
  }
  return { merged, toPush, toDelete, deletedElsewhere };
}

const stateKey = (ownerId) => `vp-library-sync:${String(ownerId || 'anonymous').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'anonymous'}`;

/**
 * @param {{ ownerId: string, storage: any, stores: { library: any, kits: any }, fetchImpl?: typeof fetch, serverUrl?: string, getToken?: () => Promise<string|null> }} opts
 * `stores`: createLibraryStore(...) and createKitStore(...) for this owner.
 */
export function createLibrarySync({ ownerId, storage, stores, fetchImpl, serverUrl, getToken = clerkToken }) {
  const key = stateKey(ownerId);
  const readState = () => {
    try {
      const s = JSON.parse(storage?.getItem(key) || 'null') || {};
      return {
        deleted: (Array.isArray(s.deleted) ? s.deleted : []).filter((d) => d && KINDS.includes(d.kind) && typeof d.id === 'string').slice(-200),
        synced: s.synced && typeof s.synced === 'object' ? Object.fromEntries(KINDS.map((k) => [k, (Array.isArray(s.synced[k]) ? s.synced[k] : []).filter((x) => typeof x === 'string').slice(-300)])) : null,
      };
    } catch { return { deleted: [], synced: null }; }
  };
  const writeState = (s) => { try { storage?.setItem(key, JSON.stringify(s)); } catch { /* storage full or blocked: best effort */ } };

  const localLists = () => ({ section: stores.library.read().sections, template: stores.library.read().templates, brand_kit: stores.kits.read() });
  /** One `library` action. Not signed in / function not reachable / table missing all read as "unavailable": the browser copy keeps working. */
  const call = async (op, payload = {}) => {
    let token = null;
    try { token = await getToken(); } catch { token = null; }
    if (!token) return { ok: false, status: 401 };
    const r = await callPagesServer({ action: 'library', op, ...payload }, { fetchImpl, serverUrl, token });
    if (!r.reachable) return { ok: false, status: 0 }; // function not deployed, library table missing (503) or network down: this browser's copy stays the working copy
    return { ok: r.ok, status: r.status, json: r.ok ? r.body : null };
  };

  /** One pass: read the server's copy, merge, store the merge here, send what is newer here, retry unconfirmed deletes. */
  async function pull() {
    const startedAt = readState();
    const res = await call('list');
    if (!res.ok || !res.json) return { state: UNAVAILABLE.has(res.status) ? 'unavailable' : 'offline', changed: false };
    const remote = { section: cleanList('section', res.json.sections), template: cleanList('template', res.json.templates), brand_kit: cleanList('brand_kit', res.json.kits) };
    const local = localLists();
    const m = mergeLibrary({ local, remote, deleted: startedAt.deleted, synced: startedAt.synced });
    const changed = KINDS.some((k) => JSON.stringify(local[k]) !== JSON.stringify(m.merged[k]));
    if (changed) {
      stores.library.importLibrary({ sections: m.merged.section, templates: m.merged.template });
      stores.kits.importAll(m.merged.brand_kit);
    }
    let failed = false;
    const held = Object.fromEntries(KINDS.map((k) => [k, new Set(remote[k].map((x) => x.id))]));
    const deleted = new Set(startedAt.deleted.map((d) => `${d.kind}:${d.id}`));
    for (const kind of KINDS) {
      for (const item of m.toPush[kind]) {
        const r = await call('save', { kind, item });
        if (r.ok) held[kind].add(item.id); else failed = true;
      }
      for (const id of m.toDelete[kind]) {
        const r = await call('remove', { kind, id });
        if (r.ok || r.status === 404) { held[kind].delete(id); deleted.delete(`${kind}:${id}`); } else failed = true;
      }
    }
    const stillDeleted = startedAt.deleted.filter((d) => deleted.has(`${d.kind}:${d.id}`));
    writeState({ deleted: stillDeleted, synced: Object.fromEntries(KINDS.map((k) => [k, [...held[k]]])) });
    return { state: failed ? 'offline' : 'synced', changed, pushed: KINDS.reduce((n, k) => n + m.toPush[k].length, 0) };
  }

  /** After a local save: send the one item. Never throws; a failed send is caught up by the next pull. */
  async function push(kind, item) {
    if (!KINDS.includes(kind) || !item) return { state: 'offline' };
    const r = await call('save', { kind, item });
    if (r.ok) { const s = readState(); const ids = new Set(s.synced?.[kind] || []); ids.add(item.id); writeState({ deleted: s.deleted.filter((d) => !(d.kind === kind && d.id === item.id)), synced: { ...(s.synced || Object.fromEntries(KINDS.map((k) => [k, []]))), [kind]: [...ids] } }); }
    return { state: r.ok ? 'synced' : UNAVAILABLE.has(r.status) ? 'unavailable' : 'offline' };
  }

  /** After a local delete: remember it first (so it cannot come back), then tell the server. */
  async function remove(kind, id) {
    if (!KINDS.includes(kind) || typeof id !== 'string') return { state: 'offline' };
    const s = readState();
    const deleted = [...s.deleted.filter((d) => !(d.kind === kind && d.id === id)), { kind, id }];
    writeState({ ...s, deleted });
    const r = await call('remove', { kind, id });
    if (r.ok || r.status === 404) {
      const s2 = readState();
      writeState({ deleted: s2.deleted.filter((d) => !(d.kind === kind && d.id === id)), synced: s2.synced ? { ...s2.synced, [kind]: (s2.synced[kind] || []).filter((x) => x !== id) } : null });
      return { state: 'synced' };
    }
    return { state: UNAVAILABLE.has(r.status) ? 'unavailable' : 'offline' };
  }

  return { key, pull, push, remove, readState };
}
