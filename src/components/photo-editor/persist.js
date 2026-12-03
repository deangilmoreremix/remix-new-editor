/** IndexedDB autosave of the last project (every call is wrapped; failures are silent). */
const DB = 'smartvid-photo-editor';
const STORE = 'projects';

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
}

export async function saveAutosave(json, key = 'last') {
  try { await tx('readwrite', (s) => s.put({ json, savedAt: Date.now() }, key)); return true; } catch { return false; }
}
export async function loadAutosave(key = 'last') {
  try { return (await tx('readonly', (s) => s.get(key))) || null; } catch { return null; }
}
export async function clearAutosave(key = 'last') {
  try { await tx('readwrite', (s) => s.delete(key)); return true; } catch { return false; }
}
