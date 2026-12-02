/**
 * Free image editing — pure geometry. No DOM, no network: just the maths for
 * reframing, watermark placement and upscale tiling, so it can be unit tested
 * and so the canvas code stays a thin shell around it.
 */

/** Biggest side we will ever allocate a canvas for. */
export const MAX_EDGE = 8192;

export const FILL_MODES = [
  { value: 'blur', label: 'Blurred background' },
  { value: 'color', label: 'Black bars' },
  { value: 'crop', label: 'Crop to fit' },
];

export const WATERMARK_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];

export function parseRatio(text) {
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(String(text ?? '').trim());
  const w = m ? Number(m[1]) : 0;
  const h = m ? Number(m[2]) : 0;
  if (!(w > 0 && h > 0)) throw new Error(`"${text}" is not an aspect ratio like 16:9.`);
  return { w, h };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Reframe a srcW×srcH picture into a new aspect ratio.
 *
 *  - blur: output is the smallest frame of that ratio that holds the whole
 *          picture; the picture sits in the middle over a blurred, enlarged
 *          copy of itself (`cover`).
 *  - color: same frame, black bars instead of the blur.
 *  - crop: output is the largest frame of that ratio inside the picture; the
 *          overflow is cut off (centred).
 *
 * Returns the output size plus draw rectangles. Pixels are never resampled
 * more than necessary: the picture keeps its own resolution unless the frame
 * would exceed MAX_EDGE.
 */
export function planReframe(srcW, srcH, ratio, fill = 'blur') {
  if (!(srcW > 0 && srcH > 0)) throw new Error('The picture has no size.');
  const { w: rw, h: rh } = parseRatio(ratio);
  const target = rw / rh;
  const srcRatio = srcW / srcH;

  let outW; let outH; let draw; let cover = null;
  if (fill === 'crop') {
    const cropW = srcRatio > target ? srcH * target : srcW;
    const cropH = srcRatio > target ? srcH : srcW / target;
    outW = Math.max(1, Math.round(cropW));
    outH = Math.max(1, Math.round(cropH));
    draw = { sx: (srcW - cropW) / 2, sy: (srcH - cropH) / 2, sw: cropW, sh: cropH, dx: 0, dy: 0, dw: outW, dh: outH };
  } else {
    if (srcRatio > target) { outW = srcW; outH = Math.max(1, Math.round(srcW / target)); }
    else { outH = srcH; outW = Math.max(1, Math.round(srcH * target)); }
    draw = { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: (outW - srcW) / 2, dy: (outH - srcH) / 2, dw: srcW, dh: srcH };
    if (fill === 'blur') {
      const k = Math.max(outW / srcW, outH / srcH);
      cover = { dx: (outW - srcW * k) / 2, dy: (outH - srcH * k) / 2, dw: srcW * k, dh: srcH * k };
    }
  }

  const longest = Math.max(outW, outH);
  if (longest > MAX_EDGE) {
    const k = MAX_EDGE / longest;
    outW = Math.max(1, Math.round(outW * k));
    outH = Math.max(1, Math.round(outH * k));
    for (const key of ['dx', 'dy', 'dw', 'dh']) draw[key] *= k;
    if (cover) for (const key of ['dx', 'dy', 'dw', 'dh']) cover[key] *= k;
  }
  return { outW, outH, draw, cover, fill };
}

/**
 * Where a watermark goes on a base picture. `scale` is the watermark's width
 * as a percentage of the base width, `opacity` 0..100. The mark keeps its own
 * shape and is shrunk if it would not fit.
 */
export function planWatermark(baseW, baseH, markW, markH, { position = 'bottom-right', scale = 20, opacity = 70 } = {}) {
  if (!(baseW > 0 && baseH > 0 && markW > 0 && markH > 0)) throw new Error('The picture or the watermark has no size.');
  let w = Math.max(1, (baseW * clamp(Number(scale) || 20, 1, 100)) / 100);
  let h = (w * markH) / markW;
  if (h > baseH) { h = baseH; w = (h * markW) / markH; }
  const margin = Math.round(Math.min(baseW, baseH) * 0.03);
  const left = margin;
  const right = baseW - w - margin;
  const top = margin;
  const bottom = baseH - h - margin;
  const spots = {
    'top-left': [left, top],
    'top-right': [right, top],
    'bottom-left': [left, bottom],
    'bottom-right': [right, bottom],
    center: [(baseW - w) / 2, (baseH - h) / 2],
  };
  const [x, y] = spots[position] || spots['bottom-right'];
  return {
    x: clamp(x, 0, Math.max(0, baseW - w)),
    y: clamp(y, 0, Math.max(0, baseH - h)),
    w,
    h,
    alpha: clamp(Number(opacity), 0, 100) / 100,
  };
}

/**
 * Split a picture into overlapping tiles for the upscaler. Each tile has a
 * "core" (x,y,w,h: what it contributes to the result) and a padded read
 * region (px,py,pw,ph: core plus `overlap` pixels of context on every side
 * that has neighbours). Cores tile the picture exactly with no gaps.
 */
export function planTiles(width, height, { tile = 128, overlap = 16 } = {}) {
  if (!(width > 0 && height > 0)) throw new Error('The picture has no size.');
  const coreSize = tile - overlap * 2;
  if (coreSize < 8) throw new Error('Tile is too small for that overlap.');
  const tiles = [];
  for (let y = 0; y < height; y += coreSize) {
    for (let x = 0; x < width; x += coreSize) {
      const w = Math.min(coreSize, width - x);
      const h = Math.min(coreSize, height - y);
      const px = Math.max(0, x - overlap);
      const py = Math.max(0, y - overlap);
      const px2 = Math.min(width, x + w + overlap);
      const py2 = Math.min(height, y + h + overlap);
      tiles.push({ x, y, w, h, px, py, pw: px2 - px, ph: py2 - py });
    }
  }
  return tiles;
}

/** The two upscale methods (labels are what the control shows). */
export const UPSCALE_METHODS = [
  { value: 'quick', label: 'Fast (sharp resize, instant)' },
  { value: 'ai', label: 'AI detail (slower, small photos)' },
];

/**
 * Size limits, in INPUT pixels.
 *  - quick: just canvas work, so only the output size matters (at most 64 megapixels).
 *  - ai: the model runs on the device (WASM, one thread), roughly 3 s per
 *    120×120 tile on a typical laptop. 4x runs it twice, the second time over a
 *    4x bigger picture, hence the much smaller cap.
 */
export const UPSCALE_AI_MAX_INPUT_PIXELS = { 2: 500_000, 4: 120_000 };
export const UPSCALE_QUICK_MAX_OUTPUT_PIXELS = 64_000_000;

export function checkUpscaleSize(width, height, factor, method = 'quick') {
  if (factor !== 2 && factor !== 4) return 'Choose 2x or 4x.';
  if (method === 'ai') {
    const limit = UPSCALE_AI_MAX_INPUT_PIXELS[factor];
    if (width * height <= limit) return null;
    const mp = (limit / 1_000_000).toFixed(2).replace(/0$/, '');
    return factor === 4
      ? `This picture is too large for AI 4x on your device (limit about ${mp} megapixels). Try 2x, the Fast method, or crop it first.`
      : `This picture is too large for AI upscaling on your device (limit about ${mp} megapixels). Use the Fast method, or crop it first.`;
  }
  if (width * height * factor * factor > UPSCALE_QUICK_MAX_OUTPUT_PIXELS) {
    return `The result would be larger than ${UPSCALE_QUICK_MAX_OUTPUT_PIXELS / 1_000_000} megapixels. Try 2x, or crop the picture first.`;
  }
  return null;
}

/** Control value → 'quick' | 'ai'. */
export function parseMethod(value) {
  return /^ai/i.test(String(value ?? '')) || value === UPSCALE_METHODS[1].label ? 'ai' : 'quick';
}

/** "16:9" → factor value from the Upscale control ("2x" / "4x" / 2 / "4"). */
export function parseFactor(value) {
  const n = parseInt(String(value ?? '2').replace(/x$/i, ''), 10);
  return n === 4 ? 4 : 2;
}
