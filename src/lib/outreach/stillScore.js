// src/lib/outreach/stillScore.js
//
// VO-09: which frame of the first seconds of the recording makes the best held still: a face is there, the mouth is closed and the eyes are
// open. Pure scoring over the face model's blendshapes (jawOpen, mouthClose, eyeBlinkLeft/Right, as read by vision/mainFace.js); the
// reading itself is in greetingCoverRun.js. Nothing here touches pixels.

export const STILL_SCAN_SECONDS = 2.5; // how much of the start is looked at
export const STILL_SCAN_FPS = 4;
const MAX_OPEN = 0.25; // a mouth opened more than this is never chosen
const MAX_BLINK = 0.5; // an eye closed more than this is never chosen

const num = (v) => (Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** The blendshape scores of a reading as { name: score } (the shape faceFromReading gives, or the raw categories list). */
export function blendOf(face) {
  const b = face?.blend ?? face?.blendshapes;
  if (!b) return null;
  if (Array.isArray(b) || Array.isArray(b?.categories)) { const o = {}; for (const c of (Array.isArray(b) ? b : b.categories)) if (c?.categoryName) o[c.categoryName] = c.score; return o; }
  return typeof b === 'object' ? b : null;
}

/**
 * How good one face is as the held still, 0..1, or null when it must not be chosen (no face, mouth open, eye shut).
 * mouthClose is the lips sealing while the jaw is open, so the real opening is jawOpen minus mouthClose.
 */
export function scoreStill(face) {
  const b = blendOf(face);
  if (!b || (b.jawOpen === undefined && b.eyeBlinkLeft === undefined && b.eyeBlinkRight === undefined)) return null; // no face, or nothing measured: never a guess
  const open = clamp01(num(b.jawOpen) - num(b.mouthClose));
  const blink = Math.max(num(b.eyeBlinkLeft), num(b.eyeBlinkRight));
  if (open > MAX_OPEN || blink > MAX_BLINK) return null;
  return round(0.55 * (1 - open / MAX_OPEN) + 0.45 * (1 - blink / MAX_BLINK));
}

const round = (n) => Math.round(n * 1000) / 1000;

/** The times (seconds) to read: from `from` to `STILL_SCAN_SECONDS` (or the recording's end), a few a second. */
export function stillScanTimes(duration, { from = 0.1, seconds = STILL_SCAN_SECONDS, fps = STILL_SCAN_FPS } = {}) {
  const d = Number(duration);
  const last = Math.min(seconds, d > 0 ? d - 0.1 : seconds);
  if (!(last > from)) return [round(from)];
  const n = Math.floor((last - from) * fps) + 1;
  return Array.from({ length: n }, (_, i) => round(from + i / fps));
}

/**
 * The time of the best frame, or null when no frame qualifies (the caller then keeps the 0.1 s frame exactly as before).
 * @param frames [{ t, faces:[{ blend }] }]  (scanFaces output)
 * A score within 0.02 of the best is a tie: the earlier frame wins, so the still stays close to where the greeting starts.
 */
export function pickStillTime(frames) {
  let best = null;
  for (const f of Array.isArray(frames) ? frames : []) {
    const s = scoreStill(f?.faces?.[0]);
    if (s === null || !Number.isFinite(Number(f.t))) continue;
    if (!best || s > best.s + 0.02) best = { t: Number(f.t), s };
  }
  return best ? { at: round(best.t), score: best.s } : null;
}
