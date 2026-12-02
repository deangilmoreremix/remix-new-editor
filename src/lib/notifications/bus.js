/**
 * The one place an app event becomes a notification.
 *
 *   notify({ type: 'studio.video.completed', category: 'video_production', title, message, url, dedupe, priority })
 *
 * Routing (nothing is sent twice):
 *   - recorded on the server through the owner-only `emit_notification` RPC (so it is in the notification center, on every
 *     device, and the existing push / e-mail pipeline sees it). Offline: queued and replayed. persist:false = this tab only.
 *   - page VISIBLE: a toast, an optional sound and vibration. Page HIDDEN: a native notification when the person allowed it
 *     (the service worker's Web Push covers a closed browser; this covers a background tab).
 *   - with several tabs open, one tab shows each event (BroadcastChannel claim).
 *   - the same dedupe key within a few seconds is shown once; an event with `progress` updates its existing toast.
 * A notification problem never throws into the feature that raised it.
 */
import { kindFor } from './categories.js';
import { getPermission } from './permission.js';
import { vibrate } from './vibrate.js';

const TYPE_RE = /^[a-z][a-z0-9_.]{0,63}$/;
const CAT_RE = /^[a-z][a-z0-9_]{0,39}$/;
const SAME_SITE = /^\/[^/\\]/;
const TOAST_BY_PRIORITY = { low: 'info', normal: 'info', high: 'warning', urgent: 'error' };
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function createNotifier({
  env = globalThis, getClient, getUserId = () => '', showToast = null, store = null, crossTab = null, sound = null, queue = null,
  getPrefs = () => ({ toasts: true, desktop: true, vibrate: true, highPriorityOnly: false, sound: {} }),
  navigate = null, viewing = () => false, dedupeWindowMs = 4000, now = () => Date.now(),
} = {}) {
  const seen = new Map();      // dedupe key -> time it was last presented
  const shownKeys = new Set(); // keys presented in this browser (the live bell skips its own toast for these)
  const toasts = new Map();    // dedupe key -> toast element for progress updates
  const visible = () => (env?.document?.visibilityState ?? 'visible') === 'visible';
  const remember = (key) => { seen.set(key, now()); shownKeys.add(key); if (seen.size > 300) { seen.delete(seen.keys().next().value); } if (shownKeys.size > 600) shownKeys.delete(shownKeys.values().next().value); };
  crossTab?.onMessage((m) => { if (m?.t === 'shown' && m.key) shownKeys.add(String(m.key)); });

  async function persist(evt) {
    const uid = getUserId();
    if (!uid) return false;
    const payload = {
      p_type: evt.type, p_category: evt.category, p_title: evt.title, p_summary: evt.message, p_priority: evt.priority,
      p_action_url: evt.url || null, p_resource_type: evt.resourceType || null, p_resource_id: evt.resourceId || null,
      p_metrics: evt.metrics || {}, p_dedupe: evt.key,
    };
    const later = async () => { if (queue) await queue.enqueue(uid, { id: `emit:${evt.key}`, kind: 'emit', payload }); return false; };
    if (env?.navigator?.onLine === false) return later();
    try {
      const client = await getClient();
      const { error } = await client.rpc('emit_notification', payload);
      if (error) { if (/function .*emit_notification|does not exist|not signed in/i.test(String(error.message))) return false; throw new Error(error.message); }
      store?.refresh?.();
      return true;
    } catch { return later(); }
  }

  async function nativeNotify(evt) {
    try {
      const body = { body: evt.message, tag: evt.key, renotify: false, data: { url: evt.url || null, id: evt.key }, icon: '/favicon.ico' };
      const reg = await env?.navigator?.serviceWorker?.getRegistration?.('/sw.js');
      if (reg?.showNotification) { await reg.showNotification(evt.title, body); return true; }
      if (typeof env?.Notification === 'function') {
        const n = new env.Notification(evt.title, body);
        n.onclick = () => { try { env.focus?.(); n.close(); if (evt.url) navigate?.(evt.url); } catch { /* ignore */ } };
        return true;
      }
    } catch { /* not shown */ }
    return false;
  }

  function updateToast(el, text) {
    try { const spans = el.querySelectorAll?.('span'); const t = spans?.[spans.length - 1]; if (t) { t.textContent = text; return true; } } catch { /* removed */ }
    return false;
  }

  async function present(evt) {
    const prefs = getPrefs() || {};
    const out = { toast: false, native: false, sound: false, vibrate: false };
    if (prefs.highPriorityOnly && evt.priority !== 'high' && evt.priority !== 'urgent') return out;
    const text = evt.message ? `${evt.title}: ${evt.message}` : evt.title;

    if (evt.progress != null && toasts.has(evt.key) && updateToast(toasts.get(evt.key), `${text} (${Math.round(Math.min(1, Math.max(0, evt.progress)) * 100)}%)`)) { out.toast = true; return out; }
    if (!(await (crossTab ? crossTab.claim(evt.key) : true))) return out; // another tab presents this one
    crossTab?.post({ t: 'shown', key: evt.key });

    if (visible()) {
      if (viewing(evt)) return out; // the person is already looking at what this is about
      if (prefs.toasts !== false && typeof showToast === 'function') {
        const el = showToast(text, evt.toast || TOAST_BY_PRIORITY[evt.priority] || 'info', evt.progress != null ? 0 : undefined);
        if (el && evt.progress != null) toasts.set(evt.key, el); else toasts.delete(evt.key);
        out.toast = true;
      }
      const kind = kindFor(evt);
      const catOn = prefs.sound?.categories?.[evt.category];
      if (catOn !== false && sound) out.sound = sound.play(kind);
      if (prefs.vibrate !== false) out.vibrate = vibrate(kind, env);
    } else if (prefs.desktop !== false && getPermission(env) === 'granted') {
      out.native = await nativeNotify(evt);
    }
    return out;
  }

  /** Returns { id, shown, persisted } or null when the event is invalid or a duplicate. */
  function notify(raw = {}) {
    try {
      const type = String(raw.type || '');
      const title = clip(raw.title, 200);
      if (!TYPE_RE.test(type) || !title) return null;
      const category = CAT_RE.test(String(raw.category || '')) ? raw.category : 'system';
      const priority = ['low', 'normal', 'high', 'urgent'].includes(raw.priority) ? raw.priority : 'normal';
      const url = typeof raw.url === 'string' && SAME_SITE.test(raw.url) && raw.url.length <= 500 ? raw.url : null;
      const key = clip(raw.dedupe, 120) || `${type}:${Math.random().toString(36).slice(2, 10)}`;
      const evt = { type, category, priority, title, message: clip(raw.message, 600), url, key, toast: raw.toast, progress: typeof raw.progress === 'number' ? raw.progress : null,
        resourceType: clip(raw.resourceType, 40) || null, resourceId: clip(raw.resourceId, 120) || null, metrics: raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : {} };
      const last = seen.get(key);
      const isUpdate = evt.progress != null && toasts.has(key);
      if (!isUpdate && last !== undefined && now() - last < dedupeWindowMs) return null;
      if (!isUpdate) remember(key);
      const shown = present(evt).catch(() => ({}));
      const persisted = raw.persist === false || (evt.progress != null && evt.progress < 1) ? Promise.resolve(false) : persist(evt);
      return { id: key, shown, persisted };
    } catch { return null; }
  }

  return { notify, isShownHere: (key) => shownKeys.has(String(key)), _seen: seen };
}
