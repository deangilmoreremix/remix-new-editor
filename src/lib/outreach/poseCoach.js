// src/lib/outreach/poseCoach.js
//
// Free, in-browser posture check from the body points (MediaPipe Pose Landmarker, lite). On a webcam only the head and
// shoulders show, so this looks at what can be seen there: how level the shoulders are, whether the head sits over
// them, and whether the shoulders are in the picture. Pure functions over frames already read: `{ t, poses: [{ pts }] }`.
//
// An estimate from sampled frames, with starting limits that are exported and can be changed.
const round = (v, n = 1000) => Math.round(v * n) / n;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export const POSE_LIMITS = Object.freeze({
  tiltDeg: 4,        // shoulders leaning more than this off level are flagged
  leanShare: 0.35,   // head this far from over the shoulders (as a share of shoulder width) is flagged
  centreOff: 0.18,   // shoulders this far from the middle of the picture are flagged
  minVisible: 0.5,   // a point the model is less sure of than this is treated as not seen
});

// Landmark indices (BlazePose).
const NOSE = 0;
const SHOULDER = { image_left: 12, image_right: 11 }; // landmark 11 is the person's left, which shows on the right of the picture

const seen = (p, min) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.v === undefined || p.v === null || p.v >= min);

/** The main (first) body in a frame, or null. */
export const mainPose = (frame) => (frame?.poses || []).find((p) => p?.pts?.length >= 13) || null;

/**
 * Shoulder tilt in degrees, positive = the right side of the picture is lower. Null when a shoulder is not seen.
 */
export function shoulderTilt(pts, w = 1, h = 1, min = POSE_LIMITS.minVisible) {
  const a = pts?.[SHOULDER.image_left]; const b = pts?.[SHOULDER.image_right];
  if (!seen(a, min) || !seen(b, min)) return null;
  const dx = (b.x - a.x) * w; const dy = (b.y - a.y) * h;
  if (Math.abs(dx) < 1e-9) return null;
  return round((Math.atan2(dy, dx) * 180) / Math.PI, 10);
}

/** How far the nose is from the middle of the shoulders, as a share of the shoulder width (positive = toward the right of the picture). */
export function headLean(pts, min = POSE_LIMITS.minVisible) {
  const a = pts?.[SHOULDER.image_left]; const b = pts?.[SHOULDER.image_right]; const n = pts?.[NOSE];
  if (!seen(a, min) || !seen(b, min) || !seen(n, min)) return null;
  const width = Math.abs(b.x - a.x);
  if (width < 1e-6) return null;
  return round((n.x - (a.x + b.x) / 2) / width, 1000);
}

/**
 * What the frames show about posture.
 * @param {{ t:number, poses:{pts:any[]}[] }[]} frames
 * @param {{ width?:number, height?:number, limits?:Partial<typeof POSE_LIMITS> }} [o]
 */
export function poseReport(frames = [], { width = 1, height = 1, limits: custom } = {}) {
  const L = { ...POSE_LIMITS, ...(custom || {}) };
  const total = frames.length;
  const rows = frames.map((f) => {
    const p = mainPose(f);
    if (!p) return null;
    const tilt = shoulderTilt(p.pts, width, height, L.minVisible);
    const lean = headLean(p.pts, L.minVisible);
    const a = p.pts[SHOULDER.image_left]; const b = p.pts[SHOULDER.image_right];
    const both = seen(a, L.minVisible) && seen(b, L.minVisible);
    return { t: f.t, tilt, lean, both, mid: both ? (a.x + b.x) / 2 : null };
  });
  const found = rows.filter((r) => r && r.both);
  const base = { total, seen: found.length, share: total ? round(found.length / total, 100) : 0 };
  if (found.length < 3 || base.share < 0.4) {
    return { ...base, state: 'unsure', notes: ['Not sure: your shoulders were not in view in enough of the video. Sit so your head and shoulders fit in the picture.'] };
  }
  const tilts = found.map((r) => r.tilt).filter(Number.isFinite);
  const leans = found.map((r) => r.lean).filter(Number.isFinite);
  const mids = found.map((r) => r.mid).filter(Number.isFinite);
  const tilt = tilts.length ? { average: round(mean(tilts), 10), size: round(mean(tilts.map(Math.abs)), 10), state: Math.abs(mean(tilts)) > L.tiltDeg ? 'tilted' : 'level' } : null;
  const lean = leans.length ? { average: round(mean(leans), 100), size: round(mean(leans.map(Math.abs)), 100), state: mean(leans.map(Math.abs)) > L.leanShare ? 'leaning' : 'centred' } : null;
  const centre = mids.length ? { x: round(mean(mids), 100), state: Math.abs(mean(mids) - 0.5) > L.centreOff ? 'off-centre' : 'centred' } : null;

  const notes = [];
  if (tilt?.state === 'tilted') notes.push(`Your shoulders slope about ${Math.abs(tilt.average)}° (${tilt.average > 0 ? 'right' : 'left'} side of the picture lower). Level your shoulders, or the camera.`);
  if (lean?.state === 'leaning') notes.push('Your head sits off to one side of your shoulders. Sit up and centre your head over them.');
  if (centre?.state === 'off-centre') notes.push(`You sit ${centre.x < 0.5 ? 'left' : 'right'} of the middle of the picture. Move toward the centre.`);
  if (!notes.length) notes.push('Your shoulders are level and you sit near the middle. Good.');
  notes.push(`An estimate from ${found.length} frames; a webcam shows only the head and shoulders.`);
  return { ...base, state: 'ok', tilt, lean, centre, notes };
}
