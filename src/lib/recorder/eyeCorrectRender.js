// src/lib/recorder/eyeCorrectRender.js
//
// Draws the EXPERIMENTAL small gaze adjustment computed by eyeCorrect.js. Plain Canvas 2D (no WebGL context is shared
// with the recorder, and OpenCV.js is not needed: the warp is a few thousand pixels per frame).
//
// Method: per eye, a feathered mask of the eyelid opening (1 well inside, 0 on the lid and outside) scales a displacement
// field, so the picture is sampled at  p - mask(p) * shift. Inside the opening the iris and the white of the eye slide by
// about `shift`; on the lid edge the shift is exactly zero, so there is no seam, and every pixel outside the mask is
// copied unchanged (bit-identical). No new model, dependency or network request.

const smooth01 = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

// Same inside/edge distance as eyeCorrect.signedDistance, repeated here so this file stands alone for the port.
function insideDistance(poly, x, y) {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    const abx = b.x - a.x; const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1e-9;
    const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby) / len2));
    best = Math.min(best, Math.hypot(x - (a.x + t * abx), y - (a.y + t * aby)));
  }
  return inside ? best : -best;
}

/**
 * The feathered mask of one eye over its padded bounding box. alpha is exactly 0 outside the eyelid opening.
 * @returns {{x0:number,y0:number,w:number,h:number,alpha:Float32Array}|null}  null when the box is off the picture
 */
export function buildEyeMask(polygon, feather, { width, height, pad = 4 }) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of polygon) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad));
  x1 = Math.min(width, Math.ceil(x1 + pad)); y1 = Math.min(height, Math.ceil(y1 + pad));
  const w = x1 - x0; const h = y1 - y0;
  if (!(w > 2) || !(h > 2)) return null;
  const alpha = new Float32Array(w * h);
  const f = Math.max(0.5, feather);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const d = insideDistance(polygon, x0 + x + 0.5, y0 + y + 0.5);
      alpha[y * w + x] = d <= 0 ? 0 : smooth01(d / f);
    }
  }
  return { x0, y0, w, h, alpha };
}

/**
 * dst(p) = src(p - alpha(p) * (dx, dy)), bilinear, RGBA. Pixels with alpha 0 are copied byte for byte.
 * Pure: works on plain arrays so it is tested without a browser. `out` may not be `src`.
 */
export function warpPatch({ src, out, w, h, alpha, dx, dy }) {
  out.set(src);
  const maxX = w - 1; const maxY = h - 1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const a = alpha[y * w + x];
      if (a <= 0) continue;
      const sx = Math.min(maxX, Math.max(0, x - a * dx));
      const sy = Math.min(maxY, Math.max(0, y - a * dy));
      const ix = Math.floor(sx); const iy = Math.floor(sy);
      const jx = Math.min(maxX, ix + 1); const jy = Math.min(maxY, iy + 1);
      const fx = sx - ix; const fy = sy - iy;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c += 1) {
        const top = src[(iy * w + ix) * 4 + c] * (1 - fx) + src[(iy * w + jx) * 4 + c] * fx;
        const bot = src[(jy * w + ix) * 4 + c] * (1 - fx) + src[(jy * w + jx) * 4 + c] * fx;
        out[o + c] = Math.round(top * (1 - fy) + bot * fy);
      }
    }
  }
  return out;
}

/**
 * A renderer bound to one canvas context. `apply(ctx, eyes)` edits the pixels of the frame already drawn on `ctx`.
 * `eyes` is the `eyes` array of eyeCorrect.createCorrector().step(). Two small scratch canvases are reused and released by `dispose()`.
 */
export function createEyeRenderer({ document: doc = globalThis.document } = {}) {
  const masks = new WeakMap(); // polygon array -> mask (rebuilt only when the landmarks are new)
  let scratch = null; let sctx = null; let outImage = null;
  let disposed = false;

  const ensure = (w, h) => {
    if (!scratch) {
      scratch = doc.createElement('canvas');
      sctx = scratch.getContext('2d', { willReadFrequently: true });
    }
    if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h); outImage = null; }
  };

  return {
    /** @returns {number} how many eyes were drawn */
    apply(ctx, eyes) {
      if (disposed || !eyes?.length) return 0;
      const width = ctx.canvas.width; const height = ctx.canvas.height;
      let drawn = 0;
      for (const e of eyes) {
        if (Math.hypot(e.dx, e.dy) < 0.05) continue;
        let mask = masks.get(e.polygon);
        const pad = 3 + Math.ceil(Math.hypot(e.dx, e.dy));
        if (!mask || mask.pad !== pad) {
          mask = buildEyeMask(e.polygon, e.feather, { width, height, pad });
          if (mask) { mask.pad = pad; masks.set(e.polygon, mask); }
        }
        if (!mask) continue;
        ensure(mask.w, mask.h);
        sctx.clearRect(0, 0, mask.w, mask.h);
        sctx.drawImage(ctx.canvas, mask.x0, mask.y0, mask.w, mask.h, 0, 0, mask.w, mask.h);
        const src = sctx.getImageData(0, 0, mask.w, mask.h);
        if (!outImage || outImage.width !== mask.w || outImage.height !== mask.h) outImage = sctx.createImageData(mask.w, mask.h);
        warpPatch({ src: src.data, out: outImage.data, w: mask.w, h: mask.h, alpha: mask.alpha, dx: e.dx, dy: e.dy });
        ctx.putImageData(outImage, mask.x0, mask.y0);
        drawn += 1;
      }
      return drawn;
    },
    dispose() {
      disposed = true;
      if (scratch) { scratch.width = 0; scratch.height = 0; }
      scratch = null; sctx = null; outImage = null;
    },
  };
}
