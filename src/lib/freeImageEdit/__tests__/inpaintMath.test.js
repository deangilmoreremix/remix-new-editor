import { describe, it, expect } from 'vitest';
import { createImage } from '../pixels.js';
import { maskBounds, planInpaintWindow, dilateMask, featherMask, buildModelInputs, compositeInpaint, strokesToMask, MODEL_SIZE } from '../inpaintMath.js';

const mk = (w, h, paint) => { const m = new Uint8Array(w * h); for (const [x, y, rw, rh] of paint) for (let j = y; j < y + rh; j += 1) for (let i = x; i < x + rw; i += 1) m[j * w + i] = 1; return m; };
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

describe('maskBounds', () => {
  it('finds the painted rectangle, and null when nothing is painted', () => {
    const m = mk(50, 40, [[10, 5, 6, 4], [30, 20, 3, 3]]);
    expect(maskBounds(m, 50, 40)).toEqual({ x0: 10, y0: 5, x1: 32, y1: 22, width: 23, height: 18 });
    expect(maskBounds(new Uint8Array(100), 10, 10)).toBeNull();
  });
});

describe('planInpaintWindow', () => {
  it('is square, centred on the painted area, with context around it', () => {
    const w = planInpaintWindow({ x0: 100, y0: 200, x1: 149, y1: 229, width: 50, height: 30 }, { context: 0.6, minSize: 10 });
    expect(w.size).toBe(Math.round(50 * 2.2));
    expect(w.x + w.size / 2).toBeCloseTo(125, 0); expect(w.y + w.size / 2).toBeCloseTo(215, 0);
  });
  it('never smaller than the minimum', () => expect(planInpaintWindow({ x0: 5, y0: 5, x1: 8, y1: 8, width: 4, height: 4 }, { minSize: 160 }).size).toBe(160));
});

describe('masks', () => {
  it('dilate grows by the radius in every direction and 0 changes nothing', () => {
    const m = mk(21, 21, [[10, 10, 1, 1]]); const d = dilateMask(m, 21, 21, 3);
    expect(maskBounds(d, 21, 21)).toMatchObject({ x0: 7, x1: 13, y0: 7, y1: 13 });
    expect(Array.from(dilateMask(m, 21, 21, 0))).toEqual(Array.from(m));
  });
  it('feather is 1 deep inside, 0 far away, and in between at the edge', () => {
    const m = mk(41, 41, [[10, 10, 21, 21]]); const f = featherMask(m, 41, 41, 3);
    expect(f[20 * 41 + 20]).toBeCloseTo(1, 3); expect(f[0]).toBe(0);
    const edge = f[20 * 41 + 10]; expect(edge).toBeGreaterThan(0.2); expect(edge).toBeLessThan(0.9);
    expect(Array.from(featherMask(m, 41, 41, 0)).every((v, i) => v === m[i])).toBe(true);
  });
  it('strokesToMask: any visible alpha is painted', () => {
    const rgba = new Uint8ClampedArray(16); rgba[3] = 200; rgba[7] = 5; rgba[11] = 9;
    expect(Array.from(strokesToMask(rgba, 4, 1))).toEqual([1, 0, 1, 0]);
  });
});

describe('model inputs', () => {
  it('resamples the window to 512×512 planar RGB in 0..1 and flags only painted pixels', () => {
    const img = createImage(100, 80, [255, 0, 128, 255]); const mask = mk(100, 80, [[40, 30, 20, 20]]);
    const win = { x: 20, y: 10, size: 64 };
    const { rgb, mask: m } = buildModelInputs(img, mask, win);
    expect(rgb.length).toBe(MODEL_SIZE * MODEL_SIZE * 3); expect(m.length).toBe(MODEL_SIZE * MODEL_SIZE);
    expect(rgb[0]).toBeCloseTo(1, 3); expect(rgb[MODEL_SIZE * MODEL_SIZE]).toBeCloseTo(0, 3); expect(rgb[2 * MODEL_SIZE * MODEL_SIZE]).toBeCloseTo(128 / 255, 2);
    const centre = (35 - 10) * 8 * MODEL_SIZE + (50 - 20) * 8; // picture pixel (50,35) inside the paint
    expect(m[centre]).toBe(1); expect(m[0]).toBe(0);
    const painted = m.reduce((a, b) => a + b, 0); expect(painted / (MODEL_SIZE * MODEL_SIZE)).toBeCloseTo((20 * 20) / (64 * 64), 1);
  });
  it('a window hanging over the edge repeats the edge and never marks outside pixels', () => {
    const img = createImage(40, 40, [10, 20, 30, 255]); const mask = mk(40, 40, [[0, 0, 5, 5]]);
    const { rgb, mask: m } = buildModelInputs(img, mask, { x: -30, y: -30, size: 100 });
    expect(rgb[0]).toBeCloseTo(10 / 255, 3); expect(m[0]).toBe(0);
  });
});

describe('compositeInpaint', () => {
  // A "model" that paints everything solid green (planar, 0..255 scale).
  const green = (size = MODEL_SIZE) => { const o = new Float32Array(size * size * 3); o.fill(0).forEach(() => 0); for (let i = 0; i < size * size; i += 1) { o[i] = 0; o[size * size + i] = 255; o[2 * size * size + i] = 0; } return o; };

  it('changes only the painted area (plus a soft edge) and leaves the rest byte-identical', () => {
    const img = createImage(120, 90, [200, 50, 50, 255]); const mask = mk(120, 90, [[50, 35, 20, 20]]);
    const win = { x: 20, y: 5, size: 90 };
    const before = new Uint8ClampedArray(img.data);
    const out = compositeInpaint(img, green(), win, mask, { feather: 3, grow: 2 });
    expect(Array.from(img.data)).toEqual(Array.from(before)); // input untouched
    expect(px(out, 60, 45)).toEqual([0, 255, 0, 255]);        // deep inside: fully filled
    expect(px(out, 5, 5)).toEqual([200, 50, 50, 255]);          // far away: unchanged
    expect(px(out, 110, 80)).toEqual([200, 50, 50, 255]);
    const soft = px(out, 49, 45); expect(soft[1]).toBeGreaterThan(50); expect(soft[1]).toBeLessThan(255); // soft edge blends
    let changed = 0; for (let i = 0; i < out.data.length; i += 4) if (out.data[i] !== 200) changed += 1;
    expect(changed).toBeLessThan(40 * 40); expect(changed).toBeGreaterThanOrEqual(20 * 20);
  });
  it('accepts 0..1 model outputs through `scale`', () => {
    const o = new Float32Array(MODEL_SIZE * MODEL_SIZE * 3).fill(1); const img = createImage(64, 64, [0, 0, 0, 255]);
    const out = compositeInpaint(img, o, { x: 0, y: 0, size: 64 }, mk(64, 64, [[20, 20, 20, 20]]), { scale: 255, feather: 0, grow: 0 });
    expect(px(out, 30, 30)).toEqual([255, 255, 255, 255]);
  });
  it('only pixels inside the window are touched, even when the paint is bigger', () => {
    const img = createImage(100, 100, [9, 9, 9, 255]); const mask = mk(100, 100, [[0, 0, 100, 100]]);
    const out = compositeInpaint(img, green(), { x: 0, y: 0, size: 50 }, mask, { feather: 0, grow: 0 });
    expect(px(out, 10, 10)).toEqual([0, 255, 0, 255]); expect(px(out, 80, 80)).toEqual([9, 9, 9, 255]);
  });
});
