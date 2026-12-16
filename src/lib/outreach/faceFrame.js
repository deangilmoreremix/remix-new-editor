// src/lib/outreach/faceFrame.js
//
// Two free, in-browser checks that use the face model the app already loads (MediaPipe Face Landmarker,
// Apache-2.0, `freeImageEdit/ai/faceLandmarker.js`; downloaded once, then cached by the browser, nothing uploaded):
//
//  - Face-aware framing (requirement 5): where the face sits in the recording, so a tall or square shape keeps it
//    in the picture instead of cutting through the middle.
//  - Eye-contact coaching (requirement 6): how often the presenter looks toward the camera, as a guide for the next take.
//
// Both are estimates from a handful of frames. They say so, and say "not sure" when the face is hard to see
// (the model is not meant for faces turned well away, tilted far, or mostly hidden).
//
// The maths here is pure; the video and the model are passed in (`grab`, `detect`), so it is tested without a browser.

const round = (v, n = 1000) => Math.round(v * n) / n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

/** Frames looked at, spread over the recording. */
export const SAMPLE_COUNT = 12;
/** Fewer faces found than this and the answer is "not sure". */
export const MIN_FACES = 3;
/** The face must be found in at least this share of the frames to frame on it. */
export const MIN_FACE_SHARE = 0.4;
/** Frames larger than this are drawn smaller first (the model does not need more). */
export const MAX_SIDE = 640;

// ---- Face landmarks (MediaPipe Face Mesh with irises: 478 points) ----
const IRIS = { right: 468, left: 473 };
const EYE = {
  right: { a: 33, b: 133, up: 159, down: 145 },
  left: { a: 263, b: 362, up: 386, down: 374 },
};
const NOSE = 1;
const CHEEK = { a: 234, b: 454 };

/** Bounding box of one face in 0..1 (landmarks are normalised). */
export function faceBox(points = []) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, area: (x1 - x0) * (y1 - y0) };
}

const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Where the face sits across the sampled frames: the middle of the face, as a share of the picture (0..1),
 * the median over the frames it was found in (one odd frame cannot drag it).
 * @param {({x:number,y:number}[]|null)[]} perFrame  landmarks of the main face per frame, or null when none was found
 * @returns {{ x:number, y:number, found:number, total:number, share:number } | null}  null when it was found too rarely
 */
export function faceFocal(perFrame = []) {
  const total = perFrame.length;
  const boxes = perFrame.map((pts) => (pts ? faceBox(pts) : null)).filter(Boolean);
  if (boxes.length < MIN_FACES || !total || boxes.length / total < MIN_FACE_SHARE) return null;
  return { x: round(median(boxes.map((b) => b.cx))), y: round(median(boxes.map((b) => b.cy))), found: boxes.length, total, share: round(boxes.length / total, 100) };
}

/** The scale that makes a picture shown whole ("contain") inside a frame of another shape fill that frame. */
export const fillScale = (srcAspect, dstAspect) => Math.max(srcAspect / dstAspect, dstAspect / srcAspect);

/**
 * The clip transform that crops to a frame of another shape with the face in the middle, as far as the picture reaches.
 *
 * The composition's video layer can only fill the frame in the middle ("cover"), so the crop is built from what it
 * can do: show the whole picture inside the frame ("contain"), scale it up until it fills the frame (the longer side
 * then overflows and is clipped by the frame), and move it. The overflow is what can be moved, and nothing is moved
 * past it, so no empty edge ever shows. `x`/`y` are percent of the frame, like `transform.x/y`.
 * @param {{x:number,y:number}} focal   0..1 position of the face in the recording
 * @param {{ srcAspect:number, dstAspect:number, zoom?:number, flipH?:boolean, flipV?:boolean }} o
 * @returns {{ x:number, y:number, scale:number }}
 */
export function framingOffset(focal, { srcAspect, dstAspect, zoom = 1, flipH = false, flipV = false } = {}) {
  const z = Math.max(1, Number(zoom) || 1);
  if (!focal || !(srcAspect > 0) || !(dstAspect > 0)) return { x: 0, y: 0, scale: z };
  // Scale that makes the contained picture fill the frame (one of the two ratios is 1 or more, the other 1 or less).
  const scale = fillScale(srcAspect, dstAspect) * z;
  // The picture as a share of the frame's width and height once scaled.
  const coverW = Math.max(1, srcAspect / dstAspect) * z;
  const coverH = Math.max(1, dstAspect / srcAspect) * z;
  // A flipped picture shows the face on the other side.
  const fx = flipH ? 1 - focal.x : focal.x;
  const fy = flipV ? 1 - focal.y : focal.y;
  const maxX = (coverW - 1) / 2;
  const maxY = (coverH - 1) / 2;
  // `|| 0` turns a negative zero (a face exactly in the middle) into a plain 0.
  return {
    x: round(clamp(-(fx - 0.5) * coverW, -maxX, maxX) * 100, 100) || 0,
    y: round(clamp(-(fy - 0.5) * coverH, -maxY, maxY) * 100, 100) || 0,
    scale: round(scale, 1000),
  };
}

// ---- Eye contact ----

/**
 * Is this face looking toward the camera? A guide from the irises inside the eyes plus how far the head is turned.
 * Returns null when the landmarks have no irises (an older model) so it is never a guess.
 * @param {{x:number,y:number}[]} p  478 normalised landmarks of one face
 * @returns {{ looking:boolean, gaze:number, turn:number } | null}
 */
export function gazeOf(p) {
  const v = gazeVector(p);
  if (!v) return null;
  const looking = Math.abs(v.gaze) <= 0.14 && Math.abs(v.turn) <= 0.12 && Math.abs(v.down) <= 0.22;
  return { looking, gaze: round(v.gaze), turn: round(v.turn) };
}

/**
 * Where the eyes and the head point, in the picture (not mirrored). All three are 0 for "straight at the camera":
 *  - `gaze`  irises inside the eyes: positive = toward the right of the picture
 *  - `turn`  the head: positive = the nose is toward the right of the picture
 *  - `down`  irises inside the eyes: positive = lower
 * @param {{x:number,y:number}[]} p  478 normalised landmarks of one face
 * @returns {{ gaze:number, turn:number, down:number } | null}  null without irises, so it is never a guess
 */
export function gazeVector(p) {
  if (!Array.isArray(p) || p.length < 478) return null;
  const ratio = (eye, iris) => {
    const a = p[eye.a]; const b = p[eye.b]; const c = p[iris]; const up = p[eye.up]; const down = p[eye.down];
    if (!a || !b || !c || !up || !down) return null;
    const w = Math.abs(b.x - a.x); const h = Math.abs(down.y - up.y);
    if (w < 1e-6 || h < 1e-6) return null;
    return { h: (c.x - Math.min(a.x, b.x)) / w, v: (c.y - up.y) / (down.y - up.y) };
  };
  const r = ratio(EYE.right, IRIS.right); const l = ratio(EYE.left, IRIS.left);
  if (!r || !l) return null;
  const n = p[NOSE]; const ca = p[CHEEK.a]; const cb = p[CHEEK.b];
  if (!n || !ca || !cb || Math.abs(cb.x - ca.x) < 1e-6) return null;
  return {
    turn: (n.x - ca.x) / (cb.x - ca.x) - 0.5, // 0 = facing the camera
    gaze: ((r.h + l.h) / 2) - 0.5, // 0 = irises centred in the eyes
    down: ((r.v + l.v) / 2) - 0.5,
  };
}

/**
 * Turn the per-frame answers into a short summary the presenter can use.
 * @param {{ t:number, face:{x:number,y:number}[]|null }[]} frames  time (seconds) and the main face found there
 * @returns {{ state:'unsure'|'good'|'ok'|'low', seen:number, total:number, looking:number, percent:number|null, away:{start:number,end:number}[], notes:string[] }}
 */
export function eyeContactSummary(frames = []) {
  const total = frames.length;
  const rated = frames.map((f) => ({ t: f.t, g: f.face ? gazeOf(f.face) : null })).filter((f) => f.g);
  const seen = rated.length;
  const base = { seen, total, looking: 0, percent: null, away: [] };
  if (seen < MIN_FACES || seen / Math.max(1, total) < MIN_FACE_SHARE) {
    return { ...base, state: 'unsure', notes: ['Not sure: your face and eyes were not clear in enough of the video. Face the light, keep your head up and your eyes visible, and try again.'] };
  }
  const looking = rated.filter((f) => f.g.looking).length;
  const percent = Math.round((looking / seen) * 100);
  // Stretches where the presenter looked away in a row (time of the first to the last such frame).
  const away = [];
  let run = null;
  for (const f of rated) {
    if (f.g.looking) { if (run) { away.push(run); run = null; } continue; }
    run = run ? { ...run, end: round(f.t, 10) } : { start: round(f.t, 10), end: round(f.t, 10) };
  }
  if (run) away.push(run);
  const state = percent >= 70 ? 'good' : percent >= 40 ? 'ok' : 'low';
  const notes = [
    state === 'good' ? `You looked toward the camera in about ${percent}% of the frames we checked. That reads as natural eye contact.`
      : state === 'ok' ? `You looked toward the camera in about ${percent}% of the frames we checked. Try looking at the camera lens, not at the screen, while you speak.`
        : `You looked away in most of the frames we checked (toward the camera about ${percent}%). Look at the camera lens, and put your notes just below it.`,
  ];
  if (away.length && state !== 'good') notes.push(`Looked away around ${away.slice(0, 3).map((a) => `${fmt(a.start)}${a.end > a.start ? `–${fmt(a.end)}` : ''}`).join(', ')}.`);
  notes.push(`An estimate from ${seen} frames. Reading a script naturally looks away briefly, which is fine.`);
  return { state, seen, total, looking, percent, away, notes };
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Times to look at: spread over the middle of the recording (the very start and end are often a hand on the button). */
export function sampleTimes(duration, count = SAMPLE_COUNT) {
  const d = Number(duration);
  if (!(d > 0)) return [];
  const n = Math.max(1, Math.min(count, Math.floor(d * 2) || 1));
  const from = d * 0.05; const to = d * 0.95;
  return Array.from({ length: n }, (_, i) => round(n === 1 ? d / 2 : from + ((to - from) * i) / (n - 1), 100));
}

/**
 * Find the main (largest) face at each time.
 * @param {object} o
 * @param {number[]} o.times
 * @param {(t:number)=>Promise<any|null>} o.grab        a frame (canvas/bitmap) at time t, or null when it cannot be read
 * @param {(frame:any)=>Promise<{x:number,y:number}[][]>} o.detect  faces in a frame, normalised 0..1
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{ t:number, face:{x:number,y:number}[]|null }[]>}
 */
export async function findFaces({ times, grab, detect, signal } = {}) {
  const out = [];
  for (const t of times || []) {
    if (signal?.aborted) throw abortError();
    let face = null;
    try {
      const frame = await grab(t);
      if (frame) {
        const faces = (await detect(frame)) || [];
        face = faces.slice().sort((a, b) => (faceBox(b)?.area || 0) - (faceBox(a)?.area || 0))[0] || null;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      face = null; // one unreadable frame is one frame, not the whole check
    }
    out.push({ t, face });
  }
  return out;
}

// ---- The browser parts ----

/** A frame grabber for a video URL: seeks, draws small, and hands back the canvas. Closed with `.close()`. */
export function videoGrabber(url, { doc = globalThis.document } = {}) {
  const video = doc.createElement('video');
  video.muted = true; video.preload = 'auto'; video.playsInline = true; video.crossOrigin = 'anonymous';
  video.src = url;
  const canvas = doc.createElement('canvas');
  const ready = new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('This recording could not be read for the face check.')), { once: true });
  });
  const seek = (t) => new Promise((resolve, reject) => {
    const done = () => { video.removeEventListener('seeked', done); video.removeEventListener('error', fail); resolve(); };
    const fail = () => { video.removeEventListener('seeked', done); video.removeEventListener('error', fail); reject(new Error('seek')); };
    video.addEventListener('seeked', done); video.addEventListener('error', fail);
    video.currentTime = Math.min(Math.max(0, t), Math.max(0, (video.duration || t) - 0.05));
  });
  return {
    async grab(t) {
      await ready;
      await seek(t);
      const w = video.videoWidth; const h = video.videoHeight;
      if (!w || !h) return null;
      const k = Math.min(1, MAX_SIDE / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas;
    },
    size: async () => { await ready; return { width: video.videoWidth, height: video.videoHeight, duration: video.duration }; },
    close() { video.removeAttribute('src'); video.load?.(); },
  };
}

/** The model in the browser, behind the shape `findFaces` wants (normalised landmarks). */
export async function modelDetect(opts = {}) {
  const { detectFaces } = await import('../freeImageEdit/ai/faceLandmarker.js');
  return async (frame) => detectFaces(frame, 1, 1, { signal: opts.signal, onProgress: opts.onProgress });
}

/**
 * Look at the recording and report where the face is and how often it looks toward the camera.
 * One pass serves both checks.
 */
export async function analyseFaces(url, { duration, count = SAMPLE_COUNT, signal, onProgress, grabber = videoGrabber, detect } = {}) {
  const g = grabber(url);
  try {
    const dur = Number(duration) > 0 ? Number(duration) : (await g.size?.())?.duration;
    const times = sampleTimes(dur, count);
    if (!times.length) throw new Error('This recording has no length to check.');
    const det = detect || await modelDetect({ signal, onProgress });
    const frames = await findFaces({ times, grab: (t) => g.grab(t), detect: det, signal });
    return { frames, focal: faceFocal(frames.map((f) => f.face)), eye: eyeContactSummary(frames) };
  } finally { g.close?.(); }
}
