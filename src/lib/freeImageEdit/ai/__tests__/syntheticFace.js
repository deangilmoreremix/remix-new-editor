/** A synthetic portrait + matching 478-point landmarks for unit tests (no model needed). */
import { createImage, rng } from '../../pixels.js';
import {
  FACE_OVAL, LEFT_EYE, RIGHT_EYE, LIPS_OUTER, LIPS_INNER, LEFT_BROW, RIGHT_BROW, LEFT_IRIS, RIGHT_IRIS, NOSTRIL_POINTS, CHEEK_POINTS, LANDMARK_COUNT,
} from '../faceMath.js';
import { fillPolygon } from '../fieldMath.js';

export const W = 400; export const H = 440;
export const CX = 200; export const CY = 220;

const ring = (ids, cx, cy, rx, ry, lm) => ids.forEach((id, k) => { const a = (k / ids.length) * Math.PI * 2; lm[id] = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });

export function syntheticLandmarks() {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({ x: CX, y: CY }));
  ring(FACE_OVAL, CX, CY, 110, 150, lm);
  ring(LEFT_EYE, CX + 50, CY - 40, 24, 9, lm); ring(RIGHT_EYE, CX - 50, CY - 40, 24, 9, lm);
  ring(LIPS_OUTER, CX, CY + 85, 42, 17, lm); ring(LIPS_INNER, CX, CY + 85, 30, 8, lm);
  const brow = (ids, cx) => { const lower = ids.slice(0, 5); const upper = ids.slice(5); lower.forEach((id, k) => { lm[id] = { x: cx - 24 + k * 12, y: CY - 66 }; }); upper.forEach((id, k) => { lm[id] = { x: cx + 24 - k * 12, y: CY - 76 }; }); };
  brow(LEFT_BROW, CX + 50); brow(RIGHT_BROW, CX - 50);
  for (const [ids, cx] of [[RIGHT_IRIS, CX - 50], [LEFT_IRIS, CX + 50]]) { lm[ids[0]] = { x: cx, y: CY - 40 }; [[8, 0], [0, -8], [-8, 0], [0, 8]].forEach(([dx, dy], k) => { lm[ids[k + 1]] = { x: cx + dx, y: CY - 40 + dy }; }); }
  lm[NOSTRIL_POINTS[0]] = { x: CX - 22, y: CY + 45 }; lm[NOSTRIL_POINTS[1]] = { x: CX + 22, y: CY + 45 };
  lm[CHEEK_POINTS[0]] = { x: CX - 70, y: CY + 30 }; lm[CHEEK_POINTS[1]] = { x: CX + 70, y: CY + 30 };
  return lm;
}

export const SKIN = [224, 172, 140]; export const HAIR = [40, 30, 25];

/** Skin with grain, dark hair around, white eyes with brown irises, brows, pink lips, a dark mouth with yellowish teeth. */
export function syntheticPortrait({ noise = 6, seed = 3 } = {}) {
  const lm = syntheticLandmarks(); const img = createImage(W, H, [...HAIR, 255]); const r = rng(seed);
  const set = (mask, col, grain = 0) => { for (let i = 0; i < mask.length; i += 1) if (mask[i]) { const g = grain ? (r() - 0.5) * 2 * grain : 0; img.data[i * 4] = col[0] + g; img.data[i * 4 + 1] = col[1] + g; img.data[i * 4 + 2] = col[2] + g; } };
  const poly = (ids) => fillPolygon(ids.map((i) => lm[i]), W, H);
  set(poly(FACE_OVAL), SKIN, noise);
  for (const ids of [LEFT_BROW, RIGHT_BROW]) set(poly(ids), [50, 35, 28]);
  for (const ids of [LEFT_EYE, RIGHT_EYE]) set(poly(ids), [236, 236, 238]);
  for (const cx of [CX - 50, CX + 50]) for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - (CY - 40)); const i = (y * W + x) * 4;
    if (d <= 8 && img.data[i] > 200) { const c = d <= 3 ? [20, 15, 15] : [96, 66, 44]; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; }
  }
  set(poly(LIPS_OUTER), [190, 85, 95], 3);
  const inner = poly(LIPS_INNER); set(inner, [70, 25, 30]);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (inner[y * W + x] && Math.abs(y + 0.5 - (CY + 85)) < 5 && Math.abs(x + 0.5 - CX) < 24) { const i = (y * W + x) * 4; img.data[i] = 226; img.data[i + 1] = 214; img.data[i + 2] = 150; }
  return { img, lm };
}

export const regionStats = (img, mask, thresh, ch = null) => {
  let n = 0; const sum = [0, 0, 0]; const sq = [0, 0, 0];
  for (let i = 0; i < mask.length; i += 1) if (mask[i] > thresh) { n += 1; for (let c = 0; c < 3; c += 1) { const v = img.data[i * 4 + c]; sum[c] += v; sq[c] += v * v; } }
  const mean = sum.map((s) => s / n); const variance = sq.map((s, c) => s / n - mean[c] ** 2);
  return ch === null ? { n, mean, variance } : { n, mean: mean[ch], variance: variance[ch] };
};
