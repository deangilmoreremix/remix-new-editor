// src/lib/outreach/vision/scan.js
//
// Reads a recording a few frames a second and runs the chosen models on each frame, on the user's device. One pass
// feeds every check (face, hands, posture, tracking), so the video is read once however many cards ask. The reading and
// the models are passed in (`grab`, `detect`), so the loop is tested without a browser; `scanVideo` wires the real ones.
import { videoGrabber } from '../faceFrame.js';
import { vision as defaultVision } from './loader.js';
import { faceReport } from '../faceCoach.js';
import { handReport } from '../handCoach.js';
import { poseReport } from '../poseCoach.js';
import { trackFromFrames } from '../reframe.js';

const round = (v, n = 1000) => Math.round(v * n) / n;
const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

/** Frames a second, and the most frames in one scan (a longer recording is spread thinner). */
export const SCAN_FPS = 6;
export const SCAN_MAX_FRAMES = 150;

/** What each card needs. `hands` uses the gesture model's hand points. */
export const KIND_MODEL = { face: 'face', hands: 'gesture', pose: 'pose' };
export const modelsFor = (kinds) => [...new Set((kinds || []).map((k) => KIND_MODEL[k]).filter(Boolean))];

/** Times to read: even steps over the recording, the very start and end left out (often a hand on the button). */
export function scanTimes(duration, { fps = SCAN_FPS, maxFrames = SCAN_MAX_FRAMES } = {}) {
  const d = Number(duration);
  if (!(d > 0)) return [];
  const from = Math.min(0.2, d * 0.05); const to = Math.max(from, d - Math.min(0.2, d * 0.05));
  const span = to - from;
  const n = Math.max(1, Math.min(maxFrames, Math.floor(span * fps) + 1));
  return Array.from({ length: n }, (_, i) => round(n === 1 ? from + span / 2 : from + (span * i) / (n - 1), 100));
}

/**
 * Read frames and run the detectors on each.
 * @param {object} o
 * @param {number[]} o.times
 * @param {(t:number)=>Promise<any|null>} o.grab
 * @param {{ face?:(f:any)=>Promise<any[]>, hands?:(f:any)=>Promise<any[]>, pose?:(f:any)=>Promise<any[]> }} o.detect
 * @param {(p:{done:number,total:number,message:string})=>void} [o.onProgress]
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{ frames:{t:number,faces:any[],hands:any[],poses:any[]}[], failed:number }>}
 */
export async function scanFrames({ times = [], grab, detect = {}, onProgress, signal } = {}) {
  const frames = []; let failed = 0;
  for (let i = 0; i < times.length; i += 1) {
    if (signal?.aborted) throw abortError();
    const t = times[i];
    const out = { t, faces: [], hands: [], poses: [] };
    try {
      const frame = await grab(t);
      if (!frame) failed += 1;
      else {
        if (detect.face) out.faces = (await detect.face(frame)) || [];
        if (detect.hands) out.hands = (await detect.hands(frame)) || [];
        if (detect.pose) out.poses = (await detect.pose(frame)) || [];
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      failed += 1; // one unreadable frame is one frame, not the whole check
    }
    frames.push(out);
    onProgress?.({ done: i + 1, total: times.length, message: `Checking your video… ${i + 1} of ${times.length} frames` });
    // Let the page breathe between frames so the studio stays usable.
    if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
  }
  return { frames, failed };
}

/** The detectors over the shared loader. */
export function modelDetectors(kinds, { vision = defaultVision, signal } = {}) {
  const want = new Set(kinds);
  return {
    ...(want.has('face') ? { face: async (f) => (await vision.run('face', f, { signal })).faces } : {}),
    ...(want.has('hands') ? { hands: async (f) => (await vision.run('gesture', f, { signal })).hands } : {}),
    ...(want.has('pose') ? { pose: async (f) => (await vision.run('pose', f, { signal })).poses } : {}),
  };
}

/** Every report from one scan. A kind that was not scanned has no report. */
export function reportsFrom(frames, { width, height, duration, kinds = ['face', 'hands', 'pose'], limits = {} } = {}) {
  const want = new Set(kinds);
  return {
    width, height, duration,
    ...(want.has('face') ? { face: faceReport(frames, { width, height, limits: limits.face }), track: trackFromFrames(frames) } : {}),
    ...(want.has('hands') ? { hands: handReport(frames, { width, height, duration, limits: limits.hands }) } : {}),
    ...(want.has('pose') ? { pose: poseReport(frames, { width, height, limits: limits.pose }) } : {}),
  };
}

/**
 * Scan a recording and report. Models are downloaded on first use (the caller asks first, see `consent.js`).
 * @param {string} url
 * @param {{ kinds?:string[], duration?:number, fps?:number, maxFrames?:number, signal?:AbortSignal, onProgress?:Function, grabber?:Function, vision?:any, limits?:object }} [o]
 */
export async function scanVideo(url, { kinds = ['face', 'hands', 'pose'], duration, fps = SCAN_FPS, maxFrames = SCAN_MAX_FRAMES, signal, onProgress, grabber = videoGrabber, vision = defaultVision, limits, detect } = {}) {
  const g = grabber(url);
  try {
    const size = await g.size?.();
    const dur = Number(duration) > 0 ? Number(duration) : size?.duration;
    const times = scanTimes(dur, { fps, maxFrames });
    if (!times.length) throw new Error('This recording has no length to check.');
    if (!detect) await vision.prepare(modelsFor(kinds), { signal, onProgress: (p) => onProgress?.({ ...p, done: 0, total: times.length }) });
    const { frames, failed } = await scanFrames({ times, grab: (t) => g.grab(t), detect: detect || modelDetectors(kinds, { vision, signal }), onProgress, signal });
    const width = size?.width || 1; const height = size?.height || 1;
    return { frames, failed, step: times.length > 1 ? round((times[times.length - 1] - times[0]) / (times.length - 1), 1000) : 0, ...reportsFrom(frames, { width, height, duration: dur, kinds, limits }) };
  } finally { g.close?.(); }
}
