/**
 * Device-level notification preferences (sound, vibration, desktop notifications, toasts). They belong to THIS browser
 * (a phone may want vibration where a desktop wants sound), so they live in localStorage. Account-level choices
 * (which alerts, push, quiet hours, categories) stay in retarget_preferences on the server.
 */
export const PREFS_KEY = 'sv_notify_device_prefs';

export const DEFAULT_DEVICE_PREFS = Object.freeze({
  toasts: true,
  desktop: true,           // native notification while this tab is in the background (needs browser permission)
  sound: Object.freeze({ enabled: true, volume: 0.6, silent: false, categories: Object.freeze({}) }),
  vibrate: true,
  badge: true,
  highPriorityOnly: false,
});

const clampVol = (v) => Math.min(1, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0.6));

export function normalizeDevicePrefs(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = r.sound && typeof r.sound === 'object' ? r.sound : {};
  const cats = {};
  if (s.categories && typeof s.categories === 'object') for (const [k, v] of Object.entries(s.categories)) if (/^[a-z][a-z0-9_]{0,39}$/.test(k) && typeof v === 'boolean') cats[k] = v;
  const bool = (v, d) => (typeof v === 'boolean' ? v : d);
  const d = DEFAULT_DEVICE_PREFS;
  return {
    toasts: bool(r.toasts, d.toasts), desktop: bool(r.desktop, d.desktop), vibrate: bool(r.vibrate, d.vibrate), badge: bool(r.badge, d.badge),
    highPriorityOnly: bool(r.highPriorityOnly, d.highPriorityOnly),
    sound: { enabled: bool(s.enabled, d.sound.enabled), volume: clampVol(s.volume ?? d.sound.volume), silent: bool(s.silent, d.sound.silent), categories: cats },
  };
}

export function loadDevicePrefs(storage = globalThis.localStorage) {
  try { return normalizeDevicePrefs(JSON.parse(storage.getItem(PREFS_KEY) || 'null')); } catch { return normalizeDevicePrefs(null); }
}

export function saveDevicePrefs(prefs, storage = globalThis.localStorage) {
  const clean = normalizeDevicePrefs(prefs);
  try { storage.setItem(PREFS_KEY, JSON.stringify(clean)); } catch { /* private mode / quota: this session still uses `clean` */ }
  return clean;
}
