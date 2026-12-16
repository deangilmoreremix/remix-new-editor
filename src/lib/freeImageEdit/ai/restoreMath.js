/**
 * Low-light enhance and old-photo clean-up. These are classic image-processing
 * algorithms (NOT AI): median-difference speck detection, gray-world / white-patch
 * colour balance, a guided filter for noise, a shadow-weighted gamma lift. They
 * clean and balance a picture; they cannot invent detail that is not there.
 * Pure functions of a `{data,width,height}` picture.
 */
import { cloneImage, autoEnhance, mixImages, clamp255 } from '../pixels.js';
import { guidedFilter, boxBlur, dilateField, labelComponents, median, smoothstep, clamp01 } from './fieldMath.js';

const lumaOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Median of the 5x5 luma window at (x,y) (edge clamped); `buf` is left sorted. */
function median5(y, w, h, x0, y0, buf) {
  let k = 0;
  for (let dy = -2; dy <= 2; dy += 1) {
    const yy = Math.min(h - 1, Math.max(0, y0 + dy));
    for (let dx = -2; dx <= 2; dx += 1) buf[k++] = y[yy * w + Math.min(w - 1, Math.max(0, x0 + dx))];
  }
  for (let i = 1; i < 25; i += 1) { const v = buf[i]; let j = i - 1; while (j >= 0 && buf[j] > v) { buf[j + 1] = buf[j]; j -= 1; } buf[j + 1] = v; }
  return buf[12];
}

/**
 * Remove small bright/dark specks (dust) and thin scratches: a pixel that differs a lot from the
 * median of its neighbourhood, in a small or thin shape, is replaced by the median colour of the
 * untouched pixels around it. strength 0..100. Returns { image, specks }.
 */
export function removeSpecks(img, { strength = 50 } = {}) {
  const s = clamp01(strength / 100);
  if (s <= 0) return { image: cloneImage(img), specks: 0 };
  const { width: w, height: h, data } = img; const n = w * h;
  const Y = new Float32Array(n); for (let i = 0, p = 0; i < n; i += 1, p += 4) Y[i] = lumaOf(data[p], data[p + 1], data[p + 2]);
  const T = 62 - 48 * s; // strength 100 -> 14 levels, 50 -> 38, 1 -> 62
  const near = boxBlur(Y, w, h, 2);
  const buf = new Float32Array(25); const flag = new Uint8Array(n);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x;
    if (Math.abs(Y[i] - near[i]) < T * 0.4) continue; // cheap pre-test: most pixels stop here
    const med = median5(Y, w, h, x, y, buf);
    const d = Math.abs(Y[i] - med);
    if (d <= T) continue;
    // a real speck stands out from a QUIET neighbourhood; in a textured one (hair, fabric, foliage) it is just texture
    let mad = 0; for (let k = 0; k < 25; k += 1) mad += Math.abs(buf[k] - med);
    if (d > 3.2 * (mad / 24)) flag[i] = 1;
  }
  const maxArea = Math.max(16, Math.round(n * 0.00002));
  const comps = labelComponents(flag, w, h).filter((c) => {
    const bw = c.x1 - c.x0 + 1; const bh = c.y1 - c.y0 + 1; const len = Math.max(bw, bh); const area = c.pixels.length;
    return area <= maxArea || (len >= 6 && area / len <= 3.2 && len < Math.max(w, h) * 0.6);
  });
  if (!comps.length) return { image: cloneImage(img), specks: 0 };
  const sel = new Float32Array(n); for (const c of comps) for (const p of c.pixels) sel[p] = 1;
  const wide = dilateField(sel, w, h, 1); // cover the soft rim of the speck too
  const out = cloneImage(img); const o = out.data;
  const R = 4; const rr = []; const gg = []; const bb = [];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x;
    if (!wide[i]) continue;
    rr.length = 0; gg.length = 0; bb.length = 0;
    for (let dy = -R; dy <= R; dy += 1) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -R; dx <= R; dx += 1) {
        const xx = x + dx; if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx; if (wide[j]) continue;
        rr.push(data[j * 4]); gg.push(data[j * 4 + 1]); bb.push(data[j * 4 + 2]);
      }
    }
    if (rr.length < 6) continue;
    o[i * 4] = median(rr); o[i * 4 + 1] = median(gg); o[i * 4 + 2] = median(bb);
  }
  return { image: out, specks: comps.length };
}

/** Per-channel gain for a colour balance. Returns [gR, gG, gB]. */
export function colourCastGains(img, method = 'Gray-world') {
  const { data } = img; const n = data.length / 4;
  const gray = (() => {
    let r = 0; let g = 0; let b = 0; let c = 0;
    for (let i = 0; i < data.length; i += 4) { const l = lumaOf(data[i], data[i + 1], data[i + 2]); if (l < 10 || l > 245) continue; r += data[i]; g += data[i + 1]; b += data[i + 2]; c += 1; }
    if (!c) return [1, 1, 1];
    const m = [r / c, g / c, b / c]; const t = (m[0] + m[1] + m[2]) / 3;
    return m.map((v) => t / Math.max(1, v));
  })();
  const white = (() => {
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    for (let i = 0; i < data.length; i += 4) { hist[0][data[i]] += 1; hist[1][data[i + 1]] += 1; hist[2][data[i + 2]] += 1; }
    const top = hist.map((hst) => { let acc = 0; for (let v = 255; v >= 0; v -= 1) { acc += hst[v]; if (acc >= n * 0.01) return Math.max(1, v); } return 255; });
    const t = Math.max(...top);
    return top.map((v) => t / v);
  })();
  const g = method === 'White patch' ? white : method === 'Gray-world' ? gray : gray.map((v, i) => Math.sqrt(v * white[i]));
  return g.map((v) => Math.min(1.7, Math.max(0.6, v)));
}

/** Remove a colour cast (yellowed/blue-tinted print, wrong white balance). amount 0..100. */
export function removeColourCast(img, { method = 'Auto', amount = 80 } = {}) {
  const k = clamp01(amount / 100);
  if (k <= 0 || method === 'Off') return cloneImage(img);
  const gains = colourCastGains(img, method).map((g) => 1 + (g - 1) * k);
  const out = cloneImage(img); const o = out.data;
  for (let i = 0; i < o.length; i += 4) { o[i] = clamp255(o[i] * gains[0]); o[i + 1] = clamp255(o[i + 1] * gains[1]); o[i + 2] = clamp255(o[i + 2] * gains[2]); }
  return out;
}

/**
 * Brighten a dark photo and clean its noise. Works in YCbCr: luminance noise is reduced with a
 * guided filter, colour speckle (chroma noise) with a stronger, luminance-guided filter, then the
 * shadows are lifted with a gamma curve that leaves highlights alone.
 * lift, lumaNoise, colorNoise: 0..100.
 */
export function lowLightEnhance(img, { lift = 50, lumaNoise = 40, colorNoise = 50 } = {}) {
  const a = clamp01(lift / 100); const ln = clamp01(lumaNoise / 100); const cn = clamp01(colorNoise / 100);
  if (a <= 0 && ln <= 0 && cn <= 0) return cloneImage(img);
  const { width: w, height: h, data } = img; const n = w * h;
  const Y = new Float32Array(n); const Cb = new Float32Array(n); const Cr = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    const r = data[p]; const g = data[p + 1]; const b = data[p + 2];
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b; Cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b; Cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  const rad = Math.max(2, Math.round(Math.min(w, h) * 0.004));
  // noise matters more the more the picture is going to be amplified
  const gainBoost = 1 + a * 1.5;
  if (ln > 0) {
    const Yd = guidedFilter(Y, Y, w, h, rad, (3 + 14 * ln * gainBoost) ** 2);
    for (let i = 0; i < n; i += 1) Y[i] += (Yd[i] - Y[i]) * Math.min(1, ln * 1.2);
  }
  if (cn > 0) {
    const cr2 = rad * 2; const eps = (4 + 30 * cn) ** 2;
    const Cbd = guidedFilter(Y, Cb, w, h, cr2, eps); const Crd = guidedFilter(Y, Cr, w, h, cr2, eps);
    for (let i = 0; i < n; i += 1) { Cb[i] += (Cbd[i] - Cb[i]) * cn; Cr[i] += (Crd[i] - Cr[i]) * cn; }
  }
  const gamma = 1 / (1 + 1.3 * a);
  const out = cloneImage(img); const o = out.data;
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    let y = Y[i]; let cb = Cb[i]; let cr = Cr[i];
    if (a > 0) {
      const lifted = 255 * ((Math.max(0, y) / 255) ** gamma);
      const protect = 1 - smoothstep(0.55, 0.95, y / 255) * 0.85; // leave highlights alone
      const ny = y + (lifted - y) * protect;
      const ratio = ny / Math.max(y, 4);
      const sat = Math.min(1.5, 1 + (ratio - 1) * 0.35); // some colour comes back with the light, but noise colour is not blown up
      y = ny; cb *= sat; cr *= sat;
    }
    o[p] = clamp255(y + 1.402 * cr); o[p + 1] = clamp255(y - 0.344136 * cb - 0.714136 * cr); o[p + 2] = clamp255(y + 1.772 * cb);
  }
  return out;
}

export const RESTORE_DEFAULTS = Object.freeze({ lowLight: 0, lumaNoise: 25, colorNoise: 40, scratches: 40, castMethod: 'Auto', castAmount: 80, fade: 0 });

/** The whole "Restore Old Photo" pipeline: specks -> colour cast -> faded contrast -> low-light + noise. */
export function restorePhoto(img, values = {}) {
  const v = { ...RESTORE_DEFAULTS, ...values };
  const num = (x, d) => { const k = Number(x); return Number.isFinite(k) ? k : d; };
  let o = img;
  if (num(v.scratches, 0) > 0) o = removeSpecks(o, { strength: num(v.scratches, 0) }).image;
  if (v.castMethod && v.castMethod !== 'Off' && num(v.castAmount, 0) > 0) o = removeColourCast(o, { method: v.castMethod, amount: num(v.castAmount, 0) });
  if (num(v.fade, 0) > 0) o = mixImages(o, autoEnhance(o, { clip: 0.01 }), num(v.fade, 0));
  if (num(v.lowLight, 0) > 0 || num(v.lumaNoise, 0) > 0 || num(v.colorNoise, 0) > 0) o = lowLightEnhance(o, { lift: num(v.lowLight, 0), lumaNoise: num(v.lumaNoise, 0), colorNoise: num(v.colorNoise, 0) });
  return o === img ? cloneImage(img) : o;
}
