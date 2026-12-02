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

export function initNotifications({ getClient, getUserId, showToast = null, navigate = null, env = globalThis, queue = null, crossTab = undefined, viewing = () => false } = {}) {
  if (instance) return instance;
  let prefs = loadDevicePrefs(env.localStorage);
  const qu = queue || createOfflineQueue();
  const tabs = crossTab === undefined ? createCrossTab({ env }) : crossTab;
  const sound = createSound({ env, getPrefs: () => prefs.sound });
  const stopArm = sound.armOnFirstGesture();
  const store = createNotificationStore({
    getClient, getUserId, crossTab: tabs, queue: qu,
    onCount: (n) => { if (prefs.badge !== false) setBadge(n, env); },
  });
  const notifier = createNotifier({ env, getClient, getUserId, showToast, store, crossTab: tabs, sound, queue: qu, getPrefs: () => prefs, navigate, viewing });

  // A different person signing in must never replay or see the previous account's queued changes.
  const checkUser = async () => {
    try {
      const uid = getUserId() || '';
      const prev = env.sessionStorage?.getItem(LAST_USER) || '';
      if (prev && prev !== uid) { await qu.clear(prev); store.setFromBroadcast({ total: 0, byCategory: {} }); setBadge(0, env); }
      if (uid) env.sessionStorage?.setItem(LAST_USER, uid); else env.sessionStorage?.removeItem(LAST_USER);
    } catch { /* storage unavailable */ }
  };
  const resync = async () => { await checkUser(); const r = await store.flush().catch(() => null); if (!r || !r.left) await store.refresh(); };
  const onOnline = () => { resync(); };
  const onFocus = () => { resync(); };
  env.addEventListener?.('online', onOnline);
  env.addEventListener?.('focus', onFocus);
  const offTab = tabs.onMessage((m) => {
    if (m?.t === 'prefs') prefs = loadDevicePrefs(env.localStorage);
    else if (['read', 'unread', 'archive', 'restore', 'delete', 'read-all', 'delete-all'].includes(m?.t)) store.refresh();
  });
  // Where the browser supports it, the service worker asks open tabs to replay the queue (Background Sync).
  env.navigator?.serviceWorker?.addEventListener?.('message', (e) => { if (e?.data?.type === 'sv-sync') resync(); });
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
