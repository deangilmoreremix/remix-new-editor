/**
 * Drafts, autosave, recovery and version history (VP-035, 036, 131).
 *
 * The LIVE page is only ever changed by an explicit Save or Publish. Autosave writes a separate private draft; a
 * restored version also becomes a draft. So a crash, a second tab or an autosave can never change what visitors see.
 */
const clip = (v, n) => String(v ?? '').slice(0, n);
export const MAX_DRAFT_BYTES = 250_000;
export const MAX_VERSIONS = 20;
export const AUTOSAVE_MS = 4000;

/** Compare the revision a draft was based on with the server's current one. */
export function compareRevisions({ baseUpdatedAt, serverUpdatedAt }) {
  const a = Date.parse(baseUpdatedAt || ''); const b = Date.parse(serverUpdatedAt || '');
  if (!Number.isFinite(b)) return 'unknown';
  if (!Number.isFinite(a)) return 'conflict';
  return b > a ? 'conflict' : 'current';
}

/**
 * Tiny state machine for the status line next to Save: idle -> pending -> saving -> saved | error(retry) | conflict.
 * Pure so it can be tested; the editor feeds it events.
 */
export function nextAutosaveState(state, event) {
  const s = state?.status || 'idle';
  switch (event.type) {
    case 'edit': return { status: 'pending', since: event.at, attempts: 0 };
    case 'start': return s === 'pending' || s === 'error' ? { ...state, status: 'saving' } : state;
    case 'saved': return { status: 'saved', at: event.at, attempts: 0 };
    case 'failed': return { status: 'error', attempts: (state?.attempts || 0) + 1, error: clip(event.error, 120) };
    case 'conflict': return { status: 'conflict' };
    case 'discard': return { status: 'idle' };
    default: return state || { status: 'idle' };
  }
}
export const retryDelay = (attempts) => Math.min(60_000, 2000 * 2 ** Math.max(0, attempts - 1));
export const statusText = (state) => ({ idle: '', pending: 'Unsaved changes', saving: 'Saving draft…', saved: 'Draft saved', error: 'Could not save the draft. Retrying…', conflict: 'This page changed somewhere else' }[state?.status || 'idle']);

// ---------------------------------------------------------------------------------------------------------------
// local recovery (survives a crash or closed tab; cleared at sign-out)

export const recoveryKey = (userId, pageId) => `vp-draft:${clip(userId, 80)}:${clip(pageId, 40)}`;
export function saveRecovery(storage, { userId, pageId, puck, title, baseUpdatedAt, now = Date.now() }) {
  try {
    const body = JSON.stringify({ v: 1, userId, pageId, puck, title: clip(title, 200), baseUpdatedAt: baseUpdatedAt || '', savedAt: now });
    if (body.length > MAX_DRAFT_BYTES) return false;
    storage.setItem(recoveryKey(userId, pageId), body); return true;
  } catch { return false; }
}
/** Returns the recovered draft only when it belongs to this user and page and differs from what the server has. */
export function loadRecovery(storage, { userId, pageId, serverUpdatedAt, serverPuck }) {
  try {
    const d = JSON.parse(storage.getItem(recoveryKey(userId, pageId)) || 'null');
    if (!d || d.v !== 1 || d.userId !== userId || d.pageId !== pageId || !d.puck) return null;
    if (JSON.stringify(d.puck) === JSON.stringify(serverPuck)) return null;
    const state = compareRevisions({ baseUpdatedAt: d.baseUpdatedAt, serverUpdatedAt });
    return { puck: d.puck, title: d.title, savedAt: d.savedAt, serverIsNewer: state === 'conflict' };
  } catch { return null; }
}
export const clearRecovery = (storage, userId, pageId) => { try { storage.removeItem(recoveryKey(userId, pageId)); } catch { /* ignore */ } };
/** Remove every local draft of this user (call at sign-out). Private page content must not stay in a shared browser. */
export function clearAllRecovery(storage, userId) {
  try { const prefix = `vp-draft:${clip(userId, 80)}:`; Object.keys(storage).filter((k) => k.startsWith('vp-draft:') && (!userId || k.startsWith(prefix))).forEach((k) => storage.removeItem(k)); } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------------------------------------------
// versions

/** What gets stored as a version: the Puck data only (no contacts, no secrets), bounded. */
export function makeVersion({ puck, title, label = '', now = Date.now() }) {
  const body = JSON.stringify(puck ?? null);
  if (!puck || body.length > MAX_DRAFT_BYTES) return null;
  return { title: clip(title, 200), label: clip(label, 60), puck, at: new Date(now).toISOString() };
}
/** Keep the newest `max`. Pure so the server and the tests agree. */
export const pruneVersions = (versions, max = MAX_VERSIONS) => [...(versions || [])].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, max);
/** Skip a version identical to the newest one. */
export const isNewVersion = (versions, puck) => !versions?.length || JSON.stringify(versions[0].puck) !== JSON.stringify(puck);
