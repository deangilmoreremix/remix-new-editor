import { describe, it, expect } from 'vitest';
import * as P from '../pixels.js';
import * as T from '../transforms.js';

/** Picture where every pixel encodes its own position: r=x*10, g=y*10, b=0. */
function grid(w = 10, h = 6) {
  const img = P.createImage(w, h, [0, 0, 0, 255]);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const i = (y * w + x) * 4; img.data[i] = x * 10; img.data[i + 1] = y * 10; }
  return img;
}
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
const same = (a, b, tol = 0) => a.width === b.width && a.height === b.height && a.data.every((v, i) => Math.abs(v - b.data[i]) <= tol);

describe('crop', () => {
  it('copies exactly the rectangle and clamps to the picture', () => {
    const g = grid(); const c = T.cropImage(g, { x: 2, y: 1, width: 4, height: 3 });
    expect([c.width, c.height]).toEqual([4, 3]);
    expect(px(c, 0, 0)).toEqual(px(g, 2, 1)); expect(px(c, 3, 2)).toEqual(px(g, 5, 3));
    const big = T.cropImage(g, { x: 8, y: 4, width: 99, height: 99 });
    expect([big.width, big.height]).toEqual([2, 2]);
  });
  it('planCrop: ratio, zoom and focus', () => {
    expect(T.planCrop(1600, 900, '1:1')).toMatchObject({ x: 350, y: 0, width: 900, height: 900 });
    expect(T.planCrop(1600, 900, 'original')).toMatchObject({ width: 1600, height: 900 });
    const z = T.planCrop(1600, 900, '16:9', { zoom: 200 }); expect(z.width).toBeCloseTo(800); expect(z.height).toBeCloseTo(450);
    const f = T.planCrop(1600, 900, '1:1', { focusX: 0 }); expect(f.x).toBe(0);
    const f2 = T.planCrop(1600, 900, '1:1', { focusX: 100 }); expect(f2.x + f2.width).toBeCloseTo(1600);
    expect(T.planCrop(900, 1600, '16:9').height).toBeCloseTo(900 * 9 / 16);
  });
});

describe('resize', () => {
  it('planResize: percent, edge, exact, aspect lock, no upscale', () => {
    expect(T.planResize(1000, 500, { mode: 'percent', percent: 50 })).toEqual({ width: 500, height: 250 });
    expect(T.planResize(1000, 500, { mode: 'edge', edge: 200 })).toEqual({ width: 200, height: 100 });
    expect(T.planResize(1000, 500, { mode: 'exact', width: 300 })).toEqual({ width: 300, height: 150 });
    expect(T.planResize(1000, 500, { mode: 'exact', height: 100 })).toEqual({ width: 200, height: 100 });
    expect(T.planResize(1000, 500, { mode: 'exact', width: 300, height: 300, keepAspect: false })).toEqual({ width: 300, height: 300 });
    expect(T.planResize(1000, 500, { mode: 'exact', width: 300, height: 300 })).toEqual({ width: 300, height: 150 });
    expect(T.planResize(1000, 500, { mode: 'percent', percent: 200, noUpscale: true })).toEqual({ width: 1000, height: 500 });
  });
  it('resizeImage: output size, flat stays flat, big reductions average', () => {
    expect(T.resizeImage(P.createImage(40, 20, [90, 90, 90, 255]), 10, 5).data[0]).toBe(90);
    const checker = P.createImage(8, 8, [0, 0, 0, 255]);
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) if ((x + y) % 2) { const i = (y * 8 + x) * 4; checker.data[i] = checker.data[i + 1] = checker.data[i + 2] = 255; }
    const small = T.resizeImage(checker, 2, 2); expect([small.width, small.height]).toEqual([2, 2]);
    expect(px(small, 0, 0)[0]).toBeGreaterThan(110); expect(px(small, 0, 0)[0]).toBeLessThan(145); // averaged grey, not a stray black/white pixel
    const up = T.resizeImage(grid(4, 4), 8, 8); expect([up.width, up.height]).toEqual([8, 8]);
  });
});

describe('rotate / flip / straighten', () => {
  it('90° turns are lossless and four of them return the original', () => {
    const g = grid(); let r = g; for (let i = 0; i < 4; i += 1) r = T.rotateImage(r, 90);
    expect(same(r, g)).toBe(true);
    const r90 = T.rotateImage(g, 90); expect([r90.width, r90.height]).toEqual([6, 10]);
    expect(px(r90, 5, 0)).toEqual(px(g, 0, 0)); // clockwise: top-left goes to top-right
    expect(px(T.rotateImage(g, 180), 0, 0)).toEqual(px(g, 9, 5));
    expect(px(T.rotateImage(g, -90), 0, 9)).toEqual(px(g, 0, 0));
  });
  it('arbitrary angle grows the canvas and leaves transparent corners; no-expand keeps the size', () => {
    const f = P.createImage(40, 20, [200, 100, 50, 255]);
    const r = T.rotateImage(f, 30); expect(r.width).toBeGreaterThan(40); expect(px(r, 0, 0)[3]).toBe(0); expect(px(r, Math.floor(r.width / 2), Math.floor(r.height / 2))[3]).toBe(255);
    expect([T.rotateImage(f, 30, { expand: false }).width, T.rotateImage(f, 30, { expand: false }).height]).toEqual([40, 20]);
  });
  it('flip swaps pixels across the axis', () => {
    const g = grid();
    expect(px(T.flipImage(g, { horizontal: true }), 0, 0)).toEqual(px(g, 9, 0));
    expect(px(T.flipImage(g, { vertical: true }), 0, 0)).toEqual(px(g, 0, 5));
    expect(same(T.flipImage(T.flipImage(g, { horizontal: true }), { horizontal: true }), g)).toBe(true);
    expect(same(T.flipImage(g), g)).toBe(true);
  });
  it('largestInscribedRect fits inside the rotated picture', () => {
    expect(T.largestInscribedRect(400, 300, 0)).toEqual({ width: 400, height: 300 });
    for (const a of [3, 10, 25, 45, 80]) {
      const r = T.largestInscribedRect(400, 300, a);
      expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(400); expect(Math.min(r.width, r.height)).toBeLessThanOrEqual(300);
      // all four corners of the crop must lie inside the rotated rectangle
      const t = (a * Math.PI) / 180; const hw = r.width / 2; const hh = r.height / 2;
      for (const [x, y] of [[hw, hh], [-hw, hh], [hw, -hh], [-hw, -hh]]) {
        const u = Math.abs(x * Math.cos(t) + y * Math.sin(t)); const v = Math.abs(-x * Math.sin(t) + y * Math.cos(t));
        expect(u).toBeLessThanOrEqual(200 + 1.5); expect(v).toBeLessThanOrEqual(150 + 1.5);
      }
    }
  });
  it('straighten crops away every transparent corner', () => {
    const f = P.createImage(120, 80, [10, 200, 30, 255]); const s = T.straightenImage(f, 8);
    expect(s.width).toBeLessThan(120);
    let transparent = 0; for (let i = 3; i < s.data.length; i += 4) if (s.data[i] < 250) transparent += 1;
    expect(transparent / (s.data.length / 4)).toBeLessThan(0.01);
    expect(same(T.straightenImage(f, 0), f)).toBe(true);
  });
});

describe('skew / perspective', () => {
  it('skew zero is the identity, otherwise the canvas grows', () => {
    const g = grid(); expect(same(T.skewImage(g), g)).toBe(true);
    const s = T.skewImage(g, { skewX: 20 }); expect(s.width).toBeGreaterThan(g.width); expect(s.height).toBe(g.height);
    expect(T.skewImage(g, { skewY: -15 }).height).toBeGreaterThan(g.height);
  });
  it('homography maps the corner points and the identity case is a no-op', () => {
    const quad = [[5, 3], [95, 8], [90, 70], [2, 60]]; const dst = [[0, 0], [99, 0], [99, 79], [0, 79]];
    const H = T.homography(dst, quad);
    for (let i = 0; i < 4; i += 1) { const [x, y] = dst[i]; const d = H[6] * x + H[7] * y + 1; expect((H[0] * x + H[1] * y + H[2]) / d).toBeCloseTo(quad[i][0], 4); expect((H[3] * x + H[4] * y + H[5]) / d).toBeCloseTo(quad[i][1], 4); }
    const g = grid(); expect(same(T.perspectiveImage(g, [[0, 0], [9, 0], [9, 5], [0, 5]]), g, 1)).toBe(true);
    expect(() => T.homography([[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]])).toThrow(/valid shape/);
  });
  it('keystone zero is the identity; otherwise the same size and changed', () => {
    const g = grid(40, 30); expect(same(T.keystoneImage(g), g)).toBe(true);
    const k = T.keystoneImage(g, { vertical: 30 }); expect([k.width, k.height]).toEqual([40, 30]); expect(same(k, g, 1)).toBe(false);
  });
});

describe('corners, border, shadow', () => {
  it('roundCorners clears the corner pixels and keeps the middle', () => {
    const f = P.createImage(40, 40, [255, 0, 0, 255]); const r = T.roundCorners(f, 25);
    expect(px(r, 0, 0)[3]).toBe(0); expect(px(r, 20, 20)[3]).toBe(255); expect(px(r, 20, 0)[3]).toBe(255);
    expect(same(T.roundCorners(f, 0), f)).toBe(true);
    const c = T.circleCrop(f); expect(px(c, 0, 0)[3]).toBe(0); expect(px(c, 20, 20)[3]).toBe(255);
  });
  it('addBorder grows the canvas and keeps the picture inside', () => {
    const g = grid(); const b = T.addBorder(g, { width: 4, color: '#00ff00' });
    expect([b.width, b.height]).toEqual([18, 14]); expect(px(b, 0, 0)).toEqual([0, 255, 0, 255]); expect(px(b, 4, 4)).toEqual(px(g, 0, 0));
    const p = T.addBorder(g, { width: 4, style: 'polaroid' }); expect(p.height).toBeGreaterThan(b.height);
    const d = T.addBorder(g, { width: 12, style: 'double', color: '#ffffff', innerColor: '#000000' }); expect(Array.from(d.data).includes(0)).toBe(true);
    expect(same(T.addBorder(g, { width: 0 }), g)).toBe(true);
  });
  it('dropShadow grows the canvas, puts a soft shadow offset behind the picture, and the picture is on top', () => {
    const f = P.createImage(20, 20, [255, 255, 255, 255]); const s = T.dropShadow(f, { blur: 4, offsetX: 6, offsetY: 6, opacity: 80 });
    expect(s.width).toBeGreaterThan(20); expect(s.height).toBeGreaterThan(20);
    const pad = 8; // blur*2
    expect(px(s, pad + 5, pad + 5)).toEqual([255, 255, 255, 255]);
    expect(px(s, pad + 24, pad + 24)[3]).toBeGreaterThan(0); // shadow peeks out bottom-right
    expect(px(s, 0, 0)[3]).toBe(0);
    const bg = T.dropShadow(f, { blur: 2, background: '#336699' }); expect(px(bg, 0, 0)).toEqual([51, 102, 153, 255]);
  });
});
