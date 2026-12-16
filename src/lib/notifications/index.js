/**
 * Notification system entry point. `initNotifications()` is called once by the app shell (Header); every other module
 * raises events through the exported `notify()`, which is a safe no-op until then (and for signed-out visitors it only
 * shows the local toast). See docs/notifications.md.
 */
import { createNotificationStore } from './store.js';
import { createNotifier } from './bus.js';
import { createCrossTab } from './crossTab.js';
import { createOfflineQueue } from './offlineQueue.js';
import { createSound } from './sound.js';
import { setBadge } from './badge.js';
import { loadDevicePrefs, saveDevicePrefs } from './prefs.js';

let instance = null;
const LAST_USER = 'sv_notify_last_user';

// Same-site link navigation through the app's own link handling (no full page load where the router can avoid it).
function openLink(url, doc = globalThis.document) {
  try { const a = doc.createElement('a'); a.href = url; doc.body.appendChild(a); a.click(); a.remove(); } catch { /* ignore */ }
}

export function initNotifications({ getClient, getUserId, showToast = null, dismissToast = null, navigate = null, env = globalThis, queue = null, kv = null, crossTab = undefined, viewing = () => false } = {}) {
  if (instance) return instance;
  let prefs = loadDevicePrefs(env.localStorage);
  // Ask the browser to wake the service worker when connectivity returns (Background Sync); unsupported browsers replay on reconnect / focus.
  const registerSync = () => { try { env.navigator?.serviceWorker?.ready?.then((reg) => reg?.sync?.register?.('sv-notify-sync')).catch?.(() => {}); } catch { /* unsupported */ } };
  const qu = queue || createOfflineQueue({ kv, onQueued: registerSync });
  const tabs = crossTab ?? createCrossTab({ env }); // no BroadcastChannel in this browser: the default is a quiet no-op
  const sound = createSound({ env, getPrefs: () => prefs.sound });
  const stopArm = sound.armOnFirstGesture();
  const store = createNotificationStore({
    getClient, getUserId, crossTab: tabs, queue: qu,
    onCount: (n) => { if (prefs.badge !== false) setBadge(n, env); },
  });
  const notifier = createNotifier({ env, getClient, getUserId, showToast, store, crossTab: tabs, sound, queue: qu, getPrefs: () => prefs, navigate, viewing, dismissToast });

  // A different person signing in must never replay or see the previous account's queued changes.
  const checkUser = async () => {
    try {
      const uid = getUserId() || '';
      const prev = env.sessionStorage?.getItem(LAST_USER) || '';
      if (prev && prev !== uid) { await qu.clear(prev); store.setFromBroadcast({ total: 0, byCategory: {} }); setBadge(0, env); }
      if (uid) env.sessionStorage?.setItem(LAST_USER, uid); else env.sessionStorage?.removeItem(LAST_USER);
    } catch { /* storage unavailable */ }
  };
  // The counts never wait on the offline queue: a slow or stuck IndexedDB must not freeze the unread number.
  const resync = async () => {
    await checkUser();
    const counts = store.refresh();
    const replay = store.flush().then((r) => { if (r?.done) return store.refresh(); return null; }).catch(() => null);
    await Promise.all([counts, replay]);
  };
  const onOnline = () => { resync(); };
  const onFocus = () => { resync(); };
  env.addEventListener?.('online', onOnline);
  env.addEventListener?.('focus', onFocus);
  const offTab = tabs.onMessage((m) => {
    if (m?.t === 'prefs') prefs = loadDevicePrefs(env.localStorage);
    else if (['read', 'unread', 'archive', 'restore', 'delete', 'read-all', 'delete-all'].includes(m?.t)) store.refresh();
  });
  // Where the browser supports it, the service worker asks open tabs to replay the queue (Background Sync).
  env.navigator?.serviceWorker?.addEventListener?.('message', (e) => {
    const d = e?.data;
    if (d?.type === 'sv-sync') resync();
    else if (d?.type === 'sv-open-url' && typeof d.url === 'string' && /^\/[^/\\]/.test(d.url)) openLink(d.url, env.document); // a notification click on an open tab
  });
  // Periodic Background Sync is a progressive enhancement for installed apps: counts refresh now and then without the page open.
  try {
    env.navigator?.serviceWorker?.ready?.then(async (reg) => {
      if (!reg?.periodicSync?.register) return;
      const st = await env.navigator.permissions?.query?.({ name: 'periodic-background-sync' });
      if (st?.state === 'granted') await reg.periodicSync.register('sv-notify-refresh', { minInterval: 12 * 60 * 60 * 1000 });
    }).catch?.(() => {});
  } catch { /* unsupported */ }
  resync();

  instance = {
    notify: notifier.notify, isShownHere: notifier.isShownHere, store, sound, crossTab: tabs, queue: qu,
    getPrefs: () => prefs,
    setPrefs(next) { prefs = saveDevicePrefs({ ...prefs, ...next, sound: { ...prefs.sound, ...(next?.sound || {}) } }, env.localStorage); tabs.post({ t: 'prefs' }); if (prefs.badge === false) setBadge(0, env); else setBadge(store.total, env); return prefs; },
    resync,
    destroy() { stopArm(); offTab(); env.removeEventListener?.('online', onOnline); env.removeEventListener?.('focus', onFocus); tabs.close(); store.destroy(); instance = null; },
  };
  return instance;
}

export const getNotifications = () => instance;
/** Raise a notification from anywhere. Returns null before init or for an invalid event. Never throws. */
export function notify(evt) { try { return instance ? instance.notify(evt) : null; } catch { return null; } }
