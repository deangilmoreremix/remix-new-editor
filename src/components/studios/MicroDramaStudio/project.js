// State of the open step-by-step project: load, edit, save, run actions and follow the running task.
import { showToast } from '../../../lib/loading.js';
import { projects } from '../../../lib/microdrama/api.js';

const POLL_MS = 3000;
const LISTS = ['settings', 'story', 'scenes', 'assets', 'shots'];
const clone = (v) => JSON.parse(JSON.stringify(v));
// Media links are re-signed on every read; that alone must not rebuild the players.
const signature = (p) => JSON.stringify(p, (k, v) => (typeof v === 'string' && v.includes('/media/') ? v.split('?')[0] : k === 'updated' ? undefined : v));
export const newId = () => crypto.randomUUID().replace(/-/g, '');
export const money = (e) => {
  if (!e || e.total === null || e.total === undefined) return 'Cost estimate not available';
  const rest = e.unpriced ? `, plus ${e.unpriced} item${e.unpriced === 1 ? '' : 's'} with no price` : '';
  return `Estimated cost $${Number(e.total).toFixed(2)} for ${e.items} item${e.items === 1 ? '' : 's'}${rest}`;
};

export function createProjectStore({ onRender, onDirty }) {
  let saved = null;
  let timer = null;
  let disposed = false;
  const estimates = new Map();
  const store = {
    draft: null,
    dirty: false,
    sending: false,
    get id() { return saved?.id || null; },
    busy: () => store.sending || !!saved?.task?.running,
    locked: () => store.busy() || store.dirty,

    /** Takes the server's copy. Unsaved edits are only kept while the server's content is unchanged. */
    accept(project) {
      const changed = !saved || signature(saved) !== signature(project);
      if (saved?.id !== project.id || changed) estimates.clear();
      saved = project;
      if (changed || !store.dirty) { store.draft = clone(project); store.dirty = false; }
      if (changed) onRender();
      follow();
    },
    async open(id) {
      store.close();
      try {
        const project = await projects.get(id);
        if (!disposed) store.accept(project);
      } catch (e) { showToast(e.message, 'error'); }
    },
    close() { clearTimeout(timer); saved = null; store.draft = null; store.dirty = false; estimates.clear(); onRender(); },
    async create(settings) {
      store.sending = true; onRender();
      try {
        const project = await projects.create(settings);
        store.sending = false;
        if (!disposed) store.accept(project);
        return true;
      } catch (e) {
        store.sending = false; showToast(e.message, 'error'); onRender();
        return false;
      }
    },
    edit() { store.dirty = true; onDirty(); },
    async save(extra) {
      const changes = { ...extra };
      for (const key of LISTS) if (JSON.stringify(store.draft[key]) !== JSON.stringify(saved[key])) changes[key] = store.draft[key];
      store.sending = true; onRender();
      try {
        const project = await projects.patch(saved.id, changes);
        store.sending = false; store.dirty = false; saved = null;
        if (!disposed) store.accept(project);
      } catch (e) {
        store.sending = false; showToast(e.message, 'error'); onRender();
      }
    },
    discard() { store.draft = clone(saved); store.dirty = false; onRender(); },
    /** One estimate per action and item set, until the project changes. */
    estimate(action, ids) {
      const key = `${action}|${ids?.join() || ''}`;
      if (!estimates.has(key)) estimates.set(key, projects.estimate(saved.id, { action, ids }).catch((e) => { estimates.delete(key); return { total: null, error: e.message }; }));
      return estimates.get(key);
    },
    /** Only ever called from a click. */
    async run(payload) {
      if (store.locked()) return;
      const { id } = saved;
      store.sending = true; onRender();
      try {
        const project = await projects.action(id, payload);
        store.sending = false;
        if (!disposed && saved?.id === id) store.accept(project);
      } catch (e) {
        showToast(e.message, 'error');
        // The server may have started the step before the request failed: look, so it is not paid for twice.
        const project = await projects.get(id).catch(() => null);
        store.sending = false;
        if (project && !disposed && saved?.id === id) store.accept(project);
      }
      onRender();
    },
    dispose() { disposed = true; clearTimeout(timer); },
  };
  function follow() {
    clearTimeout(timer);
    if (disposed || !saved?.task?.running) return;
    const { id } = saved;
    timer = setTimeout(async () => {
      try {
        const project = await projects.get(id);
        if (!disposed && saved?.id === id) store.accept(project);
      } catch (e) {
        if (e.status === 404) { showToast('The server no longer has this project', 'error'); store.close(); return; }
        if (!disposed && saved?.id === id) follow();
      }
    }, POLL_MS);
  }
  return store;
}
