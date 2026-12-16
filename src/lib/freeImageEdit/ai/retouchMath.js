/**
 * Portrait retouching maths: pure functions of a picture ({data,width,height}),
 * the face masks from faceMath.js and a few amounts. Every function returns a
 * NEW picture and only changes pixels inside its own mask.
 */
import { cloneImage, rgbToHsl, hslToRgb, parseColor } from '../pixels.js';
import {
  blurField, dilateField, guidedFilter, splitChannels, labelComponents, median, smoothstep, clamp01, boxBlur,
} from './fieldMath.js';
import { buildFaceMasks, gateSkinByColour, faceWindow, shiftLandmarks, validLandmarks } from './faceMath.js';

const lerp = (a, b, t) => a + (b - a) * t;
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Edge-preserving skin smoothing through a soft skin mask.
 * strength 0..100 = how much of the skin's fine variation is flattened;
 * keep 0..100 = how much of the fine texture (pores) is put back so it does not look plastic.
 */
export function smoothSkin(img, skin, faceWidth, { strength = 50, keep = 35 } = {}) {
  const s = clamp01(strength / 100);
  if (s <= 0) return cloneImage(img);
  const { width: w, height: h } = img;
  const ch = splitChannels(img);
  const radius = Math.max(2, Math.min(14, Math.round(faceWidth * 0.012)));
  const eps = (6 + 0.3 * strength) ** 2;
  const planes = [ch.r, ch.g, ch.b].map((p) => {
    let q = guidedFilter(ch.y, p, w, h, radius, eps);
    if (strength > 65) q = guidedFilter(ch.y, q, w, h, radius, eps); // a second pass for strong settings
    return q;
  });
  const keepK = clamp01(keep / 100) * 0.8;
  const mix = Math.min(1, 0.35 + s * 0.65);
  const out = cloneImage(img); const o = out.data; const d = img.data;
  const src = [ch.r, ch.g, ch.b];
  for (let i = 0, p = 0; i < skin.length; i += 1, p += 4) {
    const m = skin[i] * mix;
    if (m <= 0.002) continue;
    for (let c = 0; c < 3; c += 1) {
      const low = planes[c][i];
      const smooth = low + (src[c][i] - low) * keepK; // put some fine detail back
      o[p + c] = d[p + c] + (smooth - d[p + c]) * m;
    }
  }
  return out;
}

/**
 * Find small dark/red spots inside the skin (difference of Gaussians on lightness + redness)
 * and fill each from the median colour of its surrounding ring.
 * Returns { image, spots } (spots = how many were fixed).
 */
export function reduceBlemishes(img, skin, faceWidth, { strength = 50 } = {}) {
  const s = clamp01(strength / 100);
  if (s <= 0) return { image: cloneImage(img), spots: 0 };
  const { width: w, height: h } = img; const n = w * h;
  const ch = splitChannels(img);
  const red = new Float32Array(n); for (let i = 0; i < n; i += 1) red[i] = ch.r[i] - (ch.g[i] + ch.b[i]) / 2;
  const rSmall = Math.max(1, Math.round(faceWidth * 0.004)); const rBig = Math.max(4, Math.round(faceWidth * 0.022));
  // Normalised blurs over SKIN pixels only, so eyes, hair, brows and lips around the skin never count as "surroundings".
  const sw = new Float32Array(n); for (let i = 0; i < n; i += 1) sw[i] = skin[i] > 0.5 ? 1 : 0;
  const nblur = (plane, r) => { const wgt = boxBlur(sw, w, h, r); const num = boxBlur(plane.map((v, i) => v * sw[i]), w, h, r); return num.map((v, i) => (wgt[i] > 0.05 ? v / wgt[i] : plane[i])); };
  const ySm = nblur(ch.y, rSmall); const yBig = nblur(ch.y, rBig);
  const rdSm = nblur(red, rSmall); const rdBig = nblur(red, rBig);
  const threshold = 22 - 0.14 * strength;
  const cand = new Uint8Array(n); const scoreOf = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    if (skin[i] < 0.6) continue;
    const score = (yBig[i] - ySm[i]) + 0.8 * (rdSm[i] - rdBig[i]);
    scoreOf[i] = score;
    if (score > threshold) cand[i] = 1;
  }
  const maxArea = Math.max(6, Math.PI * (faceWidth * 0.03) ** 2);
  const maxSpots = Math.round(8 + 0.16 * strength);
  const comps = labelComponents(cand, w, h).filter((c) => {
    const bw = c.x1 - c.x0 + 1; const bh = c.y1 - c.y0 + 1; const area = c.pixels.length;
    return area >= 2 && area <= maxArea && Math.max(bw, bh) <= 3 * Math.min(bw, bh) && area / (bw * bh) > 0.4; // compact, not a wrinkle or a hair
  }).map((c) => ({ ...c, peak: Math.max(...c.pixels.map((p) => scoreOf[p])) }))
    .sort((p, q) => q.peak - p.peak).slice(0, maxSpots);
  if (!comps.length) return { image: cloneImage(img), spots: 0 };

  // The fill colour follows the skin around each spot: a blur of the skin pixels that are NOT part of any candidate.
  const candWide = dilateField(Float32Array.from(cand), w, h, 2);
  const clean = new Float32Array(n); for (let i = 0; i < n; i += 1) clean[i] = skin[i] > 0.5 && !candWide[i] ? 1 : 0;
  const fillR = Math.max(3, Math.round(faceWidth * 0.012));
  const cw = blurField(clean, w, h, fillR * 1.4);
  const fillOf = (plane) => { const num = blurField(plane.map((v, i) => v * clean[i]), w, h, fillR * 1.4); return num.map((v, i) => (cw[i] > 0.04 ? v / cw[i] : plane[i])); };
  const fr = fillOf(ch.r); const fg = fillOf(ch.g); const fb = fillOf(ch.b);
  const fm = new Float32Array(n);
  for (const c of comps) {
    const rad = Math.max(1.5, Math.sqrt(c.pixels.length / Math.PI) + 1.2);
    const cx = (c.x0 + c.x1) / 2; const cy = (c.y0 + c.y1) / 2; const R = Math.ceil(rad + 1);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y += 1) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x += 1) {
      if (Math.hypot(x - cx, y - cy) <= Math.max(rad, Math.max(c.x1 - c.x0, c.y1 - c.y0) / 2 + 1.2)) fm[y * w + x] = 1; // a round patch
    }
  }
  const spots = comps.length;
  const soft = blurField(fm, w, h, 2.2);
  const k = Math.min(1, 0.5 + s * 0.5);
  const out = cloneImage(img); const o = out.data;
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    const m = Math.min(1, soft[i] * 1.5) * k * Math.min(1, skin[i] * 1.5);
    if (m <= 0.002) continue;
    o[p] += (fr[i] - o[p]) * m; o[p + 1] += (fg[i] - o[p + 1]) * m; o[p + 2] += (fb[i] - o[p + 2]) * m;
  }
  return { image: out, spots };
}

/** Subtle lift of the whites of the eyes and of the iris colour. */
export function brightenEyes(img, masks, { amount = 30 } = {}) {
  const a = clamp01(amount / 100);
  if (a <= 0) return cloneImage(img);
  const { width: w } = img; const eyes = masks.eyes;
  const lumas = [];
  for (let i = 0, p = 0; i < eyes.length; i += 1, p += 4) if (eyes[i] > 0.5) lumas.push(lumaOf(img.data[p], img.data[p + 1], img.data[p + 2]));
  if (lumas.length < 10) return cloneImage(img);
  lumas.sort((x, y) => x - y);
  const white = lumas[Math.floor(lumas.length * 0.9)];
  const out = cloneImage(img); const o = out.data;
  const irisW = (x, y) => {
    let best = 0;
    for (const c of masks.irises) { const d = Math.hypot(x - c.cx, y - c.cy); best = Math.max(best, 1 - smoothstep(c.r * 0.8, c.r * 1.05, d)); }
    return best;
  };
  for (let i = 0, p = 0; i < eyes.length; i += 1, p += 4) {
    const m = eyes[i];
    if (m <= 0.01) continue;
    const x = i % w; const y = (i - x) / w;
    const r = o[p]; const g = o[p + 1]; const b = o[p + 2];
    const L = lumaOf(r, g, b); const sat = rgbToHsl(r, g, b)[1];
    const iw = irisW(x + 0.5, y + 0.5);
    const ws = smoothstep(white * 0.6, white * 0.85, L) * (1 - smoothstep(0.25, 0.55, sat)) * (1 - iw) * m; // sclera
    const wi = iw * smoothstep(22, 50, L) * m; // iris (not the dark pupil)
    if (ws > 0) {
      const lift = 0.2 * a * ws;
      const grey = L;
      o[p] = r + (255 - r) * lift + (grey - r) * 0.4 * a * ws; o[p + 1] = g + (255 - g) * lift + (grey - g) * 0.4 * a * ws; o[p + 2] = b + (255 - b) * lift + (grey - b) * 0.4 * a * ws;
    }
    if (wi > 0) {
      const sat2 = 1 + 0.4 * a * wi; const gain = 1 + 0.22 * a * wi;
      o[p] = (L + (r - L) * sat2) * gain; o[p + 1] = (L + (g - L) * sat2) * gain; o[p + 2] = (L + (b - L) * sat2) * gain;
    }
  }
  return out;
}

/** Whiten teeth: only inside the open mouth, only where the pixel looks like a tooth (light, not pink). */
export function whitenTeeth(img, masks, { amount = 40 } = {}) {
  const a = clamp01(amount / 100);
  if (a <= 0) return cloneImage(img);
  const out = cloneImage(img); const o = out.data; const mouth = masks.mouthInner;
  let touched = 0;
  for (let i = 0, p = 0; i < mouth.length; i += 1, p += 4) {
    const m = mouth[i];
    if (m <= 0.05) continue;
    const r = o[p]; const g = o[p + 1]; const b = o[p + 2];
    const L = lumaOf(r, g, b);
    const tooth = smoothstep(0.66, 0.8, g / (r + 1)) * smoothstep(75, 120, L) * Math.min(1, m * 1.6); // lips/tongue/gums are red (G/R low) and darker
    if (tooth <= 0.01) continue;
    const t = a * tooth;
    const neutralB = Math.min(r, g);
    const nb = b + (neutralB - b) * 0.9 * t; // remove the yellow: pull blue up towards red/green
    const ng = g + (Math.min(r, g) * 1.0 - g) * 0.15 * t;
    const gain = 1 + 0.14 * t;
    o[p] = (r) * gain + (255 - r) * 0.08 * t; o[p + 1] = ng * gain + (255 - ng) * 0.08 * t; o[p + 2] = nb * gain + (255 - nb) * 0.08 * t;
    touched += 1;
  }
  out.touched = touched;
  return out;
}

/** Reduce red in the iris/pupil where it is strongly red-dominant (flash red-eye). */
export function fixRedEye(img, masks, { amount = 60 } = {}) {
  const a = clamp01(amount / 100);
  if (a <= 0) return cloneImage(img);
  const { width: w, height: h } = img;
  const out = cloneImage(img); const o = out.data; let fixed = 0;
  for (const c of masks.irises) {
    const R = c.r * 1.3;
    const x0 = Math.max(0, Math.floor(c.cx - R)); const x1 = Math.min(w - 1, Math.ceil(c.cx + R));
    const y0 = Math.max(0, Math.floor(c.cy - R)); const y1 = Math.min(h - 1, Math.ceil(c.cy + R));
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const d = Math.hypot(x + 0.5 - c.cx, y + 0.5 - c.cy);
      const wgt = 1 - smoothstep(c.r * 0.9, c.r * 1.3, d);
      if (wgt <= 0) continue;
      const p = (y * w + x) * 4; const r = o[p]; const g = o[p + 1]; const b = o[p + 2];
      const dom = r / (Math.max(g, b) + 1);
      const redness = smoothstep(1.3, 1.9, dom) * smoothstep(45, 90, r);
      const m = redness * wgt * a;
      if (m <= 0.01) continue;
      const target = (g + b) / 2 * 0.8;
      o[p] = r + (target - r) * m; o[p + 1] = g * (1 - 0.15 * m); o[p + 2] = b * (1 - 0.15 * m);
      fixed += 1;
    }
  }
  out.fixed = fixed;
  return out;
}

/** Gentle lift of the face with a soft oval falloff (brightens shadows more than highlights). */
export function faceLighting(img, masks, { amount = 20 } = {}) {
  const a = clamp01(amount / 100);
  if (a <= 0) return cloneImage(img);
  const { width: w } = img; const { center, faceWidth: fw, faceHeight: fh, oval } = masks;
  const out = cloneImage(img); const o = out.data;
  for (let i = 0, p = 0; i < oval.length; i += 1, p += 4) {
    if (oval[i] <= 0.01) continue;
    const x = i % w; const y = (i - x) / w;
    const dx = (x - center.x) / (fw * 0.55); const dy = (y - center.y) / (fh * 0.55);
    const fall = Math.exp(-(dx * dx + dy * dy) * 1.1) * oval[i];
    const gain = 1 + 0.18 * a * fall;
    for (let c = 0; c < 3; c += 1) { const v = o[p + c] * gain; o[p + c] = v + 22 * a * fall * (1 - v / 255); }
  }
  return out;
}

/** Lip colour (hue/saturation tint that keeps the lips' own light and texture) and cheek blush. */
export function applyMakeup(img, masks, skin, { lipColor = '#c2185b', lipAmount = 0, blushColor = '#e57373', blushAmount = 0 } = {}) {
  const out = cloneImage(img); const o = out.data;
  const la = clamp01(lipAmount / 100); const ba = clamp01(blushAmount / 100);
  if (la > 0) {
    const [hT, sT, lT] = rgbToHsl(...parseColor(lipColor, [194, 24, 91]));
    const ring = masks.lipRing;
    for (let i = 0, p = 0; i < ring.length; i += 1, p += 4) {
      if (ring[i] <= 0.02) continue;
      const [, s, l] = rgbToHsl(o[p], o[p + 1], o[p + 2]);
      const keepHighlight = 1 - smoothstep(0.72, 0.95, l) * 0.6;
      const m = Math.min(1, ring[i] * 1.3) * la * 0.9 * keepHighlight;
      const [nr, ng, nb] = hslToRgb(hT, Math.min(1, Math.max(sT * 0.9, s * 0.5)), l + (lT - l) * 0.3 * la);
      o[p] = lerp(o[p], nr, m); o[p + 1] = lerp(o[p + 1], ng, m); o[p + 2] = lerp(o[p + 2], nb, m);
    }
  }
  if (ba > 0) {
    const [br, bg, bb] = parseColor(blushColor, [229, 115, 115]);
    const cheeks = masks.cheeks;
    for (let i = 0, p = 0; i < cheeks.length; i += 1, p += 4) {
      const m = cheeks[i] * Math.min(1, skin[i] * 2 + 0.0) * ba * 0.55;
      if (m <= 0.003) continue;
      const L = lumaOf(o[p], o[p + 1], o[p + 2]);
      const tr = br; const tg = bg; const tb = bb;
      const Lt = lumaOf(tr, tg, tb) || 1;
      const k = (L / Lt) * 0.6 + 0.4; // tint with the skin's own shading
      o[p] = lerp(o[p], Math.min(255, tr * k), m); o[p + 1] = lerp(o[p + 1], Math.min(255, tg * k), m); o[p + 2] = lerp(o[p + 2], Math.min(255, tb * k), m);
    }
  }
  return out;
}

export const RETOUCH_DEFAULTS = Object.freeze({
  smoothing: 45, textureKeep: 35, blemish: 50, eyes: 25, teeth: 30, redEye: 40, lighting: 15,
  lipAmount: 0, lipColor: '#c2185b', blushAmount: 0, blushColor: '#e57373',
});

/**
 * Retouch every face. `faces`: array of landmark arrays ({x,y} in the picture's pixel space).
 * Each face is processed in its own window, so a 12-megapixel photo costs only the face's pixels.
 * Returns { image, report: [{ faceIndex, spots, ... }] }.
 */
export function retouchFaces(img, faces, options = {}) {
  const v = { ...RETOUCH_DEFAULTS, ...options };
  const current = cloneImage(img);
  const report = [];
  faces.forEach((lm, faceIndex) => {
    if (!validLandmarks(lm)) return;
    const win = faceWindow(lm, img.width, img.height, 0.2);
    const crop = cropPixels(current, win);
    const local = shiftLandmarks(lm, win.x, win.y);
    const masks = buildFaceMasks(local, win.width, win.height);
    const skin = gateSkinByColour(crop, masks.skin);
    let work = crop;
    let spots = 0;
    if (v.blemish > 0) { const r = reduceBlemishes(work, skin, masks.faceWidth, { strength: v.blemish }); work = r.image; spots = r.spots; }
    if (v.smoothing > 0) work = smoothSkin(work, skin, masks.faceWidth, { strength: v.smoothing, keep: v.textureKeep });
    if (v.redEye > 0) work = fixRedEye(work, masks, { amount: v.redEye });
    if (v.eyes > 0) work = brightenEyes(work, masks, { amount: v.eyes });
    if (v.teeth > 0) work = whitenTeeth(work, masks, { amount: v.teeth });
    if (v.lighting > 0) work = faceLighting(work, masks, { amount: v.lighting });
    if (v.lipAmount > 0 || v.blushAmount > 0) work = applyMakeup(work, masks, skin, v);
    pastePixels(current, work, win);
    report.push({ faceIndex, spots, window: win });
  });
  return { image: current, report };
}

export function cropPixels(img, { x, y, width, height }) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const s = ((y + row) * img.width + x) * 4;
    out.set(img.data.subarray(s, s + width * 4), row * width * 4);
  }
  return { data: out, width, height };
}

export function pastePixels(dst, src, { x, y, width, height }) {
  for (let row = 0; row < height; row += 1) {
    dst.data.set(src.data.subarray(row * width * 4, (row + 1) * width * 4), ((y + row) * dst.width + x) * 4);
  }
}
