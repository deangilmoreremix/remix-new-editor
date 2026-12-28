import { describe, it, expect } from 'vitest';
import { buildEyeMask, warpPatch, createEyeRenderer } from '../eyeCorrectRender.js';
import { createCorrector, signedDistance, EYE_CORRECT_DEFAULTS } from '../eyeCorrect.js';
import { makeFace, W, H } from './eyeFixtures.js';

// A rendered synthetic eye (a drawing, not a photograph): skin, white of the eye inside the eyelid contour, a dark iris disc.
const SKIN = [205, 160, 135]; const WHITE = [238, 238, 240]; const DARK = [28, 20, 22];
function drawEye(mask, eye, irisAt) {
  const { x0, y0, w, h } = mask;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const px = { x: x0 + x + 0.5, y: y0 + y + 0.5 };
    let c = SKIN;
    if (signedDistance(eye.polygon, px) > 0) c = Math.hypot(px.x - irisAt.x, px.y - irisAt.y) <= eye.radius ? DARK : WHITE;
    data.set([...c, 255], (y * w + x) * 4);
  }
  return data;
}
const irisCentroid = (data, mask) => {
  let sx = 0; let sy = 0; let n = 0;
  for (let y = 0; y < mask.h; y += 1) for (let x = 0; x < mask.w; x += 1) {
    if (data[(y * mask.w + x) * 4] < 80) { sx += mask.x0 + x + 0.5; sy += mask.y0 + y + 0.5; n += 1; }
  }
  return { x: sx / n, y: sy / n, n };
};

/** Run the corrector to its settled state for a synthetic face and return the right eye with its shift. */
function settled(o, settings = { strength: 1 }) {
  const c = createCorrector(settings);
  let r;
  for (let t = 0; t < 2500; t += 33) r = c.step({ landmarks: makeFace(o), fresh: t % 99 === 0, width: W, height: H, now: t });
  return r.eyes.find((e) => e.side === 'right');
}

describe('eye mask', () => {
  it('is exactly 0 outside the eyelid opening, rises to 1 inside, and feathers in between', () => {
    const eye = settled({ gx: 0.1 });
    const mask = buildEyeMask(eye.polygon, eye.feather, { width: W, height: H, pad: 5 });
    let outside = 0; let full = 0; let partial = 0;
    for (let y = 0; y < mask.h; y += 1) for (let x = 0; x < mask.w; x += 1) {
      const a = mask.alpha[y * mask.w + x];
      const d = signedDistance(eye.polygon, { x: mask.x0 + x + 0.5, y: mask.y0 + y + 0.5 });
      if (d <= 0) { expect(a).toBe(0); outside += 1; } else if (a === 1) full += 1; else partial += 1;
      expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThanOrEqual(1);
    }
    expect(outside).toBeGreaterThan(0); expect(full).toBeGreaterThan(20); expect(partial).toBeGreaterThan(5);
  });
  it('null when the eye is off the picture', () => {
    expect(buildEyeMask([{ x: -50, y: -50 }, { x: -40, y: -50 }, { x: -40, y: -45 }], 2, { width: W, height: H })).toBeNull();
  });
});

describe('warp on a rendered synthetic eye', () => {
  const o = { gx: 0.1 }; // the iris sits 6 px right of the middle of a 60 px eye
  const eye = settled(o);
  const mask = buildEyeMask(eye.polygon, eye.feather, { width: W, height: H, pad: 3 + Math.ceil(Math.hypot(eye.dx, eye.dy)) });
  const irisAt = { x: eye.iris.x, y: eye.iris.y };
  const src = drawEye(mask, eye, irisAt);
  const out = new Uint8ClampedArray(src.length);
  warpPatch({ src, out, w: mask.w, h: mask.h, alpha: mask.alpha, dx: eye.dx, dy: eye.dy });
  const before = irisCentroid(src, mask); const after = irisCentroid(out, mask);

  it('the shift is small and toward the middle: the iris moves left, by no more than the clamp', () => {
    const limit = EYE_CORRECT_DEFAULTS.maxShiftFrac * 30;
    expect(Math.hypot(eye.dx, eye.dy)).toBeLessThanOrEqual(limit + 1e-9);
    expect(eye.dx).toBeLessThan(0);
    const moved = before.x - after.x;
    expect(moved).toBeGreaterThan(0.3 * Math.abs(eye.dx)); // it does move ...
    expect(moved).toBeLessThanOrEqual(limit + 0.5); // ... never more than the clamp (plus half a pixel of rasterising)
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  });

  it('every pixel outside the mask is bit-identical', () => {
    let checked = 0;
    for (let i = 0; i < mask.alpha.length; i += 1) {
      if (mask.alpha[i] === 0) { checked += 1; for (let c = 0; c < 4; c += 1) expect(out[i * 4 + c]).toBe(src[i * 4 + c]); }
    }
    expect(checked).toBeGreaterThan(mask.alpha.length * 0.3);
  });

  it('no discontinuity at the mask edge: the change is bounded by mask value x shift, and the mask itself has no step', () => {
    const d = Math.hypot(eye.dx, eye.dy);
    for (let i = 0; i < mask.alpha.length; i += 1) {
      for (let c = 0; c < 3; c += 1) expect(Math.abs(out[i * 4 + c] - src[i * 4 + c])).toBeLessThanOrEqual(255 * Math.min(1, mask.alpha[i] * d) + 1);
    }
    // The displacement field is alpha * shift. A smoothstep ramp over `feather` pixels changes by at most 1.5 / feather per pixel
    // (2.2 / feather along a diagonal), so neighbouring pixels never see a step. (How far a pixel value changes still depends on
    // the picture there: a hard dark-to-white edge under a sub-pixel shift changes a lot, which is a sharp edge, not a seam.)
    let stepMax = 0;
    for (let y = 0; y < mask.h; y += 1) for (let x = 0; x < mask.w; x += 1) {
      const a = mask.alpha[y * mask.w + x];
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= mask.w || ny >= mask.h) continue;
        stepMax = Math.max(stepMax, Math.abs(a - mask.alpha[ny * mask.w + nx]));
      }
    }
    expect(stepMax).toBeLessThanOrEqual(2.2 / eye.feather + 1e-6);
    expect(stepMax).toBeLessThan(1);
  });

  it('zero shift changes nothing at all', () => {
    const same = new Uint8ClampedArray(src.length);
    warpPatch({ src, out: same, w: mask.w, h: mask.h, alpha: mask.alpha, dx: 0, dy: 0 });
    expect(Buffer.from(same).equals(Buffer.from(src))).toBe(true);
  });
});

describe('renderer wiring (fake canvas)', () => {
  // A minimal 2D canvas: enough surface for the renderer to run, so cleanup and the skip rules are tested without a browser.
  const makeDoc = () => {
    const made = [];
    return {
      made,
      createElement: () => {
        const cv = { width: 0, height: 0 };
        let img = null;
        cv.getContext = () => ({
          canvas: cv, clearRect() {}, drawImage() {},
          getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }),
          createImageData: (w, h) => { img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; return img; },
          putImageData() {},
        });
        made.push(cv);
        return cv;
      },
    };
  };
  it('draws only eyes with a visible shift, then releases its scratch canvas on dispose', () => {
    const doc = makeDoc();
    const r = createEyeRenderer({ document: doc });
    const eye = settled({ gx: 0.1 });
    const puts = [];
    const ctx = { canvas: { width: W, height: H }, drawImage() {}, putImageData: (...a) => puts.push(a) };
    expect(r.apply(ctx, [{ ...eye, dx: 0, dy: 0 }])).toBe(0);
    expect(r.apply(ctx, [eye, eye])).toBe(2);
    expect(puts).toHaveLength(2);
    expect(r.apply(ctx, [])).toBe(0);
    r.dispose();
    expect(doc.made[0].width).toBe(0);
    expect(r.apply(ctx, [eye])).toBe(0); // nothing after dispose
  });
});
