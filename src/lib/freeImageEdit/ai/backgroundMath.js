/**
 * Background Studio maths. The cut-out itself comes from the on-device
 * background-removal model; everything here is pure pixel work on its alpha:
 * edge shift/feather, colour de-fringing, the new background (solid, gradient,
 * blurred original, your picture) and a light blend of subject and scene.
 */
import { cloneImage, parseColor, gaussianBlur, sampleBilinear, createImage, clamp255 } from '../pixels.js';
import { boxBlur, blurField, dilateField, erodeField, smoothstep, clamp01 } from './fieldMath.js';

export const BACKGROUND_MODES = ['Transparent', 'Solid colour', 'Gradient', 'Blurred original', 'Your image'];

/** The alpha channel of a picture as Uint8ClampedArray. */
export function alphaOf(img) {
  const a = new Uint8ClampedArray(img.width * img.height);
  for (let i = 0; i < a.length; i += 1) a[i] = img.data[i * 4 + 3];
  return a;
}

/**
 * Edge refinement. `shift` px grows (+) or shrinks (-) the subject, then the edge is
 * softened over `feather` px. Works on soft alpha, so hair edges stay soft.
 */
export function refineAlpha(alpha, width, height, { feather = 2, shift = 0 } = {}) {
  let f = Float32Array.from(alpha, (v) => v / 255);
  if (shift > 0) f = dilateField(f, width, height, Math.round(shift));
  else if (shift < 0) f = erodeField(f, width, height, Math.round(-shift));
  if (feather > 0) f = blurField(f, width, height, feather);
  const out = new Uint8ClampedArray(f.length);
  for (let i = 0; i < f.length; i += 1) out[i] = Math.round(f[i] * 255);
  return out;
}

/**
 * Remove the old background's colour from the subject's edge: edge pixels take the
 * colour of the solid interior nearby (a blurred, alpha-weighted foreground estimate).
 * `strength` 0..100.
 */
export function decontaminateEdges(img, alpha, { strength = 80, radius = 4 } = {}) {
  const s = clamp01(strength / 100);
  const { width: w, height: h } = img; const n = w * h;
  if (s <= 0) return cloneImage(img);
  const weight = new Float32Array(n); const cr = new Float32Array(n); const cg = new Float32Array(n); const cb = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const wt = smoothstep(0.85, 0.98, alpha[i] / 255);
    weight[i] = wt; cr[i] = img.data[i * 4] * wt; cg[i] = img.data[i * 4 + 1] * wt; cb[i] = img.data[i * 4 + 2] * wt;
  }
  const bw = boxBlur(weight, w, h, radius); const br = boxBlur(cr, w, h, radius); const bg = boxBlur(cg, w, h, radius); const bb = boxBlur(cb, w, h, radius);
  const out = cloneImage(img); const o = out.data;
  for (let i = 0; i < n; i += 1) {
    const a = alpha[i] / 255;
    const m = s * (1 - smoothstep(0.55, 0.98, a));
    if (m <= 0 || bw[i] < 0.02) continue;
    const p = i * 4;
    o[p] += (br[i] / bw[i] - o[p]) * m; o[p + 1] += (bg[i] / bw[i] - o[p + 1]) * m; o[p + 2] += (bb[i] / bw[i] - o[p + 2]) * m;
  }
  return out;
}

/** The new background as an opaque picture of the given size. */
export function buildBackground(width, height, { mode = 'Solid colour', color = '#ffffff', color2 = '#6d28d9', angle = 135, image = null, source = null, blurAmount = 50 } = {}) {
  const out = createImage(width, height, [255, 255, 255, 255]); const o = out.data;
  if (mode === 'Solid colour') {
    const [r, g, b] = parseColor(color, [255, 255, 255]);
    for (let i = 0; i < o.length; i += 4) { o[i] = r; o[i + 1] = g; o[i + 2] = b; }
  } else if (mode === 'Gradient') {
    const [r1, g1, b1] = parseColor(color, [255, 255, 255]); const [r2, g2, b2] = parseColor(color2, [109, 40, 217]);
    const rad = (angle * Math.PI) / 180; const dx = Math.sin(rad); const dy = -Math.cos(rad); // 0deg = bottom to top, CSS-like
    const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const t = clamp01(((x + 0.5 - width / 2) * dx + (y + 0.5 - height / 2) * dy) / (2 * half) + 0.5);
      const i = (y * width + x) * 4; o[i] = r1 + (r2 - r1) * t; o[i + 1] = g1 + (g2 - g1) * t; o[i + 2] = b1 + (b2 - b1) * t;
    }
  } else if (mode === 'Blurred original') {
    if (!source) throw new Error('A picture is needed to blur.');
    const radius = Math.max(2, Math.round((blurAmount / 100) * 0.05 * Math.max(width, height)));
    const blurred = gaussianBlur(source, radius);
    o.set(blurred.data); for (let i = 3; i < o.length; i += 4) o[i] = 255;
  } else if (mode === 'Your image') {
    if (!image) throw new Error('Choose a background picture first.');
    const scale = Math.max(width / image.width, height / image.height);
    const ox = (image.width - width / scale) / 2; const oy = (image.height - height / scale) / 2;
    const px = [0, 0, 0, 0];
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      sampleBilinear(image, ox + (x + 0.5) / scale - 0.5, oy + (y + 0.5) / scale - 0.5, px);
      const i = (y * width + x) * 4; const a = px[3] / 255;
      o[i] = px[0] * a + 255 * (1 - a); o[i + 1] = px[1] * a + 255 * (1 - a); o[i + 2] = px[2] * a + 255 * (1 - a);
    }
  }
  return out;
}

/** Mean colour of a picture where `weight(i)` is high. */
function meanColour(img, pick) {
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0, p = 0; p < img.data.length; i += 1, p += 4) { const wgt = pick(i); if (wgt <= 0) continue; r += img.data[p] * wgt; g += img.data[p + 1] * wgt; b += img.data[p + 2] * wgt; n += wgt; }
  return n ? [r / n, g / n, b / n] : [128, 128, 128];
}

/**
 * Make the subject sit in the new scene (used when "keep original lighting" is OFF):
 * a gentle shift of the subject's colour toward the scene's, plus a soft light wrap
 * (the scene's colour bleeding a little over the subject's edge).
 */
export function harmonizeSubject(fg, alpha, bg, { amount = 0.5 } = {}) {
  const { width: w, height: h } = fg;
  const fgMean = meanColour(fg, (i) => (alpha[i] > 230 ? 1 : 0)); const bgMean = meanColour(bg, () => 1);
  const out = cloneImage(fg); const o = out.data;
  const shift = fgMean.map((v, c) => Math.max(-28, Math.min(28, (bgMean[c] - v) * 0.3 * amount)));
  const a = Float32Array.from(alpha, (v) => v / 255);
  const soft = blurField(a, w, h, Math.max(3, Math.min(w, h) * 0.012));
  const bgBlur = gaussianBlur(bg, Math.max(6, Math.round(Math.min(w, h) * 0.02)));
  for (let i = 0, p = 0; i < a.length; i += 1, p += 4) {
    if (a[i] <= 0) continue;
    const edge = Math.min(1, Math.max(0, (1 - soft[i]) * 2.2)) * 0.45 * amount;
    for (let c = 0; c < 3; c += 1) o[p + c] = clamp255(o[p + c] + shift[c]) * (1 - edge) + bgBlur.data[p + c] * edge;
  }
  return out;
}

/** Subject over background. With a null `bg` the result keeps the (refined) alpha. */
export function compositeSubject(fg, alpha, bg) {
  const out = cloneImage(fg); const o = out.data;
  for (let i = 0, p = 0; i < alpha.length; i += 1, p += 4) {
    const a = (alpha[i] * fg.data[p + 3]) / (255 * 255);
    if (!bg) { o[p + 3] = Math.round(a * 255); continue; }
    o[p] = fg.data[p] * a + bg.data[p] * (1 - a); o[p + 1] = fg.data[p + 1] * a + bg.data[p + 1] * (1 - a); o[p + 2] = fg.data[p + 2] * a + bg.data[p + 2] * (1 - a); o[p + 3] = 255;
  }
  return out;
}

/**
 * The whole replacement on pixels. `source`: the photo; `alpha`: the subject's cut-out alpha
 * (Uint8ClampedArray 0..255 from the background-removal model); `bgImage`: pixels for "Your image".
 */
export function replaceBackgroundPixels(source, alpha, values = {}, bgImage = null) {
  const v = { mode: 'Solid colour', color: '#ffffff', color2: '#6d28d9', angle: 135, feather: 2, edgeShift: 0, defringe: 70, keepLighting: true, blurAmount: 50, ...values };
  const { width, height } = source;
  const refined = refineAlpha(alpha, width, height, { feather: Number(v.feather) || 0, shift: Number(v.edgeShift) || 0 });
  let fg = decontaminateEdges(source, refined, { strength: Number(v.defringe) || 0, radius: Math.max(3, Math.round(Math.min(width, height) * 0.004)) });
  const bg = v.mode === 'Transparent' ? null : buildBackground(width, height, { mode: v.mode, color: v.color, color2: v.color2, angle: Number(v.angle) || 0, image: bgImage, source, blurAmount: Number(v.blurAmount) });
  if (bg && !(v.keepLighting === true || v.keepLighting === 'true')) fg = harmonizeSubject(fg, refined, bg, { amount: 0.6 });
  return compositeSubject(fg, refined, bg);
}
