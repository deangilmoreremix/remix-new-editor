/**
 * Notification store: unread counts (total and per category), the list queries and every action (read, unread,
 * archive, delete), with an optimistic update, a broadcast to the other tabs, and the offline queue when the server
 * cannot be reached. Supabase (row security: owners only) is the source of truth; nothing here is trusted for access.
 */
import { CATEGORIES } from './categories.js';

const PAGE = 20;

export function createNotificationStore({ getClient, getUserId = () => '', crossTab = null, queue = null, onCount = () => {}, online = () => globalThis.navigator?.onLine !== false } = {}) {
  let byCategory = {}; let total = 0; let alive = true;
  const listeners = new Set();
  const emit = () => { listeners.forEach((fn) => { try { fn({ total, byCategory }); } catch { /* ignore */ } }); try { onCount(total); } catch { /* ignore */ } };
  const setCounts = (map) => { byCategory = map; total = Object.values(map).reduce((a, b) => a + b, 0); emit(); };

  async function refresh() {
    if (!alive || !getUserId()) { setCounts({}); return total; }
    try {
      const client = await getClient();
      const { data, error } = await client.rpc('owner_unread_by_category');
      if (!error && Array.isArray(data)) { setCounts(Object.fromEntries(data.map((r) => [r.category || 'system', Number(r.unread) || 0]))); return total; }
      // The category function is not applied yet: the total from the original RPC still works.
      const old = await client.rpc('owner_unread_notifications');
      if (!old.error) { byCategory = {}; total = Math.max(0, Number(old.data) || 0); emit(); }
    } catch { /* offline: keep the last numbers */ }
    return total;
  }

  const adjust = (cat, delta) => { // optimistic change of one category's number
    const k = cat || 'system';
    byCategory = { ...byCategory, [k]: Math.max(0, (byCategory[k] || 0) + delta) };
    total = Math.max(0, total + delta); emit();
  };

  /** Run an action on the server; if offline or the call fails with a network error, queue it for later. */
  async function act(kind, ids, rpc, args) {
    const uid = getUserId();
    const op = { id: `${kind}:${(ids || ['all']).slice().sort().join(',')}:${Date.now()}`, kind, ids: ids || null };
    const queueIt = async () => { if (queue && uid) await queue.enqueue(uid, op); return { queued: true }; };
    if (!online()) return queueIt();
    try {
      const client = await getClient();
      const { error } = await client.rpc(rpc, args);
      if (error) throw new Error(error.message || 'failed');
      return { queued: false };
    } catch (e) {
      if (/fetch|network|failed to|load failed|timeout/i.test(String(e?.message))) return queueIt();
      throw e;
    }
  }

  const RPC = {
    read: (ids) => ['mark_notifications_read', { p_ids: ids }],
    unread: (ids) => ['mark_notifications_unread', { p_ids: ids }],
    archive: (ids) => ['archive_notifications', { p_ids: ids, p_archived: true }],
    restore: (ids) => ['archive_notifications', { p_ids: ids, p_archived: false }],
    delete: (ids) => ['delete_notifications', { p_ids: ids }],
  };

  const self = {
    PAGE, categories: CATEGORIES,
    get total() { return total; },
    get byCategory() { return byCategory; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    refresh,

    /** Apply a count change made elsewhere (another tab's broadcast, a Realtime insert). */
    setFromBroadcast(next) { if (next && typeof next.total === 'number') { total = next.total; byCategory = next.byCategory || {}; emit(); } },
    bumpFromInsert(row) { if (!row?.read_at && !row?.archived_at) adjust(row?.category, +1); },

    /** One page, newest first. filters: { category, priority, unread, archived, search, from, to, offset } */
    async list(filters = {}) {
      const client = await getClient();
      let q = client.from('owner_notifications')
        .select('id, type, category, priority, title, summary, suggestion, action_url, resource_type, resource_id, video_id, project_id, metrics, read_at, archived_at, created_at');
      q = filters.archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null);
      if (filters.category && filters.category !== 'all') q = q.eq('category', filters.category);
      if (filters.priority && filters.priority !== 'all') q = q.eq('priority', filters.priority);
      if (filters.unread === true) q = q.is('read_at', null);
      if (filters.unread === false) q = q.not('read_at', 'is', null);
      if (filters.from) q = q.gte('created_at', filters.from);
      if (filters.to) q = q.lte('created_at', filters.to);
      const term = String(filters.search || '').trim().replace(/[%,()]/g, ' ').slice(0, 60);
      if (term) q = q.or(`title.ilike.%${term}%,summary.ilike.%${term}%`);
      const offset = Math.max(0, filters.offset | 0);
      const { data, error } = await q.order('created_at', { ascending: false }).range(offset, offset + PAGE);
      if (error) throw new Error(error.message || 'Could not load notifications');
      const rows = data || [];
      return { rows: rows.slice(0, PAGE), hasMore: rows.length > PAGE };
    },

    async markRead(rows) { return self._apply('read', rows, (r) => !r.read_at, -1); },
    async markUnread(rows) { return self._apply('unread', rows, (r) => !!r.read_at && !r.archived_at, +1); },
    async archive(rows) { return self._apply('archive', rows, (r) => !r.archived_at, 0, (r) => (!r.read_at ? -1 : 0)); },
    async restore(rows) { return self._apply('restore', rows, (r) => !!r.archived_at, 0, (r) => (!r.read_at ? +1 : 0)); },
    async remove(rows) { return self._apply('delete', rows, () => true, 0, (r) => (!r.read_at && !r.archived_at ? -1 : 0)); },

    async _apply(kind, rows, wants, delta, perRow) {
      const list = (rows || []).filter((r) => r?.id && wants(r));
      if (!list.length) return { changed: 0, queued: false };
      const ids = list.map((r) => r.id);
      const [rpc, args] = RPC[kind](ids);
      const stamp = new Date().toISOString();
      for (const r of list) { // optimistic: the caller's rows reflect the change at once
        const d = perRow ? perRow(r) : delta;
        if (d) adjust(r.category, d);
        if (kind === 'read') r.read_at = stamp; else if (kind === 'unread') r.read_at = null;
        else if (kind === 'archive') r.archived_at = stamp; else if (kind === 'restore') r.archived_at = null;
      }
      crossTab?.post({ t: kind, ids });
      try { return { changed: ids.length, ...(await act(kind, ids, rpc, args)) }; } catch (e) { refresh(); throw e; }
    },

    async markAllRead() {
      const before = total;
      byCategory = Object.fromEntries(Object.keys(byCategory).map((k) => [k, 0])); total = 0; emit();
      crossTab?.post({ t: 'read-all' });
      try { return { changed: before, ...(await act('read', null, 'mark_notifications_read', { p_ids: null })) }; } catch (e) { refresh(); throw e; }
    },
    async clearHistory() {
      crossTab?.post({ t: 'delete-all' });
      const r = await act('delete', null, 'delete_notifications', { p_ids: null });
      byCategory = {}; total = 0; emit();
      return r;
    },

    /** Replay what was done offline. Safe to call repeatedly (e.g. on `online` and on page load). */
    async flush() {
      const uid = getUserId();
      if (!queue || !uid || !online()) return { done: 0, left: 0 };
      const client = await getClient();
      const res = await queue.drain(uid, async (op) => {
        if (op.kind === 'emit') {
          const { error } = await client.rpc('emit_notification', op.payload);
          if (error) throw new Error(error.message);
          return;
        }
        const [rpc, args] = RPC[op.kind](op.ids);
        const { error } = await client.rpc(rpc, args);
        if (error) throw new Error(error.message);
      });
      if (res.done) refresh();
      return res;
    },
    destroy() { alive = false; listeners.clear(); },
  };
  return self;
}
