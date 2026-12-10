// src/lib/outreach/gestureControls.js
//
// Hand gestures as optional recorder controls (MediaPipe Gesture Recognizer, on the user's device, off by default).
// These mappings are this studio's own choices, not something MediaPipe provides: the model only names the gesture.
//
// A gesture does nothing until it has been held steadily for a moment, and a stop needs a longer hold, so a wave or a
// hand passing in front of the camera cannot end a take. After any action there is a short quiet time. Each action is
// also asked "may you run now?" by the recorder, so a gesture only acts where it makes sense.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Gesture names the model gives (besides "None"). */
export const GESTURES = Object.freeze(['Open_Palm', 'Thumb_Up', 'Thumb_Down', 'Closed_Fist', 'Victory', 'Pointing_Up', 'ILoveYou']);

/** What the person sees for each gesture. */
export const GESTURE_LABEL = Object.freeze({
  Open_Palm: 'Open palm', Thumb_Up: 'Thumbs up', Thumb_Down: 'Thumbs down', Closed_Fist: 'Closed fist',
  Victory: 'Victory sign', Pointing_Up: 'Finger pointing up', ILoveYou: '"I love you" sign',
});

/** What a gesture can do. */
export const ACTIONS = Object.freeze({
  none: 'Nothing',
  pause: 'Pause or resume the recording',
  markGood: 'Mark a good part',
  markEdit: 'Mark a part to edit',
  stop: 'Stop the recording',
  countdown: 'Start the countdown',
  nextLine: 'Move the teleprompter on',
});

/** The default mappings. The "I love you" sign is left for the person to set. */
export const DEFAULT_MAP = Object.freeze({
  Open_Palm: 'pause',
  Thumb_Up: 'markGood',
  Thumb_Down: 'markEdit',
  Closed_Fist: 'stop',
  Victory: 'countdown',
  Pointing_Up: 'nextLine',
  ILoveYou: 'none',
});

export const DEFAULTS = Object.freeze({
  on: false,
  map: DEFAULT_MAP,
  holdMs: 1200,       // hold a gesture this long before it acts
  stopHoldMs: 2200,   // a stop needs longer
  cooldownMs: 2500,   // quiet time after an action
  minScore: 0.7,      // the model must be at least this sure
  graceMs: 350,       // a gap this short in the gesture does not restart the hold
});

/** Settings made safe: known gestures and actions only, times in a sensible range. */
export function normaliseSettings(raw = {}) {
  const map = { ...DEFAULT_MAP };
  for (const g of GESTURES) if (raw?.map && typeof raw.map[g] === 'string' && Object.hasOwn(ACTIONS, raw.map[g])) map[g] = raw.map[g];
  const holdMs = clamp(Number(raw.holdMs) || DEFAULTS.holdMs, 500, 5000);
  return {
    on: raw.on === true,
    map,
    holdMs,
    stopHoldMs: clamp(Number(raw.stopHoldMs) || DEFAULTS.stopHoldMs, Math.max(holdMs, 1000), 8000),
    cooldownMs: clamp(Number(raw.cooldownMs) || DEFAULTS.cooldownMs, 1000, 10000),
    minScore: clamp(Number(raw.minScore) || DEFAULTS.minScore, 0.5, 0.95),
    graceMs: DEFAULTS.graceMs,
  };
}

const KEY = 'outreach-gesture-controls';
export function loadSettings(storage = globalThis.localStorage) {
  try { return normaliseSettings(JSON.parse(storage?.getItem(KEY) || '{}')); } catch { return normaliseSettings({}); }
}
export function saveSettings(settings, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(normaliseSettings(settings))); } catch { /* private window */ }
}

/**
 * The hold-to-confirm state machine.
 * @param {ReturnType<typeof normaliseSettings>} settings
 * @param {{ canRun?: (action:string)=>boolean, onAction?: (e:{action:string,gesture:string})=>void, onProgress?: (p:{gesture:string|null,action:string|null,fraction:number})=>void }} [hooks]
 */
export function createGestureController(settings, { canRun = () => true, onAction, onProgress } = {}) {
  let cfg = normaliseSettings(settings);
  let current = null;      // gesture being held
  let since = 0;           // when the hold began
  let lastSeen = 0;        // last time the held gesture was seen
  let quietUntil = 0;
  let fired = false;       // this hold has already acted: it must be let go before it acts again

  const reset = () => { current = null; fired = false; onProgress?.({ gesture: null, action: null, fraction: 0 }); };

  return {
    configure(next) { cfg = normaliseSettings(next); reset(); },
    reset,
    /**
     * Feed one reading. `name` is the gesture the model named (or null/"None"), `score` how sure it is.
     * @returns {{ action:string, gesture:string } | null}  the action that just ran, if any
     */
    update(name, score, now) {
      if (!cfg.on) return null;
      const g = name && name !== 'None' && score >= cfg.minScore && cfg.map[name] && cfg.map[name] !== 'none' ? name : null;
      if (now < quietUntil) {
        // A gesture held on through the quiet time has to be let go before it can act again.
        if (g) { current = g; fired = true; lastSeen = now; } else if (current && now - lastSeen > cfg.graceMs) reset();
        return null;
      }
      if (!g) {
        if (current && now - lastSeen > cfg.graceMs) reset();
        return null;
      }
      if (g !== current) { current = g; since = now; fired = false; }
      lastSeen = now;
      if (fired) return null;
      const action = cfg.map[g];
      const need = action === 'stop' ? cfg.stopHoldMs : cfg.holdMs;
      const fraction = clamp((now - since) / need, 0, 1);
      onProgress?.({ gesture: g, action, fraction });
      if (fraction < 1) return null;
      fired = true;
      if (!canRun(action)) return null; // held long enough, but this is not the moment for it
      quietUntil = now + cfg.cooldownMs;
      onProgress?.({ gesture: g, action, fraction: 1 });
      const event = { action, gesture: g };
      onAction?.(event);
      return event;
    },
  };
}

/** The strongest gesture among the hands in a reading: `{ name, score }` or null. */
export function strongestGesture(hands = []) {
  let best = null;
  for (const h of hands) if (h?.gesture && (!best || h.gesture.score > best.score)) best = h.gesture;
  return best;
}
