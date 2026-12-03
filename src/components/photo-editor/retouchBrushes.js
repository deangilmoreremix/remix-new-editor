/**
 * Pure per-dab pixel maths for the retouch brushes. Everything works on pictures
 * `{ data: Uint8ClampedArray (RGBA), width, height }` and mutates the destination in place.
 *
 * Each dab function takes the dab centre (cx, cy in pixel space) and an options object with
 * `radius`, `hardness` (0..1, share of the radius that is fully opaque) and optionally
 * `weight(x, y) -> 0..1` (an active selection). It returns the dirty rectangle
 * `{ x0, y0, x1, y1 }` (x1/y1 exclusive) or `null` when nothing was touched.
 */
import { rgbToHsl, hslToRgb } from '../../lib/freeImageEdit/pixels.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Brush profile: 1 inside `hardness * radius`, smooth fall-off to 0 at `radius`. */
export function falloff(d, radius, hardness = 0.5) {
  if (d >= radius) return 0;
  const inner = radius * clamp(hardness, 0, 0.999);
  if (d <= inner) return 1;
  const t = (d - inner) / (radius - inner);
  return 1 - t * t * (3 - 2 * t);
}

/** Integer rectangle covering a dab (clipped to the picture, x1/y1 exclusive). */
export function dabRect(pic, cx, cy, radius, pad = 0) {
  const r = Math.ceil(radius) + pad;
  const x0 = Math.max(0, Math.floor(cx) - r); const y0 = Math.max(0, Math.floor(cy) - r);
  const x1 = Math.min(pic.width, Math.floor(cx) + r + 1); const y1 = Math.min(pic.height, Math.floor(cy) + r + 1);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

export const unionRect = (a, b) => (!a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/** Per-pixel brush weight (profile x selection), 0 outside the radius. */
function dabWeight(x, y, cx, cy, o) {
  const dx = x + 0.5 - cx; const dy = y + 0.5 - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= o.radius * o.radius) return 0;
  const w = falloff(Math.sqrt(d2), o.radius, o.hardness ?? 0.5);
  if (w <= 0) return 0;
  return o.weight ? w * clamp(o.weight(x, y), 0, 1) : w;
}

/** Premultiplied-alpha lerp of one pixel towards (r, g, b, a). */
export function lerpPixel(d, i, r, g, b, a, w) {
  const da = d[i + 3];
  if (da === 255 && a === 255) {
    d[i] += (r - d[i]) * w; d[i + 1] += (g - d[i + 1]) * w; d[i + 2] += (b - d[i + 2]) * w;
    return;
  }
  const na = da + (a - da) * w;
  if (na <= 0.0001) { d[i + 3] = 0; return; }
  const pr = d[i] * da + (r * a - d[i] * da) * w;
  const pg = d[i + 1] * da + (g * a - d[i + 1] * da) * w;
  const pb = d[i + 2] * da + (b * a - d[i + 2] * da) * w;
  d[i] = pr / na; d[i + 1] = pg / na; d[i + 2] = pb / na; d[i + 3] = na;
}

/** Running-sum box blur of a rectangle of `pic` (edge pixels replicated). Returns Float32Array w*h*3. */
export function boxBlurRegion(pic, x0, y0, w, h, br) {
  const { data, width, height } = pic;
  const r = Math.max(0, Math.round(br));
  const tmp = new Float32Array(w * (h + 2 * r) * 3);
  const win = 2 * r + 1;
  const cx = (x) => (x < 0 ? 0 : x >= width ? width - 1 : x);
  const cy = (y) => (y < 0 ? 0 : y >= height ? height - 1 : y);
  for (let ty = 0; ty < h + 2 * r; ty += 1) {
    const row = cy(y0 - r + ty) * width;
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let k = -r; k <= r; k += 1) sum += data[(row + cx(x0 + k)) * 4 + c];
      for (let x = 0; x < w; x += 1) {
        tmp[(ty * w + x) * 3 + c] = sum / win;
        sum += data[(row + cx(x0 + x + r + 1)) * 4 + c] - data[(row + cx(x0 + x - r)) * 4 + c];
      }
    }
  }
  const out = new Float32Array(w * h * 3);
  for (let x = 0; x < w; x += 1) {
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let k = 0; k < win; k += 1) sum += tmp[(k * w + x) * 3 + c];
      for (let y = 0; y < h; y += 1) {
        out[(y * w + x) * 3 + c] = sum / win;
        sum += tmp[((y + win) * w + x) * 3 + c] - tmp[(y * w + x) * 3 + c];
      }
    }
  }
  return out;
}

// ── clone ────────────────────────────────────────────────────────────────
/** Copy pixels from `src` at (x + offsetX, y + offsetY) into `dst` under the brush. */
export function dabClone(dst, src, cx, cy, o) {
  const rect = dabRect(dst, cx, cy, o.radius);
  if (!rect) return null;
  const opacity = o.opacity ?? 1;
  const ox = Math.round(o.offsetX); const oy = Math.round(o.offsetY);
  const d = dst.data; const s = src.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    const sy = y + oy; if (sy < 0 || sy >= src.height) continue;
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const sx = x + ox; if (sx < 0 || sx >= src.width) continue;
      const w = dabWeight(x, y, cx, cy, o) * opacity;
      if (w <= 0) continue;
      const si = (sy * src.width + sx) * 4;
      lerpPixel(d, (y * dst.width + x) * 4, s[si], s[si + 1], s[si + 2], s[si + 3], w);
      touched = true;
    }
  }
  return touched ? rect : null;
}

// ── heal ─────────────────────────────────────────────────────────────────
/**
 * Healing: the source's fine detail (pixel minus its local average) is added on top of the
 * destination's own local average, so texture is copied but colour and brightness stay the
 * target's. `blur` is the low-pass radius in px (default a third of the brush radius).
 */
export function dabHeal(dst, src, cx, cy, o) {
  const rect = dabRect(dst, cx, cy, o.radius);
  if (!rect) return null;
  const opacity = o.opacity ?? 1;
  const ox = Math.round(o.offsetX); const oy = Math.round(o.offsetY);
  const br = Math.max(1, Math.round(o.blur ?? o.radius / 3));
  const w = rect.x1 - rect.x0; const h = rect.y1 - rect.y0;
  const lowDst = boxBlurRegion(dst, rect.x0, rect.y0, w, h, br);
  const lowSrc = boxBlurRegion(src, rect.x0 + ox, rect.y0 + oy, w, h, br);
  const d = dst.data; const s = src.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    const sy = y + oy; if (sy < 0 || sy >= src.height) continue;
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const sx = x + ox; if (sx < 0 || sx >= src.width) continue;
      const wt = dabWeight(x, y, cx, cy, o) * opacity;
      if (wt <= 0) continue;
      const si = (sy * src.width + sx) * 4;
      if (s[si + 3] === 0) continue;
      const li = ((y - rect.y0) * w + (x - rect.x0)) * 3;
      const di = (y * dst.width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const target = clamp(lowDst[li + c] + (s[si + c] - lowSrc[li + c]), 0, 255);
        d[di + c] += (target - d[di + c]) * wt;
      }
      touched = true;
    }
  }
  return touched ? rect : null;
}

/**
 * Spot heal: fill the disc under the brush from the ring of pixels just outside it
 * (inverse-distance weighting of ring samples, a cheap local inpainting). No model needed.
 */
export function spotHeal(pic, cx, cy, o) {
  const r = o.radius;
  const rect = dabRect(pic, cx, cy, r);
  if (!rect) return null;
  const samples = [];
  const N = 48;
  [1.18, 1.5].forEach((k) => {
    for (let i = 0; i < N; i += 1) {
      const a = (i / N) * Math.PI * 2 + (k > 1.3 ? Math.PI / N : 0);
      const sx = Math.round(cx + Math.cos(a) * r * k - 0.5); const sy = Math.round(cy + Math.sin(a) * r * k - 0.5);
      if (sx < 0 || sy < 0 || sx >= pic.width || sy >= pic.height) continue;
      const i4 = (sy * pic.width + sx) * 4;
      samples.push([sx + 0.5, sy + 0.5, pic.data[i4], pic.data[i4 + 1], pic.data[i4 + 2], pic.data[i4 + 3]]);
    }
  });
  if (!samples.length) return null;
  const fills = [];
  const d = pic.data;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const wt = dabWeight(x, y, cx, cy, { ...o, hardness: o.hardness ?? 0.75 }) * (o.opacity ?? 1);
      if (wt <= 0) continue;
      let sw = 0; let r0 = 0; let g0 = 0; let b0 = 0; let a0 = 0;
      for (let k = 0; k < samples.length; k += 1) {
        const s = samples[k];
        const dx = s[0] - (x + 0.5); const dy = s[1] - (y + 0.5);
        const q = 1 / (dx * dx + dy * dy + 1);
        const wq = q * q;
        sw += wq; r0 += s[2] * wq; g0 += s[3] * wq; b0 += s[4] * wq; a0 += s[5] * wq;
      }
      fills.push([(y * pic.width + x) * 4, r0 / sw, g0 / sw, b0 / sw, a0 / sw, wt]);
    }
  }
  fills.forEach(([i, r1, g1, b1, a1, wt]) => lerpPixel(d, i, r1, g1, b1, a1, wt));
  return fills.length ? rect : null;
}

// ── dodge & burn ─────────────────────────────────────────────────────────
export const DODGE_GAIN = 0.04;

/** 0..1 weight of a luminance for the tonal range. */
export function rangeWeight(l, range) {
  if (range === 'shadows') return clamp(1 - l / 0.55, 0, 1);
  if (range === 'highlights') return clamp((l - 0.45) / 0.55, 0, 1);
  return clamp(1 - Math.abs(l - 0.5) / 0.5, 0, 1); // midtones
}

/** mode: 'dodge' (lighten) | 'burn' (darken); range: shadows | midtones | highlights; exposure 0..1. */
export function dabDodgeBurn(pic, cx, cy, o) {
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const exposure = clamp(o.exposure ?? 0.5, 0, 1);
  const dodge = o.mode !== 'burn';
  const d = pic.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const w = dabWeight(x, y, cx, cy, o);
      if (w <= 0) continue;
      const i = (y * pic.width + x) * 4;
      if (d[i + 3] === 0) continue;
      const a = w * exposure * DODGE_GAIN * rangeWeight(lum(d[i], d[i + 1], d[i + 2]), o.range || 'midtones');
      if (a <= 0) continue;
      for (let c = 0; c < 3; c += 1) d[i + c] = dodge ? d[i + c] + (255 - d[i + c]) * a : d[i + c] * (1 - a);
      touched = true;
    }
  }
  return touched ? rect : null;
}

// ── smudge ───────────────────────────────────────────────────────────────
export const createSmudge = () => ({ carry: null, size: 0, x0: 0, y0: 0 });

/** Finger painting: the brush carries the colour it picked up and drags it along the stroke. */
export function dabSmudge(pic, st, cx, cy, o) {
  const r = Math.ceil(o.radius); const size = r * 2 + 1;
  const x0 = Math.round(cx) - r; const y0 = Math.round(cy) - r;
  const strength = clamp(o.strength ?? 0.5, 0, 1);
  const d = pic.data;
  const read = (x, y, c) => { const xx = clamp(x, 0, pic.width - 1); const yy = clamp(y, 0, pic.height - 1); return d[(yy * pic.width + xx) * 4 + c]; };
  if (!st.carry || st.size !== size) {
    st.size = size; st.carry = new Float32Array(size * size * 4);
    for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) for (let c = 0; c < 4; c += 1) st.carry[(j * size + i) * 4 + c] = read(x0 + i, y0 + j, c);
    return null; // the first dab only picks colour up
  }
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const keep = clamp(0.55 + strength * 0.4, 0, 0.97);
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const ix = x - x0; const iy = y - y0;
      if (ix < 0 || iy < 0 || ix >= size || iy >= size) continue;
      const ci = (iy * size + ix) * 4;
      const w = dabWeight(x, y, cx, cy, o) * strength;
      const i = (y * pic.width + x) * 4;
      if (w > 0) {
        const cr = st.carry;
        const before = [d[i], d[i + 1], d[i + 2], d[i + 3]];
        lerpPixel(d, i, cr[ci], cr[ci + 1], cr[ci + 2], cr[ci + 3], w);
        for (let c = 0; c < 4; c += 1) cr[ci + c] = cr[ci + c] * keep + before[c] * (1 - keep);
        touched = true;
      }
    }
  }
  return touched ? rect : null;
}

// ── blur & sharpen ───────────────────────────────────────────────────────
const detailRadius = (o) => Math.max(1, Math.min(8, Math.round(o.detail ?? o.radius * 0.18)));

export function dabBlur(pic, cx, cy, o) {
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const strength = clamp(o.strength ?? 0.5, 0, 1);
  const w = rect.x1 - rect.x0; const h = rect.y1 - rect.y0;
  const low = boxBlurRegion(pic, rect.x0, rect.y0, w, h, detailRadius(o));
  const d = pic.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const wt = dabWeight(x, y, cx, cy, o) * strength;
      if (wt <= 0) continue;
      const i = (y * pic.width + x) * 4; const li = ((y - rect.y0) * w + (x - rect.x0)) * 3;
      for (let c = 0; c < 3; c += 1) d[i + c] += (low[li + c] - d[i + c]) * wt;
      touched = true;
    }
  }
  return touched ? rect : null;
}

export function dabSharpen(pic, cx, cy, o) {
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const strength = clamp(o.strength ?? 0.5, 0, 1);
  const w = rect.x1 - rect.x0; const h = rect.y1 - rect.y0;
  const low = boxBlurRegion(pic, rect.x0, rect.y0, w, h, detailRadius(o));
  const d = pic.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const wt = dabWeight(x, y, cx, cy, o) * strength;
      if (wt <= 0) continue;
      const i = (y * pic.width + x) * 4; const li = ((y - rect.y0) * w + (x - rect.x0)) * 3;
      for (let c = 0; c < 3; c += 1) d[i + c] = clamp(d[i + c] + (d[i + c] - low[li + c]) * wt * 0.8, 0, 255);
      touched = true;
    }
  }
  return touched ? rect : null;
}

// ── colour replacement ───────────────────────────────────────────────────
/**
 * Replace the hue/saturation of pixels close in colour to `sample` ([r,g,b], taken where the stroke
 * started) with those of `color` ([r,g,b]); each pixel keeps its own lightness (Photoshop "Color" mode).
 * `tolerance` 0..100 is the colour distance (% of the RGB diagonal) that still counts as a match.
 */
export function dabColorReplace(pic, cx, cy, o) {
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const opacity = o.opacity ?? 1;
  const sample = o.sample || [0, 0, 0];
  const tol = clamp(o.tolerance ?? 30, 0, 100) / 100 * 441.67;
  const [th, ts] = rgbToHsl(o.color[0], o.color[1], o.color[2]);
  const d = pic.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const wt = dabWeight(x, y, cx, cy, o) * opacity;
      if (wt <= 0) continue;
      const i = (y * pic.width + x) * 4;
      if (d[i + 3] === 0) continue;
      const dist = Math.hypot(d[i] - sample[0], d[i + 1] - sample[1], d[i + 2] - sample[2]);
      if (dist > tol) continue;
      const match = tol <= 0 ? 1 : clamp((tol - dist) / (tol * 0.35 + 1), 0, 1);
      const [, , l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      const [nr, ng, nb] = hslToRgb(th, ts, l);
      const k = wt * match;
      d[i] += (nr - d[i]) * k; d[i + 1] += (ng - d[i + 1]) * k; d[i + 2] += (nb - d[i + 2]) * k;
      touched = true;
    }
  }
  return touched ? rect : null;
}

// ── soft eraser ──────────────────────────────────────────────────────────
export function dabErase(pic, cx, cy, o) {
  const rect = dabRect(pic, cx, cy, o.radius);
  if (!rect) return null;
  const opacity = o.opacity ?? 1;
  const d = pic.data;
  let touched = false;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const wt = dabWeight(x, y, cx, cy, o) * opacity;
      if (wt <= 0) continue;
      const i = (y * pic.width + x) * 4 + 3;
      d[i] *= 1 - wt;
      touched = true;
    }
  }
  return touched ? rect : null;
}

/** Mean RGB of a rectangle (test/diagnostic helper). */
export function meanColor(pic, x0 = 0, y0 = 0, x1 = pic.width, y1 = pic.height) {
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { const i = (y * pic.width + x) * 4; r += pic.data[i]; g += pic.data[i + 1]; b += pic.data[i + 2]; n += 1; }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}
