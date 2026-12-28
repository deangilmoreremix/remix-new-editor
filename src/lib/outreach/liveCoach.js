// src/lib/outreach/liveCoach.js
//
// The live side of the face and hand checks: watches the camera preview while the person sets up or records, shows
// short hints (face out of the picture, camera too low, head tilted, hand cut off) and feeds the gesture controls.
// All on the user's device; frames are read from the preview and never stored or sent anywhere.
//
// The decisions are pure (`createHintTracker`) so they are tested without a camera. `startLiveLoop` is the thin browser
// part: it runs the models on the preview a few times a second, and stops itself when asked.
import { liveHints, mainFace } from './faceCoach.js';
import { handCutOff } from './handCoach.js';
import { strongestGesture } from './gestureControls.js';

/**
 * Keeps hints from flickering: a hint shows only after it has held for `showAfterMs`, and goes only after it has been
 * gone for `hideAfterMs`.
 */
export function createHintTracker({ showAfterMs = 1500, hideAfterMs = 1200 } = {}) {
  const state = new Map(); // id → { text, since, lastSeen, shown }
  return {
    /** @param {{id:string,text:string}[]} hints  @param {number} now  ms */
    update(hints, now) {
      for (const h of hints) {
        const s = state.get(h.id);
        if (s) { s.text = h.text; s.lastSeen = now; } else state.set(h.id, { text: h.text, since: now, lastSeen: now, shown: false });
      }
      for (const [id, s] of state) {
        if (!hints.some((h) => h.id === id) && now - s.lastSeen >= hideAfterMs) { state.delete(id); continue; }
        if (!s.shown && hints.some((h) => h.id === id) && now - s.since >= showAfterMs) s.shown = true;
      }
      return [...state].filter(([, s]) => s.shown).map(([id, s]) => ({ id, text: s.text }));
    },
    clear() { state.clear(); },
  };
}

/**
 * One reading of the preview → the hints to consider and the gesture the model saw.
 * @param {{ faces:any[], hands:any[] }} reading
 * @param {{ lastFaceAt:number|null, now:number, width?:number, height?:number }} ctx
 */
export function interpret(reading, { lastFaceAt, now, width = 1, height = 1 } = {}) {
  const hasFace = !!mainFace(reading);
  const absentFor = hasFace || lastFaceAt === null ? 0 : (now - lastFaceAt) / 1000;
  const hints = liveHints(reading, { absentFor, width, height });
  if ((reading.hands || []).some((h) => handCutOff(h.pts))) hints.push({ id: 'hand-cut', text: 'A hand is cut off at the edge of the picture.' });
  return { hints, hasFace, gesture: strongestGesture(reading.hands) };
}

/**
 * Run the models on a live preview.
 * @param {object} o
 * @param {HTMLVideoElement | (() => HTMLVideoElement|null)} o.video
 * @param {any} o.vision   the shared loader (`vision/loader.js`)
 * @param {('face'|'gesture')[]} o.kinds
 * @param {(r:{faces:any[],hands:any[],now:number})=>void} o.onReading
 * @param {number} [o.everyMs]  gap between readings (8 a second by default)
 * @param {(err:Error)=>void} [o.onError]
 * @returns {{ stop:()=>void }}
 */
export function startLiveLoop({ video, vision, kinds = ['face', 'gesture'], onReading, onError, everyMs = 125, clock = () => performance.now(), schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id) }) {
  let stopped = false; let timer = null; let lastTs = 0; let busy = false;
  const tick = async () => {
    if (stopped) return;
    timer = null;
    const now = clock();
    try {
      const el = typeof video === 'function' ? video() : video; // a function: the preview element is replaced when the recorder redraws
      if (!busy && el && el.readyState >= 2 && el.videoWidth > 0) {
        busy = true;
        lastTs = Math.max(lastTs + 1, Math.round(now)); // VIDEO mode needs times that only ever go up
        const out = { faces: [], hands: [], now };
        if (kinds.includes('face')) out.faces = (await vision.run('face', el, { mode: 'VIDEO', ts: lastTs })).faces;
        if (kinds.includes('gesture')) out.hands = (await vision.run('gesture', el, { mode: 'VIDEO', ts: lastTs })).hands;
        busy = false;
        if (!stopped) onReading(out);
      }
    } catch (err) {
      busy = false;
      if (!stopped) onError?.(err);
      return; // a model that fails to run is not retried every 125 ms
    }
    if (!stopped) timer = schedule(tick, everyMs);
  };
  timer = schedule(tick, 0);
  return { stop() { stopped = true; if (timer !== null) cancel(timer); } };
}
