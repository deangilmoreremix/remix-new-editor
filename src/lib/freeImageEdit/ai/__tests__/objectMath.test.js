import { describe, it, expect } from 'vitest';
import { refineMask, erodeMask, keepSelectedParts, resizeSoftMask, applyAlpha, cutoutPixels, highlightSelection, cropToBounds, normaliseMask, maskBounds } from '../objectMath.js';
import { createImage } from '../../pixels.js';

const W = 40; const H = 30;
const box = (x0, y0, x1, y1) => { const m = new Uint8Array(W * H); for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) m[y * W + x] = 1; return m; };
const count = (m) => m.reduce((a, b) => a + (b > 0 ? 1 : 0), 0);

describe('objectMath', () => {
  const m = box(10, 8, 20, 18);
  it('refineMask grows, shrinks and feathers (hard edge becomes soft)', () => {
    const grown = refineMask(m, { width: W, height: H, grow: 2, feather: 0 }); expect(count(grown)).toBe(14 * 14);
    const shrunk = refineMask(m, { width: W, height: H, grow: -2, feather: 0 }); expect(count(shrunk)).toBe(6 * 6);
    const soft = refineMask(m, { width: W, height: H, feather: 3 });
    expect(soft[12 * W + 15]).toBeGreaterThan(200); expect(soft[8 * W + 15]).toBeLessThan(255); expect(soft[8 * W + 15]).toBeGreaterThan(0);
    expect(refineMask({ mask: m, width: W, height: H }, {})[12 * W + 15]).toBe(255);
    expect(() => refineMask(new Uint8Array(5), { width: W, height: H })).toThrow(/size/);
    expect(count(erodeMask(m, W, H, 1))).toBe(8 * 8);
  });
  it('keeps only the parts touched by a click (or the biggest)', () => {
    const two = box(2, 2, 6, 6); for (let y = 15; y < 25; y += 1) for (let x = 20; x < 30; x += 1) two[y * W + x] = 1;
    expect(count(keepSelectedParts(two, W, H, [{ x: 3, y: 3 }]))).toBe(16);
    expect(count(keepSelectedParts(two, W, H, [{ x: 35, y: 3 }]))).toBe(100); // click on nothing: biggest part
    expect(count(keepSelectedParts(two, W, H, [{ x: 3, y: 3 }, { x: 25, y: 20 }]))).toBe(116);
  });
  it('resizes a soft mask and thresholds it', () => {
    const soft = new Float32Array(4 * 4).fill(0); for (let y = 0; y < 4; y += 1) for (let x = 2; x < 4; x += 1) soft[y * 4 + x] = 1;
    const big = resizeSoftMask(soft, 4, 4, 16, 16, 0.5); expect(big[8 * 16 + 14]).toBe(1); expect(big[8 * 16 + 1]).toBe(0); expect(count(big)).toBeGreaterThan(100); expect(count(big)).toBeLessThan(140);
  });
  it('cutout: alpha follows the mask, colours untouched, crop to bounds', () => {
    const img = createImage(W, H, [200, 10, 10, 255]);
    const cut = cutoutPixels(img, { mask: m, width: W, height: H }, { feather: 0 });
    expect(cut.data[(12 * W + 15) * 4 + 3]).toBe(255); expect(cut.data[(2 * W + 2) * 4 + 3]).toBe(0); expect(cut.data[(12 * W + 15) * 4]).toBe(200);
    const cropped = cutoutPixels(img, { mask: m, width: W, height: H }, { feather: 0, crop: true });
    expect(cropped.width).toBe(10); expect(cropped.height).toBe(10);
    expect(cropToBounds(img, maskBounds(m, W, H), 2).width).toBe(14);
    expect(() => applyAlpha(img, new Uint8ClampedArray(3))).toThrow();
  });
  it('highlight preview dims the outside, tints the inside, outlines the edge', () => {
    const img = createImage(W, H, [100, 100, 100, 255]);
    const p = highlightSelection(img, { mask: m, width: W, height: H }, { color: '#00ff00' });
    expect(p.data[(2 * W + 2) * 4]).toBeLessThan(100); expect(p.data[(12 * W + 15) * 4 + 1]).toBeGreaterThan(100); expect(p.data[(8 * W + 12) * 4 + 1]).toBe(255);
    expect(normaliseMask({ mask: m, width: W, height: H }).width).toBe(W);
  });
});

describe('floodRegion (colour fallback for "remove" clicks)', () => {
  it('fills the region around the seed, stops at an edge, respects `within`', async () => {
    const { floodRegion } = await import('../objectMath.js');
    const img = createImage(20, 10, [200, 30, 30, 255]); for (let y = 0; y < 10; y += 1) for (let x = 10; x < 20; x += 1) { const i = (y * 20 + x) * 4; img.data[i] = 30; img.data[i + 1] = 30; img.data[i + 2] = 200; }
    const r = floodRegion(img, { x: 3, y: 5 }); expect(count(r)).toBe(100); expect(r[5 * 20 + 15]).toBe(0);
    const within = new Float32Array(200); for (let i = 0; i < 200; i += 1) within[i] = i % 20 < 5 ? 1 : 0;
    expect(count(floodRegion(img, { x: 3, y: 5 }, { within }))).toBe(50);
  });
});
