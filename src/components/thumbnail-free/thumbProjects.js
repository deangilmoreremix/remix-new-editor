// Remembers, in this browser, the layered design behind a saved thumbnail address, so "Edit this thumbnail" reopens the
// editable design and not just the flat picture. Small and best-effort: a full or blocked store only loses the shortcut.
const KEY = 'smartvideo-thumb-projects-v1';
const MAX = 12;
const MAX_BYTES = 600 * 1024;

const read = (storage) => { try { const v = JSON.parse(storage?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

const short = (v) => String(v ?? '').replace(/[^\w.:-]/g, '').slice(0, 64);

/** `meta` ({ page, field }) says where the thumbnail was used, so a page can list its own earlier thumbnails. */
export function rememberThumbProject(url, project, storage = globalThis.localStorage, meta = null) {
  if (!/^https:\/\//i.test(String(url || '')) || !project || typeof project !== 'object') return false;
  let json; try { json = JSON.stringify(project); } catch { return false; }
  if (json.length > MAX_BYTES) return false;
  const list = read(storage).filter((e) => e.url !== url);
  const m = meta && typeof meta === 'object' ? { page: short(meta.page), field: short(meta.field) } : null;
  list.unshift({ url, at: Date.now(), project, ...(m && (m.page || m.field) ? { meta: m } : {}) });
  try { storage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); return true; } catch { return false; }
}

export function thumbProjectFor(url, storage = globalThis.localStorage) {
  return read(storage).find((e) => e.url === url)?.project || null;
}

/** The earlier thumbnails made for this page (newest first), to restore one. Same browser only: they are kept locally. */
export function thumbHistory(page, { field = '', limit = 6, storage = globalThis.localStorage } = {}) {
  const p = short(page); const f = short(field);
  if (!p) return [];
  return read(storage).filter((e) => e.meta?.page === p && (!f || e.meta?.field === f)).slice(0, limit).map((e) => ({ url: e.url, at: e.at }));
}
