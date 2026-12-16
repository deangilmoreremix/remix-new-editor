// Remembers, in this browser, the layered design behind a saved thumbnail address, so "Edit this thumbnail" reopens the
// editable design and not just the flat picture. Small and best-effort: a full or blocked store only loses the shortcut.
const KEY = 'smartvideo-thumb-projects-v1';
const MAX = 12;
const MAX_BYTES = 600 * 1024;

const read = (storage) => { try { const v = JSON.parse(storage?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

export function rememberThumbProject(url, project, storage = globalThis.localStorage) {
  if (!/^https:\/\//i.test(String(url || '')) || !project || typeof project !== 'object') return false;
  let json; try { json = JSON.stringify(project); } catch { return false; }
  if (json.length > MAX_BYTES) return false;
  const list = read(storage).filter((e) => e.url !== url);
  list.unshift({ url, at: Date.now(), project });
  try { storage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); return true; } catch { return false; }
}

export function thumbProjectFor(url, storage = globalThis.localStorage) {
  return read(storage).find((e) => e.url === url)?.project || null;
}
