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
 * Options for events raised from shared hooks (studios already show their own result, so these avoid a second message):
 *   awayOnly : present (toast/sound/native) only when the tab is hidden or the person is not on `route`; always recorded.
 *   silent   : record in the notification center only.
 *   replaces : key of a progress toast to close when this event (e.g. a failure) ends that job.
 * A progress toast shows at most one update a second; at progress 1 it shows the final text and closes by itself.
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

/**
 * Titles and messages are shown on lock screens (push) and kept in the notification center, and hooks pass error text through
 * (crawl and provider errors often contain a web address or an e-mail address). Every web address and e-mail address is removed here,
 * once, so no hook can leak one however it builds its text.
 */
const FILE_EXT = /^(?:mp4|avi|mkv|webm|wav|mp3|m4a|aac|ogg|flac|png|jpe?g|gif|webp|avif|svg|bmp|tiff?|json|jsx?|tsx?|mjs|cjs|css|html?|txt|csv|pdf|tar|gz|bz2|7z|rar|srt|vtt|md|xml|yaml|yml|toml|ini|log|exe|heic|heif|woff2?|ttf|otf|py|map|wasm|bin|sql|docx?|xlsx?|pptx?|mpe?g|m4v|opus|wmv|3gp)$/i;
export function scrub(text) {
  return String(text ?? '')
    .replace(/\b(?:https?|ftp):\/\/[^\s<>"')]+/gi, '')
    .replace(/\bwww\.[^\s<>"')]+/gi, '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\b(?:[a-z0-9-]+\.)+([a-z]{2,24})\b(?:\/[^\s<>"')]*)?/gi, (m, tld) => (FILE_EXT.test(tld) ? m : '')) // scheme-less web addresses (any ending), but not file names like clip.webm
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s+([:;,.])/g, '$1').replace(/([:;,])\s*(?=[:;,.]|$)/g, '')
    .replace(/\s+/g, ' ').trim();
}

export function createNotifier({
  env = globalThis, getClient, getUserId = () => '', showToast = null, store = null, crossTab = null, sound = null, queue = null,
  getPrefs = () => ({ toasts: true, desktop: true, vibrate: true, highPriorityOnly: false, sound: {} }),
  navigate = null, viewing = () => false, dedupeWindowMs = 4000, now = () => Date.now(),
  dismissToast = null, progressEveryMs = 1000, finishedToastMs = 4000,
} = {}) {
  const seen = new Map();      // dedupe key -> time it was last presented
  const shownKeys = new Set(); // keys presented in this browser (the live bell skips its own toast for these)
  const toasts = new Map();    // dedupe key -> toast element for progress updates
  const lastProgress = new Map(); // dedupe key -> time of the last shown progress update
  const starting = new Set();     // keys whose FIRST progress toast is being created (so ticks that arrive meanwhile do not create more)
  const ended = new Set();        // keys of jobs that have finished or failed (a late tick must never create a toast that nothing will close)
  const markEnded = (key) => { if (!key) return; ended.add(key); if (ended.size > 300) ended.delete(ended.values().next().value); };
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

  const closeToast = (el) => { try { if (typeof dismissToast === 'function') dismissToast(el); else el?.remove?.(); } catch { /* already gone */ } };

  // The person is "away" when the tab is hidden, or they are on a different page than the one the event is about.
  const isAway = (evt) => {
    if (!visible()) return true;
    if (evt.routeInvalid) return true; // a route we cannot understand: show it rather than lose it
    if (!evt.route) return false;
    const path = String(env?.location?.pathname || '');
    return !(path === evt.route || path.startsWith(`${evt.route}/`));
  };

  function updateToast(el, text) {
    try { const spans = el.querySelectorAll?.('span'); const t = spans?.[spans.length - 1]; if (t) { t.textContent = text; return true; } } catch { /* removed */ }
    return false;
  }

  async function present(evt) {
    const prefs = getPrefs() || {};
    const out = { toast: false, native: false, sound: false, vibrate: false };
    const text = evt.message ? `${evt.title}: ${evt.message}` : evt.title;
    if ((evt.progress != null && evt.progress >= 1) || evt.replaces) { markEnded(evt.replaces || evt.key); markEnded(evt.key); } // synchronous, before any await below

    // 1. Ending or updating a toast that is ALREADY on screen comes first and ignores every filter below (silent, high-priority-only,
    //    "away only"). Otherwise a job that ends while the person has come back to the page, or one that fails silently, would leave
    //    its progress toast stuck on screen for good (a progress toast has no timer of its own).
    if (evt.replaces && toasts.has(evt.replaces)) { closeToast(toasts.get(evt.replaces)); toasts.delete(evt.replaces); lastProgress.delete(evt.replaces); } // this event ends that job
    if (evt.progress != null && toasts.has(evt.key)) {
      const pct = Math.round(Math.min(1, Math.max(0, evt.progress)) * 100);
      const t = now();
      if (evt.progress < 1 && t - (lastProgress.get(evt.key) ?? -Infinity) < progressEveryMs) return out; // at most one visible update a second
      if (updateToast(toasts.get(evt.key), `${text} (${pct}%)`)) {
        lastProgress.set(evt.key, t); out.toast = true;
        if (evt.progress >= 1) { // finished: leave the final text a moment, then close
          const el = toasts.get(evt.key); toasts.delete(evt.key); lastProgress.delete(evt.key);
          setTimeout(() => closeToast(el), finishedToastMs);
          // The tab went to the background while the job ran: nobody sees that toast, so the result must still be announced
          // natively. Carry on through the filters below (the final event is never a tick, so it is presented like any new result).
          if (visible()) return out;
        } else return out;
      }
    }

    // 2. Filters that decide whether to START presenting something new.
    // A suppressed alert is still announced to the other tabs as handled: they would otherwise present the stored copy that arrives live.
    if (evt.silent) { crossTab?.post({ t: 'shown', key: evt.key }); return out; }
    if (prefs.highPriorityOnly && evt.priority !== 'high' && evt.priority !== 'urgent') return out;
    if (evt.awayOnly && !isAway(evt)) { crossTab?.post({ t: 'shown', key: evt.key }); return out; } // the person is watching it happen: the page itself shows the result
    // A running-progress tick is only ever a toast. A desktop alert, sound or vibration for every tick would be one per renderer
    // callback (dozens a second) in a background tab; the final result is what gets announced there.
    if (evt.progress != null && evt.progress < 1 && !visible()) return out;

    // Running-progress ticks can arrive many at once before the first toast exists (the claim below takes a moment). Exactly one of
    // them may create it, and none may create one after the job has ended: a progress toast has no timer, so a stray one never closes.
    const isTick = evt.progress != null && evt.progress < 1;
    if (isTick) {
      if (starting.has(evt.key) || ended.has(evt.key) || toasts.has(evt.key)) return out;
      starting.add(evt.key);
    }
    try {
      if (!(await (crossTab ? crossTab.claim(evt.key) : true))) return out; // another tab presents this one
      if (isTick && (ended.has(evt.key) || toasts.has(evt.key) || !visible())) return out;  // the job ended, another tick won, or the tab went to the background while we waited
      return await showNew(evt, prefs, text, out);
    } finally {
      if (isTick) starting.delete(evt.key);
    }
  }

  async function showNew(evt, prefs, text, out) {
    // A running-progress tick is only ever a toast: no sound or vibration per tick, and nothing at all when toasts are off.
    const tick = evt.progress != null && evt.progress < 1;
    if (tick && (prefs.toasts === false || typeof showToast !== 'function')) return out;
    crossTab?.post({ t: 'shown', key: evt.key });

    if (visible()) {
      if (viewing(evt)) return out; // the person is already looking at what this is about
      if (prefs.toasts !== false && typeof showToast === 'function') {
        const el = showToast(text, evt.toast || TOAST_BY_PRIORITY[evt.priority] || 'info', evt.progress != null ? 0 : undefined);
        if (el && evt.progress != null && evt.progress < 1) { toasts.set(evt.key, el); lastProgress.set(evt.key, now()); } else toasts.delete(evt.key);
        if (el && evt.progress != null && evt.progress >= 1) setTimeout(() => closeToast(el), finishedToastMs);
        out.toast = true;
      }
      const kind = kindFor(evt);
      const catOn = prefs.sound?.categories?.[evt.category];
      if (!tick && catOn !== false && sound) out.sound = sound.play(kind);
      if (!tick && prefs.vibrate !== false) out.vibrate = vibrate(kind, env);
    } else if (prefs.desktop !== false && getPermission(env) === 'granted') {
      out.native = await nativeNotify(evt);
    }
    return out;
  }

  /** Returns { id, shown, persisted } or null when the event is invalid or a duplicate. */
  function notify(raw = {}) {
    try {
      const type = String(raw.type || '');
      const title = clip(scrub(raw.title), 200);
      if (!TYPE_RE.test(type) || !title) return null;
      const category = CAT_RE.test(String(raw.category || '')) ? raw.category : 'system';
      const priority = ['low', 'normal', 'high', 'urgent'].includes(raw.priority) ? raw.priority : 'normal';
      const url = typeof raw.url === 'string' && SAME_SITE.test(raw.url) && raw.url.length <= 500 ? raw.url : null;
      const key = clip(raw.dedupe, 120) || `${type}:${Math.random().toString(36).slice(2, 10)}`;
      const route = typeof raw.route === 'string' && SAME_SITE.test(raw.route) && raw.route.length <= 120 ? raw.route.replace(/\/+$/, '') : null;
      const routeInvalid = raw.route != null && !route;
      const evt = { type, category, priority, title, message: clip(scrub(raw.message), 600), url, key, toast: raw.toast, progress: typeof raw.progress === 'number' ? raw.progress : null,
        awayOnly: raw.awayOnly === true, silent: raw.silent === true, route, routeInvalid, replaces: clip(raw.replaces, 120) || null,
        resourceType: clip(raw.resourceType, 40) || null, resourceId: clip(raw.resourceId, 120) || null, metrics: raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : {} };
      const last = seen.get(key);
      // A running-progress event is never a "duplicate" (the one-a-second throttle limits it) and never marks the key as shown,
      // so the job's final event is always recorded even when it arrives right after the last progress update.
      const isProgress = evt.progress != null && evt.progress < 1;
      if (!isProgress && last !== undefined && now() - last < dedupeWindowMs) return null;
      if (!isProgress) remember(key);
      const shown = present(evt).catch(() => ({}));
      const persisted = raw.persist === false || (evt.progress != null && evt.progress < 1) ? Promise.resolve(false) : persist(evt);
      return { id: key, shown, persisted };
    } catch { return null; }
  }

  return { notify, isShownHere: (key) => shownKeys.has(String(key)), _seen: seen };
}
