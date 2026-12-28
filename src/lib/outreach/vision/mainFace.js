// src/lib/outreach/vision/mainFace.js (VO-09)
//
// The presenter's face out of one reading of the shared four-face task (`vision.run('face', ...)` gives { faces:[{ pts, blend }] }):
// the biggest face with the full 478-point mesh (the mesh includes the iris points; a reading without them is never used, never a guess).
// Used by the greeting-vs-mouth check and the held-still choice, which read the same frames the eye check reads.
const spread = (pts) => {
  let x0 = 1; let x1 = 0; let y0 = 1; let y1 = 0;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return (x1 - x0) * (y1 - y0);
};

/** @returns {{ pts:any[], blend:object }|null} null when no face with a full mesh was found. */
export function mainFace(faces) {
  let best = null; let bestSize = -1;
  for (const f of Array.isArray(faces) ? faces : []) {
    if (!Array.isArray(f?.pts) || f.pts.length < 478) continue;
    const s = spread(f.pts);
    if (s > bestSize) { best = f; bestSize = s; }
  }
  return best ? { pts: best.pts, blend: best.blend || {} } : null;
}
