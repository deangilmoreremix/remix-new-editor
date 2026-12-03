import { describe, it, expect } from 'vitest';
import { fillPolygon, blurField, boxBlur, dilateField, erodeField, guidedFilter, labelComponents, ellipseField, median, scalePolygon } from '../fieldMath.js';

const sum = (f) => f.reduce((a, b) => a + b, 0);

describe('fieldMath', () => {
  it('fills a square polygon exactly and keeps outside empty', () => {
    const f = fillPolygon([{ x: 2, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 6 }, { x: 2, y: 6 }], 12, 10);
    expect(sum(f)).toBe(6 * 4); expect(f[3 * 12 + 3]).toBe(1); expect(f[0]).toBe(0); expect(f[3 * 12 + 9]).toBe(0);
  });
  it('fills a triangle with about half the box and ignores < 3 points', () => {
    const t = fillPolygon([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }], 20, 20); expect(sum(t)).toBeGreaterThan(180); expect(sum(t)).toBeLessThan(220);
    expect(sum(fillPolygon([{ x: 1, y: 1 }], 5, 5))).toBe(0);
  });
  it('blur keeps total mass (away from edges) and softens; box blur of radius 0 is a copy', () => {
    const f = new Float32Array(41 * 41); f[20 * 41 + 20] = 100;
    const b = blurField(f, 41, 41, 4); expect(sum(b)).toBeCloseTo(100, 3); expect(b[20 * 41 + 20]).toBeLessThan(100); expect(b[20 * 41 + 20]).toBeGreaterThan(b[20 * 41 + 24]);
    expect(Array.from(boxBlur(f, 41, 41, 0))).toEqual(Array.from(f));
  });
  it('dilate grows and erode shrinks by the radius', () => {
    const f = fillPolygon([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }], 30, 30);
    expect(sum(dilateField(f, 30, 30, 2))).toBe(14 * 14); expect(sum(erodeField(f, 30, 30, 2))).toBe(6 * 6);
  });
  it('guided filter flattens noise but keeps a strong step edge', () => {
    const w = 60; const h = 30; const g = new Float32Array(w * h); let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) g[y * w + x] = (x < 30 ? 60 : 200) + rnd() * 10;
    const q = guidedFilter(g, g, w, h, 3, 15 * 15);
    const sd = (arr, x0, x1) => { const v = []; for (let y = 5; y < 25; y += 1) for (let x = x0; x < x1; x += 1) v.push(arr[y * w + x]); const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
    expect(sd(q, 5, 25)).toBeLessThan(sd(g, 5, 25) * 0.5);
    expect(q[15 * w + 40] - q[15 * w + 20]).toBeGreaterThan(120); // the edge is still there
  });
  it('labels components, ellipse field, median, scalePolygon', () => {
    const b = new Uint8Array(100); b[11] = b[12] = 1; b[55] = 1;
    const c = labelComponents(b, 10, 10); expect(c.length).toBe(2); expect(c.map((x) => x.pixels.length).sort()).toEqual([1, 2]);
    const e = ellipseField(10, 10, 5, 5, 21, 21, 0.3); expect(e[10 * 21 + 10]).toBe(1); expect(e[0]).toBe(0);
    expect(median([5, 1, 9])).toBe(5); expect(median([1, 2, 3, 4])).toBe(2.5);
    const sp = scalePolygon([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }], 2); expect(sp[0]).toEqual({ x: -1, y: -1 });
  });
});
