/** Vibration patterns by kind. Silently does nothing where unsupported (desktop, iOS). Returns whether a pattern was started. */
export const PATTERNS = Object.freeze({ lead: [120, 60, 120], priority: [200, 80, 200, 80, 200], complete: [80], error: [300], default: [100] });

export function vibrate(kind = 'default', env = globalThis) {
  try {
    const nav = env?.navigator;
    if (typeof nav?.vibrate !== 'function') return false;
    return nav.vibrate(PATTERNS[kind] || PATTERNS.default) === true;
  } catch { return false; }
}
