import { describe, it, expect } from 'vitest';
import { createMask, rectMask, ellipseMask, polygonMask, floodSelect, combineMasks, invertMask, featherMask, growMask, shrinkMask, maskCoverage, maskBox, maskIsEmpty, sampleMask, edgeMap, maskSizeFor } from '../selection.js';

const at = (m, x, y) => m.data[y * m.width + x];
const pic = (w, h, fn) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.set(fn(x, y), (y * w + x) * 4); return { data, width: w, height: h }; };

describe('shapes', () => {
  it('rectangle covers exactly its pixels, anti-aliased on fractional edges', () => {
    const m = rectMask(20, 20, 5, 5, 10, 10);
    expect(at(m, 5, 5)).toBe(255); expect(at(m, 9, 9)).toBe(255); expect(at(m, 10, 10)).toBe(0); expect(at(m, 4, 5)).toBe(0);
    expect(maskBox(m)).toEqual({ x0: 5, y0: 5, x1: 10, y1: 10 });
    const f = rectMask(20, 20, 5.5, 5, 10, 10);
    expect(at(f, 5, 7)).toBe(128);
  });
  it('ellipse is inside its box and about pi/4 of its area', () => {
    const m = ellipseMask(100, 100, 10, 10, 90, 90);
    expect(at(m, 50, 50)).toBe(255); expect(at(m, 11, 11)).toBe(0); expect(at(m, 5, 50)).toBe(0);
    expect(Math.abs(maskCoverage(m) * 10000 - Math.PI * 40 * 40)).toBeLessThan(60);
  });
  it('polygon (lasso) fills a triangle and respects even-odd', () => {
    const tri = polygonMask(40, 40, [{ x: 4, y: 4 }, { x: 36, y: 4 }, { x: 4, y: 36 }]);
    expect(at(tri, 8, 8)).toBe(255); expect(at(tri, 34, 34)).toBe(0); expect(at(tri, 30, 6)).toBe(255);
    expect(Math.abs(maskCoverage(tri) * 1600 - 512)).toBeLessThan(12);
    expect(maskIsEmpty(polygonMask(10, 10, [{ x: 1, y: 1 }, { x: 5, y: 5 }]))).toBe(true);
  });
});

describe('magic wand', () => {
  const p = pic(20, 10, (x, y) => (x < 10 ? [20, 20, 20, 255] : y === 5 ? [20, 20, 20, 255] : [240, 240, 240, 255]));
  it('contiguous fill stays in the connected region', () => {
    const m = floodSelect(p, 2, 2, 10, { contiguous: true });
    expect(at(m, 0, 0)).toBe(255); expect(at(m, 9, 9)).toBe(255);
    expect(at(m, 12, 2)).toBe(0);
    expect(at(m, 15, 5)).toBe(255); // the dark row on the right touches the dark left block
  });
  it('non-contiguous selects every matching pixel', () => {
    const q = pic(10, 3, (x) => (x % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    expect(floodSelect(q, 0, 0, 10, { contiguous: true }).data.filter(Boolean).length).toBe(3); // one column
    expect(floodSelect(q, 0, 0, 10, { contiguous: false }).data.filter(Boolean).length).toBe(15);
  });
  it('tolerance widens the match', () => {
    const q = pic(10, 1, (x) => [x * 10, x * 10, x * 10, 255]);
    const lo = floodSelect(q, 0, 0, 12).data.filter(Boolean).length;
    const hi = floodSelect(q, 0, 0, 45).data.filter(Boolean).length;
    expect(hi).toBeGreaterThan(lo); expect(lo).toBe(2);
  });
});

describe('combine, invert, feather, grow, shrink', () => {
  const a = rectMask(20, 20, 2, 2, 12, 12); const b = rectMask(20, 20, 8, 8, 18, 18);
  it('add / subtract / intersect / replace', () => {
    expect(at(combineMasks(a, b, 'add'), 15, 15)).toBe(255);
    expect(at(combineMasks(a, b, 'subtract'), 9, 9)).toBe(0); expect(at(combineMasks(a, b, 'subtract'), 3, 3)).toBe(255);
    const i = combineMasks(a, b, 'intersect'); expect(at(i, 9, 9)).toBe(255); expect(at(i, 3, 3)).toBe(0); expect(at(i, 15, 15)).toBe(0);
    expect(combineMasks(a, b, 'replace')).toBe(b); expect(combineMasks(null, b, 'add')).toBe(b);
  });
  it('invert flips every value', () => {
    const inv = invertMask(a);
    expect(at(inv, 3, 3)).toBe(0); expect(at(inv, 0, 0)).toBe(255);
    expect(Math.round((maskCoverage(a) + maskCoverage(inv)) * 1000)).toBe(1000);
  });
  it('feather softens the edge and keeps the total about equal', () => {
    const m = rectMask(60, 60, 20, 20, 40, 40);
    const f = featherMask(m, 6);
    expect(at(f, 30, 30)).toBe(255); expect(at(f, 20, 30)).toBeGreaterThan(0); expect(at(f, 20, 30)).toBeLessThan(255); expect(at(f, 5, 30)).toBe(0);
    expect(Math.abs(maskCoverage(f) - maskCoverage(m))).toBeLessThan(0.01);
  });
  it('grow and shrink move the boundary by about the radius', () => {
    const m = rectMask(60, 60, 20, 20, 40, 40);
    const g = growMask(m, 4); expect(at(g, 16, 30)).toBe(255); expect(at(g, 14, 30)).toBe(0);
    const s = shrinkMask(m, 4); expect(at(s, 24, 30)).toBe(255); expect(at(s, 22, 30)).toBe(0);
    expect(maskCoverage(g)).toBeGreaterThan(maskCoverage(m)); expect(maskCoverage(s)).toBeLessThan(maskCoverage(m));
    expect(shrinkMask(createMask(10, 10, 255), 3).data.every((v) => v === 255)).toBe(true);
  });
  it('samples with bilinear weights and finds the outline', () => {
    const m = rectMask(10, 10, 0, 0, 5, 10);
    expect(sampleMask(m, 2, 5)).toBe(1); expect(sampleMask(m, 8, 5)).toBe(0); expect(sampleMask(m, 5, 5)).toBeCloseTo(0.5, 1);
    const e = edgeMap(rectMask(10, 10, 2, 2, 8, 8));
    expect(e[2 * 10 + 5]).toBe(1); expect(e[5 * 10 + 5]).toBe(0);
  });
  it('sizes masks to the canvas with a cap', () => {
    expect(maskSizeFor(1000, 500)).toEqual({ width: 1000, height: 500, scale: 1 });
    const s = maskSizeFor(4096, 2048); expect(s.width).toBe(2048); expect(s.scale).toBe(0.5);
  });
});
