// Video Pages: the server-side (cross-device) half of the version history. The browser keeps its own short history
// (pageDrafts.js); this adds the table landing_page_revisions (supabase/migrations/20261216110000_...) so the same
// versions show up on another device. Everything here is best effort: a missing table, an offline browser or a
// signed-out session never blocks or throws into a save, and the History panel falls back to local versions.
//
// Restoring is NOT done here: a restored version is loaded into the editor like any edit and goes back to the
// server only through the normal updatePage path when the person presses Save.

export const MAX_SERVER_REVISIONS = 50;
// Mirrors the table's own limit (config < 1.5 MB); a bigger snapshot is not sent.
export const MAX_REVISION_BYTES = 1_500_000;
const TABLE = 'landing_page_revisions';

const snapshotOf = ({ title, config }) => JSON.stringify({ title: String(title ?? ''), config });

/** Save one revision. Resolves true when sent, false otherwise (never rejects). The database drops a duplicate of the newest. */
export async function saveServerRevision(client, pageId, ownerId, { title, config }, label = 'Saved') {
  try {
    if (!client || !pageId || !ownerId || !config || typeof config !== 'object') return false;
    if (snapshotOf({ title, config }).length > MAX_REVISION_BYTES) return false;
    const { error } = await client.from(TABLE).insert({
      page_id: pageId,
      clerk_user_id: ownerId,
      title: String(title ?? '').slice(0, 200),
      config,
      label: String(label || 'Saved').slice(0, 40),
    });
    return !error;
  } catch { return false; }
}

/** The page's saved-online revisions, newest first, shaped like the local ones. [] on any failure. */
export async function listServerRevisions(client, pageId, limit = MAX_SERVER_REVISIONS) {
  try {
    if (!client || !pageId) return [];
    const { data, error } = await client.from(TABLE).select('rev, title, config, label, created_at')
      .eq('page_id', pageId).order('created_at', { ascending: false }).limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data.filter((r) => r && r.config && typeof r.config === 'object').map((r) => ({
      at: Date.parse(r.created_at) || 0, label: r.label || 'Saved', title: r.title || '', config: r.config, rev: r.rev, source: 'online',
    }));
  } catch { return []; }
}

/**
 * Merge local and server revisions into one newest-first list. A local version that is identical to an online one
 * is shown once, as online (it is the safer copy). Each entry carries `source`: 'device' or 'online'.
 */
export function mergeRevisions(local = [], server = []) {
  const online = server.map((r) => ({ ...r, source: 'online' }));
  const seen = new Set(online.map(snapshotOf));
  const device = local.filter((r) => !seen.has(snapshotOf(r))).map((r) => ({ ...r, source: 'device' }));
  return [...online, ...device].sort((a, b) => (b.at || 0) - (a.at || 0));
}

export const sourceLabel = (r) => (r.source === 'online' ? 'saved online' : 'this device');
