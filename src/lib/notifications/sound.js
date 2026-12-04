/**
 * Notification sounds, generated with the Web Audio API (no audio files to download or license).
 * Browsers block audio until the person has interacted with the page: `unlock()` is wired to the first click/key press,
 * and `play()` quietly does nothing until then. Nothing plays when sounds are off, silent mode is on, or volume is 0.
 */
export const TONES = Object.freeze({
  lead: [[880, 0.1], [1175, 0.16]],
  priority: [[988, 0.1], [988, 0.1], [1318, 0.2]],
  complete: [[660, 0.1], [880, 0.14]],
  error: [[330, 0.2], [247, 0.26]],
  default: [[740, 0.14]],
});

export function createSound({ env = globalThis, getPrefs = () => ({ enabled: true, volume: 0.6, silent: false }) } = {}) {
  let ctx = null;
  const Ctor = () => env?.AudioContext || env?.webkitAudioContext || null;
  const ensure = () => {
    if (ctx) return ctx;
    const C = Ctor();
    if (!C) return null;
    try { ctx = new C(); } catch { ctx = null; }
    return ctx;
  };
  const unlock = () => { try { const c = ensure(); if (c && c.state === 'suspended') c.resume?.(); return !!c && c.state !== 'suspended'; } catch { return false; } };
  const armOnFirstGesture = () => {
    const doc = env?.document; if (!doc?.addEventListener) return () => {};
    const go = () => { unlock(); off(); };
    const off = () => ['pointerdown', 'keydown', 'touchstart'].forEach((e) => doc.removeEventListener(e, go, true));
    ['pointerdown', 'keydown', 'touchstart'].forEach((e) => doc.addEventListener(e, go, true));
    return off;
  };
  /** Plays a kind. `force` is for the "preview" button: it plays even when sounds are switched off, but never in silent mode. */
  function play(kind = 'default', { force = false } = {}) {
    const p = getPrefs() || {};
    if (p.silent || (!p.enabled && !force)) return false;
    const vol = Math.min(1, Math.max(0, Number(p.volume ?? 0.6)));
    if (vol === 0) return false;
    const c = ensure();
    if (!c || c.state === 'suspended') { if (c) c.resume?.(); if (!c || c.state === 'suspended') return false; }
    try {
      let t = c.currentTime;
      for (const [freq, dur] of TONES[kind] || TONES.default) {
        const osc = c.createOscillator(); const gain = c.createGain();
        osc.type = 'sine'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.25), t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain); gain.connect(c.destination);
        osc.start(t); osc.stop(t + dur + 0.02);
        t += dur * 0.9;
      }
      return true;
    } catch { return false; }
  }
  return { play, unlock, armOnFirstGesture, _ctx: () => ctx };
}
