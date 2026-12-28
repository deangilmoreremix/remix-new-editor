// Synthetic Face Landmarker landmarks (478 points) for the gaze and eye-correction tests. These are geometry fixtures,
// NOT faces: they prove the rules, not how a real face looks. Normalised to a W x H picture.
export const W = 1280;
export const H = 720;

const EYE_DEF = {
  right: { A: 33, B: 133, upper: [246, 161, 160, 159, 158, 157, 173], lower: [155, 154, 153, 145, 144, 163, 7], iris: 468, ring: [469, 470, 471, 472] },
  left: { A: 263, B: 362, upper: [466, 388, 387, 386, 385, 384, 398], lower: [382, 381, 380, 374, 373, 390, 249], iris: 473, ring: [474, 475, 476, 477] },
};

/**
 * @param {object} o
 * @param {number} [o.eyeW]    eye width in pixels
 * @param {number} [o.open]    eyelid opening as a share of the eye width
 * @param {number} [o.gx]      iris offset from the eye centre, share of the eye width (+ = toward the right of the picture)
 * @param {number} [o.gxRight] / [o.gxLeft]  per-eye override of gx (landmark noise differs eye to eye)
 * @param {number} [o.gy]      iris offset, share of the eye width (+ = down)
 * @param {number} [o.turn]    head turn as gaze.js reads it (nose against cheeks), 0 = frontal
 * @param {number} [o.roll]    head tilt in radians
 * @param {number} [o.cx]      face centre x in pixels
 * @param {number} [o.cy]      eye line y in pixels
 */
export function makeFace({ eyeW = 60, open = 0.34, gx = 0, gy = 0, turn = 0, roll = 0, cx = W / 2, cy = H * 0.42, irisR = 0.2, gxRight = gx, gxLeft = gx } = {}) {
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const set = (i, x, y) => { lm[i] = { x: x / W, y: y / H, z: 0 }; };
  const rot = (x, y) => ({ x: cx + (x - cx) * Math.cos(roll) - (y - cy) * Math.sin(roll), y: cy + (x - cx) * Math.sin(roll) + (y - cy) * Math.cos(roll) });
  const put = (i, x, y) => { const p = rot(x, y); set(i, p.x, p.y); };
  const sep = eyeW * 1.9; // distance between the eye centres
  for (const [side, def] of Object.entries(EYE_DEF)) {
    const ex = side === 'right' ? cx - sep / 2 : cx + sep / 2;
    // The first corner is the outer one: left of the picture for the right eye, right of it for the left eye.
    const dir = side === 'right' ? 1 : -1;
    const ax = ex - (dir * eyeW) / 2; const bx = ex + (dir * eyeW) / 2;
    const oh = open * eyeW;
    put(def.A, ax, cy); put(def.B, bx, cy);
    def.upper.forEach((id, k) => { const t = (k + 1) / 8; put(id, ax + (bx - ax) * t, cy - (oh / 2) * Math.sin(Math.PI * t)); });
    def.lower.forEach((id, k) => { const t = 1 - (k + 1) / 8; put(id, ax + (bx - ax) * t, cy + (oh / 2) * Math.sin(Math.PI * t)); });
    const ix = ex + (side === 'right' ? gxRight : gxLeft) * eyeW; const iy = cy + gy * eyeW; const r = irisR * eyeW;
    put(def.iris, ix, iy);
    [[r, 0], [0, r], [-r, 0], [0, -r]].forEach(([dx, dy], k) => put(def.ring[k], ix + dx, iy + dy));
  }
  set(234, cx - 220, cy + 60); set(454, cx + 220, cy + 60); set(1, cx + turn * 440, cy + 120);
  return lm;
}
