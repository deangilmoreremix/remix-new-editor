import { describe, it, expect } from 'vitest';
import { buildFaceMasks, gateSkinByColour } from '../faceMath.js';
import { smoothSkin, reduceBlemishes, brightenEyes, whitenTeeth, fixRedEye, faceLighting, applyMakeup, retouchFaces, cropPixels } from '../retouchMath.js';
import { rgbToHsl } from '../../pixels.js';
import { syntheticPortrait, regionStats, W, H, CX, CY } from './syntheticFace.js';

const setup = (opts) => { const { img, lm } = syntheticPortrait(opts); const masks = buildFaceMasks(lm, W, H); const skin = gateSkinByColour(img, masks.skin); return { img, lm, masks, skin }; };
const maxDiff = (a, b, mask, below) => { let d = 0; for (let i = 0; i < mask.length; i += 1) if (mask[i] <= below) for (let c = 0; c < 3; c += 1) d = Math.max(d, Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c])); return d; };
const px = (img, x, y) => Array.from(img.data.slice((y * W + x) * 4, (y * W + x) * 4 + 3));

describe('smoothSkin', () => {
  const { img, masks, skin } = setup();
  const out = smoothSkin(img, skin, masks.faceWidth, { strength: 60, keep: 30 });
  it('cuts the skin variance a lot but keeps the average colour', () => {
    const before = regionStats(img, skin, 0.9); const after = regionStats(out, skin, 0.9);
    expect(after.variance[0]).toBeLessThan(before.variance[0] * 0.4);
    expect(Math.abs(after.mean[0] - before.mean[0])).toBeLessThan(3);
  });
  it('does not touch the eyes, brows, lips or anything outside the face', () => {
    expect(maxDiff(img, out, skin, 0.001)).toBe(0); // zero skin weight -> byte-identical
    expect(px(out, CX + 50, CY - 40)).toEqual(px(img, CX + 50, CY - 40)); expect(px(out, CX, CY + 99)).toEqual(px(img, CX, CY + 99)); expect(px(out, 5, 5)).toEqual(px(img, 5, 5));
  });
  it('keep-texture slider puts detail back; strength 0 changes nothing', () => {
    const flat = smoothSkin(img, skin, masks.faceWidth, { strength: 60, keep: 0 }); const textured = smoothSkin(img, skin, masks.faceWidth, { strength: 60, keep: 100 });
    expect(regionStats(textured, skin, 0.9).variance[0]).toBeGreaterThan(regionStats(flat, skin, 0.9).variance[0] * 1.5);
    expect(smoothSkin(img, skin, masks.faceWidth, { strength: 0 }).data).toEqual(img.data);
  });
  it('stays edge-preserving: a hair strand across the cheek is not erased', () => {
    const copy = { data: new Uint8ClampedArray(img.data), width: W, height: H };
    for (let x = CX - 80; x < CX - 30; x += 1) { const i = ((CY + 10) * W + x) * 4; copy.data[i] = 60; copy.data[i + 1] = 45; copy.data[i + 2] = 35; copy.data[i + 4 * W] = 60; }
    const o = smoothSkin(copy, skin, masks.faceWidth, { strength: 100, keep: 0 });
    expect(o.data[((CY + 10) * W + CX - 60) * 4]).toBeLessThan(170);
  });
});

describe('reduceBlemishes', () => {
  const { img, masks, skin } = setup({ noise: 3 });
  const spots = [[CX - 60, CY + 20], [CX + 60, CY - 10], [CX + 20, CY + 50 - 20]];
  const marked = { data: new Uint8ClampedArray(img.data), width: W, height: H };
  for (const [sx, sy] of spots) for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) if (x * x + y * y <= 5) { const i = ((sy + y) * W + sx + x) * 4; marked.data[i] = 175; marked.data[i + 1] = 95; marked.data[i + 2] = 85; }
  const res = reduceBlemishes(marked, skin, masks.faceWidth, { strength: 70 });
  it('finds and fills small dark/red spots from their surroundings', () => {
    expect(res.spots).toBeGreaterThanOrEqual(3);
    for (const [sx, sy] of spots) { const before = px(marked, sx, sy); const after = px(res.image, sx, sy); expect(Math.abs(after[0] - 224)).toBeLessThan(15); expect(Math.abs(after[1] - 172)).toBeLessThan(15); expect(before[1]).toBeLessThan(110); }
  });
  it('leaves the rest of the skin and the features alone', () => {
    let changed = 0; for (let i = 0; i < img.data.length; i += 4) if (res.image.data[i] !== marked.data[i]) changed += 1;
    expect(res.spots).toBeLessThanOrEqual(5); expect(changed).toBeLessThan(spots.length * 200);
    expect(px(res.image, CX + 50, CY - 40)).toEqual(px(marked, CX + 50, CY - 40));
  });
  it('does nothing at strength 0 and ignores big features (a lip-sized dark patch)', () => {
    expect(reduceBlemishes(marked, skin, masks.faceWidth, { strength: 0 }).spots).toBe(0);
    const big = { data: new Uint8ClampedArray(img.data), width: W, height: H };
    for (let y = CY + 10; y < CY + 40; y += 1) for (let x = CX - 100; x < CX - 70; x += 1) { const i = (y * W + x) * 4; big.data[i] = 120; big.data[i + 1] = 80; big.data[i + 2] = 70; }
    expect(px(reduceBlemishes(big, skin, masks.faceWidth, { strength: 70 }).image, CX - 85, CY + 25)).toEqual([120, 80, 70]);
  });
});

describe('eyes, teeth, red-eye, lighting, makeup', () => {
  const { img, masks, skin } = setup({ noise: 0 });
  it('eye brighten lifts the whites and leaves the skin untouched', () => {
    const o = brightenEyes(img, masks, { amount: 80 });
    expect(px(o, CX + 62, CY - 40)[0]).toBeGreaterThan(px(img, CX + 62, CY - 40)[0]);
    expect(maxDiff(img, o, masks.eyes, 0.01)).toBe(0);
    expect(brightenEyes(img, masks, { amount: 0 }).data).toEqual(img.data);
  });
  it('teeth whitening makes the teeth less yellow and brighter, and does not recolour lips or the dark mouth', () => {
    const o = whitenTeeth(img, masks, { amount: 90 });
    const t0 = px(img, CX, CY + 85); const t1 = px(o, CX, CY + 85);
    expect(t1[2] - t1[0]).toBeGreaterThan(t0[2] - t0[0] + 30); // less yellow (blue closer to red)
    const hsvS = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(...c); expect(hsvS(t1)).toBeLessThan(hsvS(t0));
    expect(px(o, CX, CY + 99)).toEqual(px(img, CX, CY + 99)); // lip
    expect(px(o, CX + 26, CY + 85)).toEqual(px(img, CX + 26, CY + 85)); // dark mouth interior (not tooth-like)
  });
  it('red-eye fix reduces red in a red pupil only', () => {
    const red = { data: new Uint8ClampedArray(img.data), width: W, height: H };
    for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) if (x * x + y * y <= 16) { const i = ((CY - 40 + y) * W + CX + 50 + x) * 4; red.data[i] = 200; red.data[i + 1] = 40; red.data[i + 2] = 40; }
    const o = fixRedEye(red, masks, { amount: 100 });
    expect(px(o, CX + 50, CY - 40)[0]).toBeLessThan(110); expect(px(o, CX + 50, CY - 40)[0]).toBeLessThan(px(red, CX + 50, CY - 40)[0] - 70);
    expect(px(o, CX - 50, CY - 40)).toEqual(px(red, CX - 50, CY - 40)); // other eye (normal pupil) untouched
    expect(px(o, 5, 5)).toEqual(px(red, 5, 5));
  });
  it('face lighting brightens the face centre more than its rim, and nothing outside', () => {
    const o = faceLighting(img, masks, { amount: 100 });
    const gc = px(o, CX - 20, CY + 20)[0] - px(img, CX - 20, CY + 20)[0]; const gr = px(o, CX, CY - 140)[0] - px(img, CX, CY - 140)[0];
    expect(gc).toBeGreaterThan(5); expect(gc).toBeGreaterThan(gr); expect(px(o, 5, 5)).toEqual(px(img, 5, 5));
  });
  it('makeup tints the lips and cheeks only', () => {
    const o = applyMakeup(img, masks, skin, { lipColor: '#0000ff', lipAmount: 100, blushColor: '#ff00ff', blushAmount: 100 });
    const lip0 = px(img, CX, CY + 99); const lip1 = px(o, CX, CY + 99);
    expect(lip1[2]).toBeGreaterThan(lip0[2] + 20); expect(lip1[0]).toBeLessThan(lip0[0]);
    const ch0 = px(img, CX - 70, CY + 30); const ch1 = px(o, CX - 70, CY + 30); expect(ch1[2]).toBeGreaterThan(ch0[2]);
    expect(px(o, CX, CY - 120)).toEqual(px(img, CX, CY - 120)); expect(px(o, 5, 5)).toEqual(px(img, 5, 5));
    expect(applyMakeup(img, masks, skin, { lipAmount: 0, blushAmount: 0 }).data).toEqual(img.data);
  });
});

describe('retouchFaces (whole pipeline, windowed)', () => {
  const { img, lm } = syntheticPortrait();
  it('retouches inside the face window only and reports the work', () => {
    const { image, report } = retouchFaces(img, [lm], { smoothing: 70, blemish: 50, eyes: 30, teeth: 40, redEye: 40, lighting: 20, lipAmount: 50, blushAmount: 50 });
    expect(report).toHaveLength(1);
    const win = report[0].window;
    expect(win.width).toBeLessThan(W);
    expect(px(image, 2, 2)).toEqual(px(img, 2, 2)); expect(px(image, W - 3, H - 3)).toEqual(px(img, W - 3, H - 3));
    const before = regionStats(img, new Float32Array(W * H).map((_, i) => ((i % W > CX - 90 && i % W < CX - 60 && Math.floor(i / W) > CY - 20 && Math.floor(i / W) < CY + 10) ? 1 : 0)), 0.5);
    expect(before.n).toBeGreaterThan(100);
    expect(image.data).not.toEqual(img.data);
    expect(cropPixels(img, win).width).toBe(win.width);
  });
  it('handles several faces and skips an invalid one', () => {
    const lm2 = lm.map((p) => ({ x: p.x * 0.5 + 10, y: p.y * 0.5 + 10 }));
    const { report } = retouchFaces(img, [lm, lm2, []], { smoothing: 50 });
    expect(report).toHaveLength(2);
  });
});
