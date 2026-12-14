// src/lib/outreach/faceCoach.js
//
// Free, in-browser coaching from the face model's 478 landmarks, 52 expression scores (blendshapes) and head-pose
// matrix (MediaPipe Face Landmarker, `vision/loader.js`). Pure functions: they take frames that were already read
// (`{ t, faces: [{ pts, blend, matrix }] }`) and say what they show, so they are tested without a browser or a model.
//
// Everything here is an ESTIMATE from a handful of frames and says so. The model is not meant for faces turned well
// away, tilted far, or mostly hidden; those frames count as "face not clear", never as a guess. The thresholds are
// exported so the studio can show and change them; they are reasonable starting points, not calibrated on a study.
import { faceBox, gazeVector, MIN_FACES, MIN_FACE_SHARE } from './faceFrame.js';

const round = (v, n = 1000) => Math.round(v * n) / n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const deg = (r) => (r * 180) / Math.PI;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Starting points. Change them by passing `limits` to `faceReport`. */
export const FACE_LIMITS = Object.freeze({
  smile: 0.4,          // mouth-smile score (0..1) from which a face counts as smiling
  blink: 0.5,          // eye-blink score (0..1) from which the eyes count as closed
  tiltDeg: 10,         // head tilted sideways (roll) beyond this is flagged
  turnDeg: 25,         // head turned (yaw) beyond this is flagged
  nodDeg: 20,          // head tipped up or down (pitch) beyond this is flagged
  minAbsent: 1.0,      // seconds without a face before "your face left the frame"
  edge: 0.02,          // a face this close to the picture's edge counts as cut off
  faceHeight: [0.2, 0.6], // face height as a share of the picture: smaller = far away, larger = very close
  centerY: [0.25, 0.55],  // where the middle of the face sits vertically (0 top, 1 bottom)
  maxBlinkSeconds: 0.7,   // closed for longer than this is eyes shut or looking down, not a blink
  blinkStep: 0.25,        // frames further apart than this cannot count blinks
});

// ---- One face ----

/** The largest face in a frame, or null. */
export function mainFace(frame) {
  const faces = (frame?.faces || []).filter((f) => f?.pts?.length);
  if (!faces.length) return null;
  return faces.slice().sort((a, b) => (faceBox(b.pts)?.area || 0) - (faceBox(a.pts)?.area || 0))[0];
}

/**
 * Head angles in degrees from the 4×4 facial transformation matrix (16 numbers, column by column).
 * yaw = turning left/right, pitch = nodding up/down, roll = tilting sideways. The signs follow the matrix; the
 * studio uses the size of the angle, and words the direction from the landmarks (`gazeVector`), not from these signs.
 * @param {number[]|null} m
 * @returns {{ yaw:number, pitch:number, roll:number } | null}
 */
export function headAngles(m) {
  if (!Array.isArray(m) || m.length < 16 || !m.every(Number.isFinite)) return null;
  // The matrix may carry a scale; take the length of each column out so only the rotation is left.
  const col = (c) => {
    const v = [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]];
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  const [c0, c1, c2] = [col(0), col(1), col(2)];
  const r = (row, c) => [c0, c1, c2][c][row]; // r(row, column)
  const yaw = Math.asin(clamp(-r(2, 0), -1, 1));
  const pitch = Math.atan2(r(2, 1), r(2, 2));
  const roll = Math.atan2(r(1, 0), r(0, 0));
  return { yaw: round(deg(yaw), 10), pitch: round(deg(pitch), 10), roll: round(deg(roll), 10) };
}

/**
 * Sideways tilt from the line between the outer corners of the eyes (landmarks 33 and 263), in degrees.
 * Positive = the right side of the picture is lower. `w`/`h` are the picture's size (the points are 0..1).
 */
export function rollFromLandmarks(pts, w = 1, h = 1) {
  const a = pts?.[33]; const b = pts?.[263];
  if (!a || !b) return null;
  const dx = (b.x - a.x) * w; const dy = (b.y - a.y) * h;
  if (Math.abs(dx) < 1e-9) return null;
  return round(deg(Math.atan2(dy, dx)), 10);
}

export const smileScore = (blend) => (blend && Number.isFinite(blend.mouthSmileLeft) && Number.isFinite(blend.mouthSmileRight) ? (blend.mouthSmileLeft + blend.mouthSmileRight) / 2 : null);
export const blinkScore = (blend) => (blend && Number.isFinite(blend.eyeBlinkLeft) && Number.isFinite(blend.eyeBlinkRight) ? (blend.eyeBlinkLeft + blend.eyeBlinkRight) / 2 : null);

// ---- Blinks ----

/**
 * Count blinks in a series of frames: a short stretch of closed eyes between open ones.
 * Needs frames close together (a blink lasts a fraction of a second); further apart, it says it cannot count.
 * @param {{ t:number, closed:boolean|null }[]} series  `closed` null = face not clear
 */
export function countBlinks(series, limits = FACE_LIMITS) {
  const rated = series.filter((s) => s.closed !== null && s.closed !== undefined);
  if (rated.length < 2) return { count: 0, reliable: false, perMinute: null, closedShare: null, observed: 0 };
  const steps = [];
  for (let i = 1; i < rated.length; i += 1) steps.push(rated[i].t - rated[i - 1].t);
  const step = median(steps);
  const reliable = step <= limits.blinkStep;
  const observed = rated[rated.length - 1].t - rated[0].t + (step || 0);
  let count = 0; let run = null;
  for (const s of rated) {
    if (s.closed) { run = run ? { ...run, end: s.t } : { start: s.t, end: s.t }; continue; }
    if (run) { if (run.end - run.start + step <= limits.maxBlinkSeconds) count += 1; run = null; }
  }
  const closedShare = round(rated.filter((s) => s.closed).length / rated.length, 100);
  return { count: reliable ? count : 0, reliable, perMinute: reliable && observed > 0 ? Math.round((count / observed) * 60) : null, closedShare, observed: round(observed, 10) };
}

// ---- Runs of frames ----

/** Stretches of consecutive frames where `pred(frame)` is true, as `{start,end}` in seconds (end = the last such frame). */
function runs(frames, pred) {
  const out = []; let run = null;
  for (const f of frames) {
    if (pred(f)) run = run ? { ...run, end: f.t } : { start: f.t, end: f.t };
    else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  return out;
}

// ---- Where the camera is ----

/** Advice about the camera from where the face sits and how big it is, each with a name the live strip can key on. */
export function cameraAdviceItems({ faceHeight, centerY, centerX }, limits = FACE_LIMITS) {
  const items = [];
  if (faceHeight !== null && faceHeight < limits.faceHeight[0]) items.push({ id: 'far', text: 'You look far from the camera. Move closer, or zoom in, so your face fills more of the picture.' });
  if (faceHeight !== null && faceHeight > limits.faceHeight[1]) items.push({ id: 'close', text: 'You are very close to the camera. Sit back a little so your head and shoulders fit.' });
  if (centerY !== null && centerY > limits.centerY[1]) items.push({ id: 'low', text: 'Your face sits low in the picture. Raise the camera to about eye height, or sit up a little.' });
  if (centerY !== null && centerY < limits.centerY[0]) items.push({ id: 'high', text: 'Your face sits high in the picture. Lower or tilt the camera down a little so there is some room above your head.' });
  if (centerX !== null && Math.abs(centerX - 0.5) > 0.2) items.push({ id: 'side', text: `You are off to the ${centerX < 0.5 ? 'left' : 'right'} of the picture. Move toward the middle, or turn the camera.` });
  return items;
}
export const cameraAdvice = (pos, limits) => cameraAdviceItems(pos, limits).map((i) => i.text);

// ---- The report ----

/**
 * What the frames show about the face.
 * @param {{ t:number, faces:{pts:any[],blend:Record<string,number>,matrix:number[]|null}[] }[]} frames
 * @param {{ width?:number, height?:number, limits?:Partial<typeof FACE_LIMITS> }} [o]
 */
export function faceReport(frames = [], { width = 1, height = 1, limits: custom } = {}) {
  const L = { ...FACE_LIMITS, ...(custom || {}) };
  const total = frames.length;
  const rows = frames.map((f) => {
    const face = mainFace(f);
    if (!face) return { t: f.t, face: null, count: (f.faces || []).length };
    const box = faceBox(face.pts);
    const angles = headAngles(face.matrix);
    const roll = rollFromLandmarks(face.pts, width, height) ?? angles?.roll ?? null;
    const smile = smileScore(face.blend);
    const blink = blinkScore(face.blend);
    return { t: f.t, face, box, angles, roll, smile, blink, count: f.faces.length, gaze: gazeVector(face.pts) };
  });
  const seen = rows.filter((r) => r.face);
  const base = { total, seen: seen.length, presence: total ? round(seen.length / total, 100) : 0 };
  if (seen.length < MIN_FACES || base.presence < MIN_FACE_SHARE) {
    return { ...base, state: 'unsure', notes: ['Not sure: your face was not clear in enough of the video. Face the light, keep your head up and your eyes visible, and try again.'], absent: [], people: { max: seen.length ? Math.max(...seen.map((r) => r.count)) : 0, share: 0, times: [] }, best: [] };
  }

  // Face left the frame.
  const absent = runs(rows, (r) => !r.face).filter((r) => r.end - r.start >= L.minAbsent - 1e-9 || rows.length < 3);
  const edge = seen.filter((r) => r.box.x0 < L.edge || r.box.y0 < L.edge || r.box.x1 > 1 - L.edge || r.box.y1 > 1 - L.edge);

  // More than one person.
  const many = rows.filter((r) => r.count > 1);
  const people = { max: Math.max(...rows.map((r) => r.count)), share: round(many.length / total, 100), times: runs(rows, (r) => r.count > 1) };

  // Smile.
  const smiles = seen.map((r) => r.smile).filter(Number.isFinite);
  const smiling = smiles.filter((s) => s >= L.smile);
  const smile = smiles.length ? { percent: Math.round((smiling.length / smiles.length) * 100), average: round(mean(smiles), 100) } : null;

  // Blinks.
  const blinks = countBlinks(rows.map((r) => ({ t: r.t, closed: r.face && Number.isFinite(r.blink) ? r.blink >= L.blink : null })), L);

  // Head position.
  const absRoll = seen.map((r) => (Number.isFinite(r.roll) ? Math.abs(r.roll) : null)).filter(Number.isFinite);
  const absYaw = seen.map((r) => (r.angles ? Math.abs(r.angles.yaw) : null)).filter(Number.isFinite);
  const absPitch = seen.map((r) => (r.angles ? Math.abs(r.angles.pitch) : null)).filter(Number.isFinite);
  const tilted = seen.filter((r) => Number.isFinite(r.roll) && Math.abs(r.roll) > L.tiltDeg);
  const turned = seen.filter((r) => r.angles && Math.abs(r.angles.yaw) > L.turnDeg);
  const nodded = seen.filter((r) => r.angles && Math.abs(r.angles.pitch) > L.nodDeg);
  const share = (n) => round(n / seen.length, 100);
  const head = {
    roll: absRoll.length ? round(mean(absRoll), 10) : null,
    yaw: absYaw.length ? round(mean(absYaw), 10) : null,
    pitch: absPitch.length ? round(mean(absPitch), 10) : null,
    tiltedShare: share(tilted.length), turnedShare: share(turned.length), noddedShare: share(nodded.length),
    tiltedAt: runs(rows, (r) => r.face && Number.isFinite(r.roll) && Math.abs(r.roll) > L.tiltDeg),
    state: tilted.length / seen.length > 0.3 ? 'tilted' : turned.length / seen.length > 0.3 ? 'turned' : nodded.length / seen.length > 0.3 ? 'nodding' : 'ok',
  };

  // Camera position.
  const position = {
    faceHeight: round(median(seen.map((r) => r.box.y1 - r.box.y0)), 1000),
    centerX: round(median(seen.map((r) => r.box.cx)), 1000),
    centerY: round(median(seen.map((r) => r.box.cy)), 1000),
  };
  position.advice = cameraAdvice(position, L);

  // Where the reading eyes point (for a teleprompter).
  const reading = readingDirection(rows.map((r) => r.gaze).filter(Boolean));

  const notes = [];
  if (absent.length) notes.push(`Your face left the picture around ${absent.slice(0, 3).map((a) => `${fmtTime(a.start)}${a.end > a.start ? `–${fmtTime(a.end)}` : ''}`).join(', ')}. Stay in the frame, or the viewer loses you.`);
  if (edge.length / seen.length > 0.25) notes.push('Part of your head touches the edge of the picture in many frames. Move toward the middle.');
  if (people.max > 1) notes.push(`More than one face showed up${people.times.length ? ` (around ${people.times.slice(0, 2).map((a) => fmtTime(a.start)).join(', ')})` : ''}. Check nobody is behind you if this is a personal video.`);
  if (head.state === 'tilted') notes.push(`Your head is tilted sideways in about ${Math.round(head.tiltedShare * 100)}% of the frames (around ${Math.round(head.roll)}° on average). Level your head or the camera.`);
  if (head.state === 'turned') notes.push('You are turned away from the camera in much of the video. Face the lens.');
  if (head.state === 'nodding') notes.push('Your head is tipped up or down in much of the video. Put the camera at eye height.');
  notes.push(...position.advice);
  notes.push(`An estimate from ${seen.length} of ${total} frames.`);

  return { ...base, state: 'ok', absent, edgeShare: share(edge.length), people, smile, blinks, head, position, reading, notes, best: bestFrames(rows, L) };
}

// ---- The teleprompter ----

/**
 * Is the reading close to the camera? From how far the eyes and head point away from straight ahead, on average.
 * @param {{ gaze:number, turn:number, down:number }[]} vectors
 */
export function readingDirection(vectors = []) {
  if (vectors.length < MIN_FACES) return { state: 'unsure', note: 'Not sure: your eyes were not clear in enough frames.' };
  const gaze = mean(vectors.map((v) => v.gaze)); const turn = mean(vectors.map((v) => v.turn)); const down = mean(vectors.map((v) => v.down));
  const off = Math.hypot(gaze + turn * 0.5, down * 0.7);
  const state = off < 0.07 ? 'close' : off < 0.15 ? 'near' : 'far';
  const dir = [];
  if (down > 0.08) dir.push('below'); else if (down < -0.08) dir.push('above');
  const side = gaze + turn * 0.5;
  if (side > 0.07) dir.push('to the right of'); else if (side < -0.07) dir.push('to the left of');
  const where = dir.length ? `${dir.join(' and ')} the lens (in the picture)` : 'the lens';
  const note = state === 'close' ? 'Your eyes stay close to the camera, so reading the script should look natural.'
    : state === 'near' ? `Your eyes sit a little off the camera, toward ${where}. Moving the script closer to the lens would tighten it.`
      : `Your eyes are well away from the camera, toward ${where}. Put the script right under the camera lens, in a narrow column, or read from a smaller window.`;
  return { state, offset: round(off, 100), gaze: round(gaze), turn: round(turn), down: round(down), note };
}

// ---- Best frame for a thumbnail ----

/**
 * How good one frame is as a thumbnail, 0..1: one clear face of a good size near the upper middle, eyes open,
 * head level and facing the camera, a smile counts a little. Null when there is no clear face.
 */
export function frameScore(row, limits = FACE_LIMITS) {
  if (!row?.face || !row.box) return null;
  const h = row.box.y1 - row.box.y0;
  const size = clamp(1 - Math.abs(h - 0.38) / 0.38, 0, 1);
  const centred = clamp(1 - Math.hypot(row.box.cx - 0.5, (row.box.cy - 0.4) * 1.2) * 2.2, 0, 1);
  const open = Number.isFinite(row.blink) ? clamp(1 - row.blink / limits.blink, 0, 1) : 0.7;
  const level = Number.isFinite(row.roll) ? clamp(1 - Math.abs(row.roll) / (limits.tiltDeg * 2), 0, 1) : 0.7;
  const facing = row.angles ? clamp(1 - Math.abs(row.angles.yaw) / (limits.turnDeg * 1.5), 0, 1) : (row.gaze ? clamp(1 - Math.abs(row.gaze.turn) / 0.3, 0, 1) : 0.7);
  const smile = Number.isFinite(row.smile) ? clamp(row.smile / 0.6, 0, 1) : 0;
  const alone = row.count > 1 ? 0.6 : 1;
  const edge = row.box.x0 < limits.edge || row.box.y0 < limits.edge || row.box.x1 > 1 - limits.edge ? 0.5 : 1;
  const s = (size * 0.22 + centred * 0.2 + open * 0.2 + level * 0.12 + facing * 0.16 + smile * 0.1) * alone * edge;
  return round(clamp(s, 0, 1), 1000);
}

/** The best few frames to use as a thumbnail, best first, at least `gap` seconds apart. */
export function bestFrames(rows, limits = FACE_LIMITS, { count = 3, gap = 1 } = {}) {
  const scored = rows.map((r) => ({ t: r.t, score: frameScore(r, limits) })).filter((r) => r.score !== null).sort((a, b) => b.score - a.score);
  const out = [];
  for (const s of scored) {
    if (out.length >= count) break;
    if (out.every((o) => Math.abs(o.t - s.t) >= gap)) out.push(s);
  }
  return out;
}

// ---- Live (one frame at a time, from the camera) ----

/**
 * Hints for the person at the camera right now, from one frame of the live preview. Empty when all is well.
 * @param {{ faces:{pts:any[],blend:any,matrix:any}[] }|null} frame
 * @param {{ absentFor?:number, limits?:Partial<typeof FACE_LIMITS> }} [o]  absentFor: seconds the face has been gone
 * @returns {{ id:string, text:string }[]}
 */
export function liveHints(frame, { absentFor = 0, width = 1, height = 1, limits: custom } = {}) {
  const L = { ...FACE_LIMITS, ...(custom || {}) };
  const face = mainFace(frame);
  if (!face) return absentFor >= L.minAbsent ? [{ id: 'gone', text: 'Your face is out of the picture. Move back into the frame.' }] : [];
  const box = faceBox(face.pts);
  const hints = [];
  if (box.x0 < L.edge || box.x1 > 1 - L.edge || box.y0 < L.edge) hints.push({ id: 'edge', text: 'Part of your head is cut off at the edge. Move toward the middle.' });
  hints.push(...cameraAdviceItems({ faceHeight: box.y1 - box.y0, centerY: box.cy, centerX: box.cx }, L));
  const roll = rollFromLandmarks(face.pts, width, height);
  if (roll !== null && Math.abs(roll) > L.tiltDeg) hints.push({ id: 'tilt', text: 'Your head is tilted. Level your head or the camera.' });
  const a = headAngles(face.matrix);
  if (a && Math.abs(a.yaw) > L.turnDeg) hints.push({ id: 'turn', text: 'You are turned away from the camera. Face the lens.' });
  if (frame.faces.length > 1) hints.push({ id: 'people', text: 'More than one person is in the picture.' });
  return hints;
}

