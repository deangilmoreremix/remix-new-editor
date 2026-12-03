/**
 * Free image editing — pixel engine.
 *
 * Pure functions on plain `{ data, width, height }` objects (data is an RGBA
 * Uint8ClampedArray, exactly what canvas getImageData returns). No DOM, no
 * network: runs in the browser, a Worker, or Node tests.
 *
 * Every function returns a NEW image and never changes its input, so the
 * editor can keep the original and re-run with different settings.
 */

// ── helpers ────────────────────────────────────────────────────────────────

export const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

export const MAX_PIXELS = 200e6;

export function createImage(width, height, fill = [0, 0, 0, 0]) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0 || width * height > MAX_PIXELS) throw new Error('That picture is too large to process in the browser.');
  const data = new Uint8ClampedArray(width * height * 4);
  if (fill) for (let i = 0; i < data.length; i += 4) { data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; data[i + 3] = fill[3]; }
  return { data, width, height };
}

export const cloneImage = (img) => ({ data: new Uint8ClampedArray(img.data), width: img.width, height: img.height });

/** Small deterministic random generator (so grain/glitch are repeatable). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseColor(input, fallback = [0, 0, 0]) {
  if (Array.isArray(input)) return input.slice(0, 3).map((v) => clamp255(Number(v) || 0));
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(input || '').trim());
  if (!m) return fallback;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0; let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) { const v = l * 255; return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Blend `filtered` over `original` by amount 0..100 (100 = fully filtered). */
export function mixImages(original, filtered, amount = 100) {
  const t = clamp01(amount / 100);
  if (t >= 1) return filtered;
  const out = cloneImage(original);
  const a = original.data; const b = filtered.data; const o = out.data;
  for (let i = 0; i < o.length; i += 1) o[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

// ── tone & colour adjustments ──────────────────────────────────────────────

export const ADJUST_DEFAULTS = Object.freeze({
  exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0,
  saturation: 0, vibrance: 0, temperature: 0, tint: 0, hue: 0, gamma: 1,
  blackPoint: 0, whitePoint: 100, red: 0, green: 0, blue: 0,
});

/**
 * Tone and colour adjustments in one pass.
 * exposure/brightness/contrast/highlights/shadows/saturation/vibrance/
 * temperature/tint/red/green/blue: -100..100 (0 = unchanged); hue: -180..180
 * degrees; gamma: 0.2..3 (1 = unchanged); blackPoint/whitePoint: 0..100 (%).
 */
export function adjustImage(img, params = {}) {
  const p = { ...ADJUST_DEFAULTS, ...params };
  const out = cloneImage(img);
  const d = out.data;
  const bp = clamp01(p.blackPoint / 100);
  const wp = Math.max(bp + 0.01, clamp01(p.whitePoint / 100));
  const invGamma = 1 / Math.max(0.05, p.gamma);
  const exposure = 2 ** (p.exposure / 50);
  const brightness = p.brightness / 200;
  const contrast = 1 + p.contrast / 100;
  const sh = p.shadows / 100; const hi = p.highlights / 100;
  const temp = p.temperature / 100; const tint = p.tint / 100;
  const sat = 1 + p.saturation / 100; const vib = p.vibrance / 100;
  const gains = [1 + p.red / 100, 1 + p.green / 100, 1 + p.blue / 100];
  const rad = (p.hue * Math.PI) / 180;
  const cosH = Math.cos(rad); const sinH = Math.sin(rad);
  // hue rotation matrix (luma-preserving)
  const m = [
    0.213 + cosH * 0.787 - sinH * 0.213, 0.715 - cosH * 0.715 - sinH * 0.715, 0.072 - cosH * 0.072 + sinH * 0.928,
    0.213 - cosH * 0.213 + sinH * 0.143, 0.715 + cosH * 0.285 + sinH * 0.140, 0.072 - cosH * 0.072 - sinH * 0.283,
    0.213 - cosH * 0.213 - sinH * 0.787, 0.715 - cosH * 0.715 + sinH * 0.715, 0.072 + cosH * 0.928 + sinH * 0.072,
  ];
  const doHue = p.hue !== 0;
  const doLevels = bp > 0 || wp < 1 || p.gamma !== 1;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] / 255; let g = d[i + 1] / 255; let b = d[i + 2] / 255;
    if (doLevels) {
      r = clamp01((r - bp) / (wp - bp)) ** invGamma;
      g = clamp01((g - bp) / (wp - bp)) ** invGamma;
      b = clamp01((b - bp) / (wp - bp)) ** invGamma;
    }
    r *= exposure; g *= exposure; b *= exposure;
    r += brightness; g += brightness; b += brightness;
    r = (r - 0.5) * contrast + 0.5; g = (g - 0.5) * contrast + 0.5; b = (b - 0.5) * contrast + 0.5;
    if (sh || hi) {
      const l = clamp01(luma(r, g, b));
      const lift = sh * (1 - l) * (1 - l) * 0.5 + hi * l * l * 0.5; // shadows/highlights: + brightens that range, − darkens it
      r += lift; g += lift; b += lift;
    }
    if (temp || tint) {
      r += temp * 0.15; b -= temp * 0.15; g -= tint * 0.1; r += tint * 0.05; b += tint * 0.05;
    }
    r *= gains[0]; g *= gains[1]; b *= gains[2];
    if (doHue) {
      const nr = r * m[0] + g * m[1] + b * m[2];
      const ng = r * m[3] + g * m[4] + b * m[5];
      const nb = r * m[6] + g * m[7] + b * m[8];
      r = nr; g = ng; b = nb;
    }
    if (sat !== 1 || vib) {
      const gr = luma(r, g, b);
      let k = sat;
      if (vib) {
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        k *= 1 + vib * (1 - clamp01(spread));
      }
      r = gr + (r - gr) * k; g = gr + (g - gr) * k; b = gr + (b - gr) * k;
    }
    d[i] = clamp255(r * 255); d[i + 1] = clamp255(g * 255); d[i + 2] = clamp255(b * 255);
  }
  return out;
}

/** Auto contrast/colour: stretch each channel so 0.5%..99.5% spans the full range, then gentle contrast. */
export function autoEnhance(img, { clip = 0.005 } = {}) {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const d = img.data;
  const total = img.width * img.height;
  for (let i = 0; i < d.length; i += 4) { hist[0][d[i]] += 1; hist[1][d[i + 1]] += 1; hist[2][d[i + 2]] += 1; }
  const bounds = hist.map((h) => {
    let lo = 0; let hi = 255; let acc = 0;
    while (lo < 255 && (acc += h[lo]) < total * clip) lo += 1;
    acc = 0;
    while (hi > 0 && (acc += h[hi]) < total * clip) hi -= 1;
    return [lo, Math.max(lo + 1, hi)];
  });
  const out = cloneImage(img);
  const o = out.data;
  for (let i = 0; i < o.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      const [lo, hi] = bounds[c];
      o[i + c] = clamp255(((d[i + c] - lo) / (hi - lo)) * 255);
    }
  }
  return o.length ? out : img;
}

/** Replace colours near `fromHue` (degrees): shift to `toHue`, optionally change saturation/lightness. */
export function replaceColor(img, { fromHue = 0, toHue = 120, tolerance = 30, saturation = 0, lightness = 0, softness = 20 } = {}) {
  const out = cloneImage(img);
  const d = out.data;
  const tol = Math.max(1, tolerance);
  const soft = Math.max(0, softness);
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    if (s < 0.05) continue;
    let diff = Math.abs(h - fromHue) % 360;
    if (diff > 180) diff = 360 - diff;
    if (diff > tol + soft) continue;
    const w = diff <= tol ? 1 : 1 - (diff - tol) / Math.max(1, soft);
    const nh = h + (toHue - fromHue) * w;
    const ns = clamp01(s * (1 + (saturation / 100) * w));
    const nl = clamp01(l + (lightness / 100) * w * 0.5);
    const [r, g, b] = hslToRgb(nh, ns, nl);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return out;
}

/** Three-point tone curve: shadows/midtones/highlights output levels 0..100 (defaults are the diagonal). */
export function curvesImage(img, { shadows = 25, midtones = 50, highlights = 75 } = {}) {
  const pts = [[0, 0], [0.25, clamp01(shadows / 100)], [0.5, clamp01(midtones / 100)], [0.75, clamp01(highlights / 100)], [1, 1]];
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    const x = v / 255;
    let k = 0;
    while (k < pts.length - 2 && x > pts[k + 1][0]) k += 1;
    const [x0, y0] = pts[k]; const [x1, y1] = pts[k + 1];
    lut[v] = clamp255(lerp(y0, y1, (x - x0) / (x1 - x0)) * 255); // straight lines between points: the default is the identity
  }
  const out = cloneImage(img);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  return out;
}

/** Colour balance: push shadows / midtones / highlights toward a colour. Each is [r,g,b] -100..100. */
export function colorBalance(img, { shadows = [0, 0, 0], midtones = [0, 0, 0], highlights = [0, 0, 0] } = {}) {
  const out = cloneImage(img);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = luma(d[i], d[i + 1], d[i + 2]) / 255;
    const ws = (1 - l) * (1 - l); const wh = l * l; const wm = 1 - ws - wh;
    for (let c = 0; c < 3; c += 1) d[i + c] = clamp255(d[i + c] + (shadows[c] * ws + midtones[c] * wm + highlights[c] * wh) * 0.6);
  }
  return out;
}

// ── colour looks ───────────────────────────────────────────────────────────

export function grayscale(img, amount = 100) {
  const out = cloneImage(img); const d = out.data; const t = clamp01(amount / 100);
  for (let i = 0; i < d.length; i += 4) {
    const g = luma(d[i], d[i + 1], d[i + 2]);
    d[i] = lerp(d[i], g, t); d[i + 1] = lerp(d[i + 1], g, t); d[i + 2] = lerp(d[i + 2], g, t);
  }
  return out;
}

export function sepia(img, amount = 100) {
  const out = cloneImage(img); const d = out.data; const t = clamp01(amount / 100);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    d[i] = clamp255(lerp(r, 0.393 * r + 0.769 * g + 0.189 * b, t));
    d[i + 1] = clamp255(lerp(g, 0.349 * r + 0.686 * g + 0.168 * b, t));
    d[i + 2] = clamp255(lerp(b, 0.272 * r + 0.534 * g + 0.131 * b, t));
  }
  return out;
}

export function invert(img, amount = 100) {
  const out = cloneImage(img); const d = out.data; const t = clamp01(amount / 100);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c += 1) d[i + c] = lerp(d[i + c], 255 - d[i + c], t);
  return out;
}

export function posterize(img, levels = 4) {
  const n = Math.max(2, Math.min(32, Math.round(levels)));
  const step = 255 / (n - 1);
  const out = cloneImage(img); const d = out.data;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c += 1) d[i + c] = Math.round(Math.round(d[i + c] / 255 * (n - 1)) * step);
  return out;
}

export function threshold(img, level = 50) {
  const cut = clamp01(level / 100) * 255;
  const out = cloneImage(img); const d = out.data;
  for (let i = 0; i < d.length; i += 4) { const v = luma(d[i], d[i + 1], d[i + 2]) >= cut ? 255 : 0; d[i] = v; d[i + 1] = v; d[i + 2] = v; }
  return out;
}

/** Map shadows → colour A and highlights → colour B. */
export function duotone(img, { dark = '#1b1464', light = '#ffd36e', amount = 100 } = {}) {
  const a = parseColor(dark); const b = parseColor(light);
  const out = cloneImage(img); const d = out.data; const t = clamp01(amount / 100);
  for (let i = 0; i < d.length; i += 4) {
    const l = luma(d[i], d[i + 1], d[i + 2]) / 255;
    for (let c = 0; c < 3; c += 1) d[i + c] = lerp(d[i + c], lerp(a[c], b[c], l), t);
  }
  return out;
}

/** Faded, warm, slightly grainy "old photo" look. */
export function vintage(img, amount = 100) {
  const t = clamp01(amount / 100);
  let o = sepia(img, 55 * t);
  o = adjustImage(o, { contrast: -15 * t, saturation: -15 * t, brightness: 6 * t, temperature: 20 * t });
  o = curvesImage(o, { shadows: 25 + 8 * t, midtones: 50, highlights: 75 - 4 * t });
  return vignette(o, { amount: 35 * t, size: 70 });
}

/** Warm, high-contrast 70s look. */
export function retro(img, amount = 100) {
  const t = clamp01(amount / 100);
  let o = adjustImage(img, { contrast: 18 * t, saturation: 18 * t, temperature: 28 * t, tint: 8 * t, shadows: 10 * t });
  o = colorBalance(o, { shadows: [8 * t, 2 * t, -6 * t], highlights: [10 * t, 4 * t, -10 * t] });
  return o;
}

// ── blur, sharpen, convolution ─────────────────────────────────────────────

function boxBlurPass(src, dst, w, h, radius, horizontal) {
  const len = horizontal ? w : h; const lines = horizontal ? h : w;
  const stride = horizontal ? 4 : w * 4; const lineStride = horizontal ? w * 4 : 4;
  const win = radius * 2 + 1;
  for (let line = 0; line < lines; line += 1) {
    const base = line * lineStride;
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = -radius; k <= radius; k += 1) sum += src[base + Math.min(len - 1, Math.max(0, k)) * stride + c];
      for (let x = 0; x < len; x += 1) {
        dst[base + x * stride + c] = sum / win;
        const add = Math.min(len - 1, x + radius + 1); const rem = Math.max(0, x - radius);
        sum += src[base + add * stride + c] - src[base + rem * stride + c];
      }
    }
  }
}

/** Gaussian-like blur (three box passes). radius in pixels. */
export function gaussianBlur(img, radius = 4) {
  const r = Math.round(radius);
  if (r < 1) return cloneImage(img);
  const { width: w, height: h } = img;
  const a = new Uint8ClampedArray(img.data); const b = new Uint8ClampedArray(img.data.length);
  const box = Math.max(1, Math.round(r / 1.7));
  for (let pass = 0; pass < 3; pass += 1) {
    boxBlurPass(a, b, w, h, box, true); boxBlurPass(b, a, w, h, box, false);
  }
  return { data: a, width: w, height: h };
}

/** Sample the image at a fractional position with edge clamping (bilinear). */
export function sampleBilinear(img, x, y, out = [0, 0, 0, 0]) {
  const { width: w, height: h, data } = img;
  x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(x); const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1); const y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0; const fy = y - y0;
  for (let c = 0; c < 4; c += 1) {
    const top = data[(y0 * w + x0) * 4 + c] * (1 - fx) + data[(y0 * w + x1) * 4 + c] * fx;
    const bot = data[(y1 * w + x0) * 4 + c] * (1 - fx) + data[(y1 * w + x1) * 4 + c] * fx;
    out[c] = top * (1 - fy) + bot * fy;
  }
  return out;
}

/** Blur along a direction. length in px, angle in degrees. */
export function motionBlur(img, { length = 20, angle = 0 } = {}) {
  const n = Math.max(1, Math.round(length));
  const rad = (angle * Math.PI) / 180; const dx = Math.cos(rad); const dy = Math.sin(rad);
  const out = cloneImage(img); const o = out.data; const { width: w, height: h } = img;
  const px = [0, 0, 0, 0];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let k = 0; k < n; k += 1) {
        const t = k - (n - 1) / 2;
        sampleBilinear(img, x + dx * t, y + dy * t, px);
        r += px[0]; g += px[1]; b += px[2]; a += px[3];
      }
      const i = (y * w + x) * 4;
      o[i] = r / n; o[i + 1] = g / n; o[i + 2] = b / n; o[i + 3] = a / n;
    }
  }
  return out;
}

/** Disc-shaped (bokeh-like) blur. radius in px (capped for speed). */
export function lensBlur(img, radius = 6) {
  const r = Math.min(20, Math.max(1, Math.round(radius)));
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  const offsets = [];
  for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) if (dx * dx + dy * dy <= r * r) offsets.push([dx, dy]);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let s0 = 0; let s1 = 0; let s2 = 0; let s3 = 0;
      for (const [dx, dy] of offsets) {
        const xx = Math.min(w - 1, Math.max(0, x + dx)); const yy = Math.min(h - 1, Math.max(0, y + dy));
        const j = (yy * w + xx) * 4;
        s0 += data[j]; s1 += data[j + 1]; s2 += data[j + 2]; s3 += data[j + 3];
      }
      const i = (y * w + x) * 4; const n = offsets.length;
      o[i] = s0 / n; o[i + 1] = s1 / n; o[i + 2] = s2 / n; o[i + 3] = s3 / n;
    }
  }
  return out;
}

/** Keep a horizontal band sharp and blur the rest (miniature look). */
export function tiltShift(img, { blur = 8, position = 50, band = 25 } = {}) {
  const soft = gaussianBlur(img, blur);
  const out = cloneImage(img); const o = out.data; const { width: w, height: h } = img;
  const centre = clamp01(position / 100) * h; const half = Math.max(1, (clamp01(band / 100) * h) / 2); const fade = Math.max(1, h * 0.25);
  for (let y = 0; y < h; y += 1) {
    const dist = Math.max(0, Math.abs(y - centre) - half);
    const t = clamp01(dist / fade);
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 4; c += 1) o[i + c] = lerp(img.data[i + c], soft.data[i + c], t);
    }
  }
  return out;
}

/** Unsharp mask. amount 0..200 (%), radius px. */
export function sharpen(img, { amount = 80, radius = 1.5 } = {}) {
  const blur = gaussianBlur(img, radius);
  const k = amount / 100;
  const out = cloneImage(img); const o = out.data;
  for (let i = 0; i < o.length; i += 4) for (let c = 0; c < 3; c += 1) o[i + c] = clamp255(img.data[i + c] + k * (img.data[i + c] - blur.data[i + c]));
  return out;
}

export function convolve3(img, kernel, { divisor = 1, offset = 0, keepAlpha = true } = {}) {
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      for (let c = 0; c < 3; c += 1) {
        let s = 0;
        for (let ky = -1; ky <= 1; ky += 1) {
          const yy = Math.min(h - 1, Math.max(0, y + ky));
          for (let kx = -1; kx <= 1; kx += 1) {
            const xx = Math.min(w - 1, Math.max(0, x + kx));
            s += data[(yy * w + xx) * 4 + c] * kernel[(ky + 1) * 3 + kx + 1];
          }
        }
        o[(y * w + x) * 4 + c] = clamp255(s / divisor + offset);
      }
      if (!keepAlpha) o[(y * w + x) * 4 + 3] = 255;
    }
  }
  return out;
}

export const emboss = (img, strength = 100) => mixImages(img, convolve3(img, [-2, -1, 0, -1, 1, 1, 0, 1, 2], { offset: 0 }), strength);

/** Sobel edge detection: white edges on black. */
export function edgeDetect(img, { invertOutput = false } = {}) {
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  const L = (x, y) => { const j = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4; return luma(data[j], data[j + 1], data[j + 2]); };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const gx = -L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1) + L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1);
      const gy = -L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1) + L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1);
      let v = clamp255(Math.hypot(gx, gy));
      if (invertOutput) v = 255 - v;
      const i = (y * w + x) * 4; o[i] = v; o[i + 1] = v; o[i + 2] = v;
    }
  }
  return out;
}

/** Median-style noise reduction that keeps edges (edge-preserving mean on a small window). */
export function denoise(img, { strength = 50, radius = 2 } = {}) {
  const r = Math.max(1, Math.min(4, Math.round(radius)));
  const sigmaC = Math.max(5, (strength / 100) * 60);
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      let s0 = 0; let s1 = 0; let s2 = 0; let wsum = 0;
      for (let dy = -r; dy <= r; dy += 1) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -r; dx <= r; dx += 1) {
          const xx = Math.min(w - 1, Math.max(0, x + dx));
          const j = (yy * w + xx) * 4;
          const dr = data[j] - data[i]; const dg = data[j + 1] - data[i + 1]; const db = data[j + 2] - data[i + 2];
          const wt = Math.exp(-(dr * dr + dg * dg + db * db) / (2 * sigmaC * sigmaC * 3)) * Math.exp(-(dx * dx + dy * dy) / (2 * r * r));
          s0 += data[j] * wt; s1 += data[j + 1] * wt; s2 += data[j + 2] * wt; wsum += wt;
        }
      }
      o[i] = s0 / wsum; o[i + 1] = s1 / wsum; o[i + 2] = s2 / wsum;
    }
  }
  return out;
}

// ── stylised effects ───────────────────────────────────────────────────────

export function vignette(img, { amount = 50, size = 60, feather = 60 } = {}) {
  const out = cloneImage(img); const o = out.data; const { width: w, height: h } = img;
  const cx = w / 2; const cy = h / 2; const maxD = Math.hypot(cx, cy);
  const inner = clamp01(size / 100) * maxD; const fadeLen = Math.max(1, (clamp01(feather / 100) * maxD) || 1);
  const strength = clamp01(Math.abs(amount) / 100); const dark = amount >= 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const t = clamp01((Math.hypot(x - cx, y - cy) - inner) / fadeLen);
      const k = t * t * strength;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c += 1) o[i + c] = dark ? o[i + c] * (1 - k) : lerp(o[i + c], 255, k);
    }
  }
  return out;
}

export function filmGrain(img, { amount = 30, size = 1, seed = 7, monochrome = true } = {}) {
  const out = cloneImage(img); const o = out.data; const { width: w, height: h } = img;
  const rand = rng(seed); const cell = Math.max(1, Math.round(size)); const k = (amount / 100) * 80;
  const cw = Math.ceil(w / cell); const ch = Math.ceil(h / cell);
  const noise = new Float32Array(cw * ch * 3);
  for (let i = 0; i < cw * ch; i += 1) { const n = (rand() - 0.5) * 2; noise[i * 3] = n; noise[i * 3 + 1] = monochrome ? n : (rand() - 0.5) * 2; noise[i * 3 + 2] = monochrome ? n : (rand() - 0.5) * 2; }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const n = ((Math.floor(y / cell)) * cw + Math.floor(x / cell)) * 3; const i = (y * w + x) * 4;
      o[i] = clamp255(o[i] + noise[n] * k); o[i + 1] = clamp255(o[i + 1] + noise[n + 1] * k); o[i + 2] = clamp255(o[i + 2] + noise[n + 2] * k);
    }
  }
  return out;
}

export function pixelate(img, size = 12) {
  const s = Math.max(1, Math.round(size));
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  for (let by = 0; by < h; by += s) {
    for (let bx = 0; bx < w; bx += s) {
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let y = by; y < Math.min(h, by + s); y += 1) for (let x = bx; x < Math.min(w, bx + s); x += 1) { const i = (y * w + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; a += data[i + 3]; n += 1; }
      for (let y = by; y < Math.min(h, by + s); y += 1) for (let x = bx; x < Math.min(w, bx + s); x += 1) { const i = (y * w + x) * 4; o[i] = r / n; o[i + 1] = g / n; o[i + 2] = b / n; o[i + 3] = a / n; }
    }
  }
  return out;
}

/** Bright areas bleed light. glow = soft; bloom = stronger and wider. */
export function glow(img, { amount = 60, radius = 12, threshold: cut = 60, bloom = false } = {}) {
  const lim = clamp01(cut / 100) * 255;
  const bright = cloneImage(img); const b = bright.data;
  for (let i = 0; i < b.length; i += 4) { const l = luma(b[i], b[i + 1], b[i + 2]); const k = l >= lim ? 1 : 0; b[i] *= k; b[i + 1] *= k; b[i + 2] *= k; }
  const soft = gaussianBlur(bright, bloom ? radius * 2 : radius);
  const out = cloneImage(img); const o = out.data; const k = (amount / 100) * (bloom ? 1.4 : 1);
  for (let i = 0; i < o.length; i += 4) for (let c = 0; c < 3; c += 1) { const s = soft.data[i + c] * k; o[i + c] = 255 - ((255 - o[i + c]) * (255 - clamp255(s))) / 255; } // screen blend
  return out;
}

/** Newspaper-style dots. */
export function halftone(img, { size = 8, angle = 45, color = false } = {}) {
  const cell = Math.max(3, Math.round(size));
  const { width: w, height: h, data } = img;
  const out = createImage(w, h, [255, 255, 255, 255]); const o = out.data;
  const rad = (angle * Math.PI) / 180; const cs = Math.cos(rad); const sn = Math.sin(rad);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const u = x * cs + y * sn; const v = -x * sn + y * cs;
      const cu = Math.floor(u / cell) * cell + cell / 2; const cv = Math.floor(v / cell) * cell + cell / 2;
      const sx = Math.min(w - 1, Math.max(0, Math.round(cu * cs - cv * sn))); const sy = Math.min(h - 1, Math.max(0, Math.round(cu * sn + cv * cs)));
      const j = (sy * w + sx) * 4;
      const l = luma(data[j], data[j + 1], data[j + 2]) / 255;
      const rad2 = (cell / 2) * Math.sqrt(1 - l) * 1.15;
      const dist = Math.hypot(u - cu, v - cv);
      const i = (y * w + x) * 4;
      if (dist <= rad2) { if (color) { o[i] = data[j]; o[i + 1] = data[j + 1]; o[i + 2] = data[j + 2]; } else { o[i] = 0; o[i + 1] = 0; o[i + 2] = 0; } }
      o[i + 3] = data[(y * w + x) * 4 + 3];
    }
  }
  return out;
}

/** Digital glitch: displaced bands and split colour channels. */
export function glitch(img, { amount = 40, seed = 3 } = {}) {
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data; const rand = rng(seed);
  const maxShift = Math.round((amount / 100) * w * 0.12);
  const bands = Math.max(2, Math.round((amount / 100) * 14));
  for (let k = 0; k < bands; k += 1) {
    const y0 = Math.floor(rand() * h); const bh = Math.max(1, Math.floor(rand() * h * 0.08)); const shift = Math.round((rand() - 0.5) * 2 * maxShift);
    for (let y = y0; y < Math.min(h, y0 + bh); y += 1) for (let x = 0; x < w; x += 1) {
      const sx = (x - shift + w) % w; const i = (y * w + x) * 4; const j = (y * w + sx) * 4;
      o[i] = data[j]; o[i + 1] = data[j + 1]; o[i + 2] = data[j + 2];
    }
  }
  return chromaticAberration({ data: o, width: w, height: h }, { amount: amount / 4 });
}

/** Split red and blue channels sideways. amount in px. */
export function chromaticAberration(img, { amount = 4, angle = 0 } = {}) {
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  const rad = (angle * Math.PI) / 180; const dx = Math.round(Math.cos(rad) * amount); const dy = Math.round(Math.sin(rad) * amount);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const rx = Math.min(w - 1, Math.max(0, x + dx)); const ry = Math.min(h - 1, Math.max(0, y + dy));
      const bx = Math.min(w - 1, Math.max(0, x - dx)); const by = Math.min(h - 1, Math.max(0, y - dy));
      const i = (y * w + x) * 4;
      o[i] = data[(ry * w + rx) * 4]; o[i + 2] = data[(by * w + bx) * 4 + 2];
    }
  }
  return out;
}

/** Oil-painting look (intensity-bin average over a small neighbourhood). */
export function oilPaint(img, { radius = 3, levels = 20 } = {}) {
  const r = Math.max(1, Math.min(6, Math.round(radius))); const nb = Math.max(4, Math.min(64, Math.round(levels)));
  const { width: w, height: h, data } = img;
  const out = cloneImage(img); const o = out.data;
  const count = new Uint16Array(nb); const sr = new Uint32Array(nb); const sg = new Uint32Array(nb); const sb = new Uint32Array(nb);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      count.fill(0); sr.fill(0); sg.fill(0); sb.fill(0);
      for (let dy = -r; dy <= r; dy += 1) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -r; dx <= r; dx += 1) {
          const j = (yy * w + Math.min(w - 1, Math.max(0, x + dx))) * 4;
          const bin = Math.min(nb - 1, Math.floor((luma(data[j], data[j + 1], data[j + 2]) / 255) * nb));
          count[bin] += 1; sr[bin] += data[j]; sg[bin] += data[j + 1]; sb[bin] += data[j + 2];
        }
      }
      let best = 0; for (let k = 1; k < nb; k += 1) if (count[k] > count[best]) best = k;
      const i = (y * w + x) * 4; o[i] = sr[best] / count[best]; o[i + 1] = sg[best] / count[best]; o[i + 2] = sb[best] / count[best];
    }
  }
  return out;
}

/** Soft watercolour: smoothed colours, darker edges, light paper texture. */
export function watercolor(img, { detail = 50, seed = 5 } = {}) {
  let o = denoise(img, { strength: 70, radius: 3 });
  o = oilPaint(o, { radius: 2, levels: 14 });
  const edges = edgeDetect(img);
  const k = (1 - clamp01(detail / 100)) * 0.35 + 0.1;
  const out = cloneImage(o); const d = out.data;
  for (let i = 0; i < d.length; i += 4) { const e = edges.data[i] / 255; for (let c = 0; c < 3; c += 1) d[i + c] = clamp255(d[i + c] * (1 - e * k)); }
  return filmGrain(adjustImage(out, { saturation: -10, brightness: 6 }), { amount: 8, size: 2, seed });
}

// ── geometric distortions (inverse mapping, bilinear) ──────────────────────

/** Re-sample the picture: `map(x, y, w, h)` returns the source position for each output pixel (or null for transparent). */
export function warpImage(img, map, outW = img.width, outH = img.height) {
  const out = createImage(outW, outH);
  const o = out.data; const px = [0, 0, 0, 0];
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const src = map(x, y, outW, outH);
      if (!src) continue;
      if (src[0] < -0.5 || src[1] < -0.5 || src[0] > img.width - 0.5 || src[1] > img.height - 0.5) continue;
      sampleBilinear(img, src[0], src[1], px);
      const i = (y * outW + x) * 4; o[i] = px[0]; o[i + 1] = px[1]; o[i + 2] = px[2]; o[i + 3] = px[3];
    }
  }
  return out;
}

/** Twirl around the centre. angle degrees at the centre; radius % of the shorter side. */
export function swirl(img, { angle = 120, radius = 60, centerX = 50, centerY = 50 } = {}) {
  const cx = (centerX / 100) * img.width; const cy = (centerY / 100) * img.height;
  const R = Math.max(1, (radius / 100) * Math.min(img.width, img.height));
  const a = (angle * Math.PI) / 180;
  return warpImage(img, (x, y) => {
    const dx = x - cx; const dy = y - cy; const d = Math.hypot(dx, dy);
    if (d >= R) return [x, y];
    const t = 1 - d / R; const th = a * t * t; const cs = Math.cos(th); const sn = Math.sin(th);
    return [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs];
  });
}

/** Bulge (strength > 0) or pinch (strength < 0). */
export function bulge(img, { strength = 60, radius = 55, centerX = 50, centerY = 50 } = {}) {
  const cx = (centerX / 100) * img.width; const cy = (centerY / 100) * img.height;
  const R = Math.max(1, (radius / 100) * Math.min(img.width, img.height)); const s = strength / 100;
  return warpImage(img, (x, y) => {
    const dx = x - cx; const dy = y - cy; const d = Math.hypot(dx, dy);
    if (d >= R || d === 0) return [x, y];
    // Sample radius = R * t^(1+s): s > 0 reads nearer the centre (magnifies), s < 0 farther out (pinches).
    // Continuous at the rim (t = 1 → k = 1).
    const k = Math.max(d / R, 0.02) ** s;
    return [cx + dx * k, cy + dy * k];
  });
}

/** Sine ripple. amplitude/wavelength in px. */
export function wave(img, { amplitude = 8, wavelength = 60, vertical = false } = {}) {
  const wl = Math.max(4, wavelength);
  return warpImage(img, (x, y) => (vertical
    ? [x + Math.sin((y / wl) * Math.PI * 2) * amplitude, y]
    : [x, y + Math.sin((x / wl) * Math.PI * 2) * amplitude]));
}

/** Barrel (k > 0) / pincushion (k < 0) lens distortion, or its correction with the opposite sign. */
export function lensDistortion(img, { amount = 20 } = {}) {
  const k = amount / 100; const cx = img.width / 2; const cy = img.height / 2; const norm = Math.hypot(cx, cy);
  return warpImage(img, (x, y) => {
    const dx = (x - cx) / norm; const dy = (y - cy) / norm; const r2 = dx * dx + dy * dy;
    const f = 1 + k * r2;
    return [cx + dx * f * norm, cy + dy * f * norm];
  });
}

/** Smooth-noise displacement (like heat haze). */
export function displace(img, { amount = 10, scale = 40, seed = 11 } = {}) {
  const rand = rng(seed); const gw = Math.ceil(img.width / scale) + 2; const gh = Math.ceil(img.height / scale) + 2;
  const gx = new Float32Array(gw * gh); const gy = new Float32Array(gw * gh);
  for (let i = 0; i < gx.length; i += 1) { gx[i] = rand() * 2 - 1; gy[i] = rand() * 2 - 1; }
  const at = (g, u, v) => {
    const x0 = Math.floor(u); const y0 = Math.floor(v); const fx = u - x0; const fy = v - y0;
    const a = g[y0 * gw + x0]; const b = g[y0 * gw + x0 + 1]; const c = g[(y0 + 1) * gw + x0]; const d = g[(y0 + 1) * gw + x0 + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  };
  return warpImage(img, (x, y) => [x + at(gx, x / scale, y / scale) * amount, y + at(gy, x / scale, y / scale) * amount]);
}

/** Mirror one half onto the other. mode: 'left' | 'right' | 'top' | 'bottom' | 'quad'. */
export function mirror(img, mode = 'left') {
  const { width: w, height: h } = img;
  return warpImage(img, (x, y) => {
    switch (mode) {
      case 'right': return [x < w / 2 ? w - 1 - x : x, y];
      case 'top': return [x, y >= h / 2 ? h - 1 - y : y];
      case 'bottom': return [x, y < h / 2 ? h - 1 - y : y];
      case 'quad': return [x >= w / 2 ? w - 1 - x : x, y >= h / 2 ? h - 1 - y : y];
      default: return [x >= w / 2 ? w - 1 - x : x, y];
    }
  });
}

/** Add a fading mirror image below (water/floor reflection). gap in px, height as % of the picture. */
export function reflection(img, { height: hp = 40, opacity = 55, gap = 0 } = {}) {
  const { width: w, height: h } = img;
  const rh = Math.max(1, Math.round((hp / 100) * h));
  const out = createImage(w, h + gap + rh);
  out.data.set(img.data, 0);
  for (let y = 0; y < rh; y += 1) {
    const fade = (1 - y / rh) * clamp01(opacity / 100);
    for (let x = 0; x < w; x += 1) {
      const si = ((h - 1 - y) * w + x) * 4; const di = ((h + gap + y) * w + x) * 4;
      out.data[di] = img.data[si]; out.data[di + 1] = img.data[si + 1]; out.data[di + 2] = img.data[si + 2]; out.data[di + 3] = img.data[si + 3] * fade;
    }
  }
  return out;
}

/**
 * Lay `top` over `base` (normal alpha compositing). Both must be the same size.
 * Used for "blur the background, keep the subject": base = blurred photo, top = transparent cut-out.
 */
export function overlayImage(base, top) {
  if (base.width !== top.width || base.height !== top.height) throw new Error('The two pictures must be the same size.');
  const out = cloneImage(base); const o = out.data; const t = top.data;
  for (let i = 0; i < o.length; i += 4) {
    const ta = t[i + 3] / 255;
    if (ta <= 0) continue;
    const ba = o[i + 3] / 255; const oa = ta + ba * (1 - ta);
    for (let c = 0; c < 3; c += 1) o[i + c] = oa ? (t[i + c] * ta + o[i + c] * ba * (1 - ta)) / oa : 0;
    o[i + 3] = oa * 255;
  }
  return out;
}
