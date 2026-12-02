import { describe, it, expect } from 'vitest';
import { refineAlpha, decontaminateEdges, buildBackground, harmonizeSubject, compositeSubject, replaceBackgroundPixels, alphaOf } from '../backgroundMath.js';
import { createImage } from '../../pixels.js';

const W = 60; const H = 40;
/** red subject disc on a green backdrop; alpha is the disc with a hard edge */
function scene() {
  const img = createImage(W, H, [20, 200, 40, 255]); const alpha = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (Math.hypot(x - 30, y - 20) < 12) { const i = (y * W + x) * 4; img.data[i] = 200; img.data[i + 1] = 30; img.data[i + 2] = 30; alpha[y * W + x] = 255; }
  return { img, alpha };
}
const sum = (a) => a.reduce((s, v) => s + v, 0);

describe('backgroundMath', () => {
  it('refineAlpha: shift grows/shrinks, feather makes the edge soft', () => {
    const { alpha } = scene();
    expect(sum(refineAlpha(alpha, W, H, { feather: 0, shift: 3 }))).toBeGreaterThan(sum(alpha));
    expect(sum(refineAlpha(alpha, W, H, { feather: 0, shift: -3 }))).toBeLessThan(sum(alpha));
    const soft = refineAlpha(alpha, W, H, { feather: 4, shift: 0 }); const edge = soft[20 * W + 42]; expect(edge).toBeGreaterThan(0); expect(edge).toBeLessThan(255);
    expect(refineAlpha(alpha, W, H, { feather: 0, shift: 0 })).toEqual(alpha);
  });
  it('decontaminate: a green fringe on the subject edge turns red; the interior is unchanged', () => {
    const { img, alpha } = scene();
    // semi-transparent edge pixels that still carry the green backdrop colour
    const soft = refineAlpha(alpha, W, H, { feather: 3 });
    const fringe = (20 * W + 41) * 4; const before = img.data[fringe]; expect(soft[20 * W + 41]).toBeLessThan(250);
    img.data[fringe] = 110; img.data[fringe + 1] = 115; img.data[fringe + 2] = 35; // half red, half green: contaminated
    const out = decontaminateEdges(img, soft, { strength: 100, radius: 4 });
    expect(out.data[fringe]).toBeGreaterThan(160); expect(out.data[fringe + 1]).toBeLessThan(60); expect(before).toBeLessThan(250);
    expect(out.data[(20 * W + 30) * 4]).toBe(200);
    expect(decontaminateEdges(img, soft, { strength: 0 }).data).toEqual(img.data);
  });
  it('builds solid, gradient, image and blurred backgrounds', () => {
    const { img } = scene();
    expect(Array.from(buildBackground(W, H, { mode: 'Solid colour', color: '#102030' }).data.slice(0, 4))).toEqual([16, 32, 48, 255]);
    const g = buildBackground(W, H, { mode: 'Gradient', color: '#000000', color2: '#ffffff', angle: 90 }); // left -> right
    expect(g.data[(10 * W + 2) * 4]).toBeLessThan(20); expect(g.data[(10 * W + W - 3) * 4]).toBeGreaterThan(235);
    const gv = buildBackground(W, H, { mode: 'Gradient', color: '#000000', color2: '#ffffff', angle: 0 }); // bottom -> top
    expect(gv.data[(2 * W + 5) * 4]).toBeGreaterThan(gv.data[((H - 3) * W + 5) * 4]);
    const photo = createImage(10, 10, [10, 20, 30, 255]); photo.data.set([255, 0, 0, 255], 0);
    const im = buildBackground(W, H, { mode: 'Your image', image: photo }); expect(im.data[(H - 1) * W * 4 + (W - 1) * 4 + 2]).toBe(30);
    const bl = buildBackground(W, H, { mode: 'Blurred original', source: img, blurAmount: 80 }); expect(bl.data[(20 * W + 42) * 4]).toBeLessThan(200);
    expect(() => buildBackground(W, H, { mode: 'Your image' })).toThrow(); expect(() => buildBackground(W, H, { mode: 'Blurred original' })).toThrow();
  });
  it('composite: transparent keeps colour + alpha; opaque places the subject over the new background', () => {
    const { img, alpha } = scene();
    const t = compositeSubject(img, alpha, null); expect(t.data[3]).toBe(0); expect(t.data[(20 * W + 30) * 4 + 3]).toBe(255);
    const bg = buildBackground(W, H, { mode: 'Solid colour', color: '#0000ff' }); const o = compositeSubject(img, alpha, bg);
    expect(Array.from(o.data.slice(0, 4))).toEqual([0, 0, 255, 255]); expect(o.data[(20 * W + 30) * 4]).toBe(200);
  });
  it('keep-lighting off pulls the subject toward the scene; on leaves its colours exactly', () => {
    const { img, alpha } = scene(); const blue = { mode: 'Solid colour', color: '#0000ff', feather: 0, defringe: 0 };
    const kept = replaceBackgroundPixels(img, alpha, { ...blue, keepLighting: true }); const mixed = replaceBackgroundPixels(img, alpha, { ...blue, keepLighting: false });
    expect(kept.data[(20 * W + 30) * 4 + 2]).toBe(30); expect(mixed.data[(20 * W + 30) * 4 + 2]).toBeGreaterThan(30);
    expect(harmonizeSubject(img, alpha, buildBackground(W, H, { mode: 'Solid colour', color: '#0000ff' })).width).toBe(W);
  });
  it('replaceBackgroundPixels: transparent mode outputs the refined alpha; edge shift changes the area', () => {
    const { img, alpha } = scene();
    const t = replaceBackgroundPixels(img, alpha, { mode: 'Transparent', feather: 0, edgeShift: 0, defringe: 0 });
    expect(alphaOf(t)).toEqual(alpha);
    const grown = replaceBackgroundPixels(img, alpha, { mode: 'Transparent', feather: 0, edgeShift: 3, defringe: 0 }); expect(sum(alphaOf(grown))).toBeGreaterThan(sum(alpha));
  });
});
