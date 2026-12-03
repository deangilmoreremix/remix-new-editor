/**
 * Face-region maths for portrait retouching. Input is MediaPipe FaceLandmarker's
 * 478-point mesh (pixel coordinates); output is soft 0..1 masks for each part of
 * the face. Pure: no DOM, no model. Landmark index tables follow MediaPipe's
 * published face-mesh topology.
 */
import {
  blurField, dilateField, fillPolygon, ellipseField, multiplyFields, pointsBounds, centroid, smoothstep, median,
} from './fieldMath.js';

export const LANDMARK_COUNT = 478;
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
/** "Left"/"right" are the subject's own sides (left eye = right of the picture). */
export const LEFT_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
export const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
export const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
export const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
export const LEFT_BROW = [276, 283, 282, 295, 285, 336, 296, 334, 293, 300];
export const RIGHT_BROW = [46, 53, 52, 65, 55, 107, 66, 105, 63, 70];
export const RIGHT_IRIS = [468, 469, 470, 471, 472]; // centre first
export const LEFT_IRIS = [473, 474, 475, 476, 477];
export const NOSTRIL_POINTS = [98, 327];
export const CHEEK_POINTS = [205, 425];

const pick = (lm, idx) => idx.map((i) => lm[i]);

/** Does this look like a usable landmark set? */
export function validLandmarks(lm) {
  return Array.isArray(lm) && lm.length >= 468 && lm.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
}

function irisCircle(lm, ids, eyePoly) {
  if (lm.length >= LANDMARK_COUNT) {
    const c = lm[ids[0]]; const r = ids.slice(1).reduce((s, i) => s + Math.hypot(lm[i].x - c.x, lm[i].y - c.y), 0) / (ids.length - 1);
    if (r > 0.5) return { cx: c.x, cy: c.y, r };
  }
  const b = pointsBounds(eyePoly); const c = centroid(eyePoly);
  return { cx: c.x, cy: c.y, r: Math.max(1, b.width * 0.22) };
}

/**
 * Soft masks for one face. `lm`: array of {x,y} in the pixel space of the w×h picture.
 * Every mask is a Float32Array(w*h) in 0..1.
 */
export function buildFaceMasks(lm, w, h) {
  if (!validLandmarks(lm)) throw new Error('Not a face landmark set.');
  const oval = pick(lm, FACE_OVAL); const ob = pointsBounds(oval);
  const fw = ob.width; const fh = ob.height;
  const feather = Math.max(2, fw * 0.035);
  const fillSoft = (poly, soft) => blurField(fillPolygon(poly, w, h), w, h, soft);
  const grow = (f, px) => dilateField(f, w, h, px);

  const leftEyePoly = pick(lm, LEFT_EYE); const rightEyePoly = pick(lm, RIGHT_EYE);
  const eyeOpen = fillSoft(leftEyePoly, 1); const eyeOpenR = fillSoft(rightEyePoly, 1);
  const eyes = new Float32Array(w * h); for (let i = 0; i < eyes.length; i += 1) eyes[i] = Math.max(eyeOpen[i], eyeOpenR[i]);

  const browRaw = fillPolygon(pick(lm, LEFT_BROW), w, h); const browRawR = fillPolygon(pick(lm, RIGHT_BROW), w, h);
  const brows = new Float32Array(w * h); for (let i = 0; i < brows.length; i += 1) brows[i] = Math.max(browRaw[i], browRawR[i]);

  const lipsOuter = fillPolygon(pick(lm, LIPS_OUTER), w, h); const mouthInnerRaw = fillPolygon(pick(lm, LIPS_INNER), w, h);
  const lipsSoft = blurField(lipsOuter, w, h, Math.max(1, fw * 0.006));
  const mouthInner = blurField(mouthInnerRaw, w, h, Math.max(1, fw * 0.004));
  const lipRing = new Float32Array(w * h); for (let i = 0; i < lipRing.length; i += 1) lipRing[i] = Math.max(0, lipsSoft[i] - mouthInner[i]);

  const nostrilR = fw * 0.05;
  const nostrils = new Float32Array(w * h);
  for (const i of NOSTRIL_POINTS) {
    const e = ellipseField(lm[i].x, lm[i].y, nostrilR, nostrilR * 0.7, w, h, 0.5);
    for (let k = 0; k < nostrils.length; k += 1) nostrils[k] = Math.max(nostrils[k], e[k]);
  }

  const ovalSoft = fillSoft(oval, feather);
  const keepOut = (f, px) => { const g = blurField(grow(f, px), w, h, Math.max(1, px * 0.8)); return g; };
  const eyeKeep = keepOut(eyes, Math.max(1, fw * 0.012));
  const browKeep = keepOut(brows, Math.max(1, fw * 0.012));
  const lipKeep = keepOut(lipsOuter, Math.max(1, fw * 0.012));
  const skin = new Float32Array(w * h);
  for (let i = 0; i < skin.length; i += 1) {
    skin[i] = ovalSoft[i] * (1 - Math.min(1, eyeKeep[i])) * (1 - Math.min(1, browKeep[i])) * (1 - Math.min(1, lipKeep[i])) * (1 - Math.min(1, nostrils[i]));
  }

  const cheekR = fw * 0.13;
  const cheeks = new Float32Array(w * h);
  for (const i of CHEEK_POINTS) {
    const e = ellipseField(lm[i].x, lm[i].y, cheekR, cheekR * 0.8, w, h, 0.9);
    for (let k = 0; k < cheeks.length; k += 1) cheeks[k] = Math.max(cheeks[k], e[k]);
  }

  const c = centroid(oval);
  return {
    width: w, height: h, faceWidth: fw, faceHeight: fh, bounds: ob, center: { x: c.x, y: c.y - fh * 0.06 },
    oval: ovalSoft, skin, eyes, brows, lipsOuter: lipsSoft, mouthInner, lipRing, nostrils, cheeks,
    irises: [irisCircle(lm, RIGHT_IRIS, rightEyePoly), irisCircle(lm, LEFT_IRIS, leftEyePoly)],
  };
}

/**
 * Keep the part of the skin mask that is skin-COLOURED. The typical skin chroma
 * of the face is taken from its own pixels, so beards, hair, glasses frames and
 * dark shadows fall away without any preset skin tone.
 */
export function gateSkinByColour(img, skin, { sigma = 18 } = {}) {
  const { data, width: w, height: h } = img;
  const n = w * h;
  const cb = new Float32Array(n); const cr = new Float32Array(n); const yy = new Float32Array(n);
  const samples = { cb: [], cr: [] };
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    const r = data[p]; const g = data[p + 1]; const b = data[p + 2];
    yy[i] = 0.299 * r + 0.587 * g + 0.114 * b; cb[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b; cr[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (skin[i] > 0.9 && (i % 3 === 0)) { samples.cb.push(cb[i]); samples.cr.push(cr[i]); }
  }
  if (samples.cb.length < 20) return Float32Array.from(skin);
  const mcb = median(samples.cb); const mcr = median(samples.cr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    if (skin[i] <= 0) continue;
    const d2 = (cb[i] - mcb) ** 2 + (cr[i] - mcr) ** 2;
    out[i] = skin[i] * Math.exp(-d2 / (2 * sigma * sigma)) * smoothstep(28, 60, yy[i]);
  }
  return blurField(out, w, h, 1.5);
}

/**
 * The window of the picture to work on for a face: the face's box plus `pad`
 * (as a fraction of the face size), clipped to the picture.
 */
export function faceWindow(lm, width, height, pad = 0.25) {
  const b = pointsBounds(pick(lm, FACE_OVAL));
  const px = Math.round(b.width * pad); const py = Math.round(b.height * pad);
  const x0 = Math.max(0, Math.floor(b.x0 - px)); const y0 = Math.max(0, Math.floor(b.y0 - py));
  const x1 = Math.min(width, Math.ceil(b.x1 + px)); const y1 = Math.min(height, Math.ceil(b.y1 + py));
  return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}

export const shiftLandmarks = (lm, dx, dy) => lm.map((p) => ({ x: p.x - dx, y: p.y - dy }));
