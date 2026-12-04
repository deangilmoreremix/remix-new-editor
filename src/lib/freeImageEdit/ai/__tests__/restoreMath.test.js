import { describe, it, expect } from 'vitest';
import { removeSpecks, removeColourCast, colourCastGains, lowLightEnhance, restorePhoto } from '../restoreMath.js';
import { createImage, rng } from '../../pixels.js';

const W = 80; const H = 60;
const lum = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]; return s / (img.data.length / 4); };
const meanCh = (img, c) => { let s = 0; for (let i = c; i < img.data.length; i += 4) s += img.data[i]; return s / (img.data.length / 4); };
/** a smooth two-tone scene (with a real edge in the middle) */
function scene(base = [120, 110, 100]) { const img = createImage(W, H, [...base, 255]); for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { const i = (y * W + x) * 4; const k = x > W / 2 ? 1.25 : 0.85; img.data[i] = base[0] * k; img.data[i + 1] = base[1] * k; img.data[i + 2] = base[2] * k; } return img; }
const px = (img, x, y) => Array.from(img.data.slice((y * W + x) * 4, (y * W + x) * 4 + 3));

describe('removeSpecks (dust & scratches, not AI)', () => {
  it('removes bright dust, dark specks and a thin scratch, keeps the real edge', () => {
    const img = scene();
    const set = (x, y, v) => { const i = (y * W + x) * 4; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; };
    set(10, 10, 255); set(11, 10, 255); set(20, 30, 5); set(21, 31, 5); for (let y = 5; y < 45; y += 1) set(60, y, 250);
    const edgeBefore = [px(img, 39, 30), px(img, 41, 30)];
    const { image, specks } = removeSpecks(img, { strength: 70 });
    expect(specks).toBeGreaterThanOrEqual(3);
    expect(px(image, 10, 10)[0]).toBeLessThan(140); expect(px(image, 20, 30)[0]).toBeGreaterThan(80); expect(px(image, 60, 25)[0]).toBeLessThan(180);
    expect([px(image, 39, 30), px(image, 41, 30)]).toEqual(edgeBefore);
    expect(removeSpecks(img, { strength: 0 }).specks).toBe(0);
  });
  it('does not eat a big bright object', () => {
    const img = scene(); for (let y = 20; y < 36; y += 1) for (let x = 15; x < 31; x += 1) { const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 250; }
    expect(px(removeSpecks(img, { strength: 100 }).image, 22, 28)[0]).toBe(250);
  });
});

describe('colour cast', () => {
  const cast = scene([100, 100, 100]); for (let i = 0; i < cast.data.length; i += 4) { cast.data[i] *= 1.35; cast.data[i + 2] *= 0.7; } // yellow-orange cast
  it('gray-world / white-patch / auto pull the channels together', () => {
    const spread = (img) => Math.max(meanCh(img, 0), meanCh(img, 1), meanCh(img, 2)) - Math.min(meanCh(img, 0), meanCh(img, 1), meanCh(img, 2));
    for (const method of ['Gray-world', 'White patch', 'Auto']) expect(spread(removeColourCast(cast, { method, amount: 100 })), method).toBeLessThan(spread(cast) * 0.45);
    expect(removeColourCast(cast, { method: 'Off' }).data).toEqual(cast.data); expect(removeColourCast(cast, { method: 'Auto', amount: 0 }).data).toEqual(cast.data);
    const g = colourCastGains(cast, 'Gray-world'); expect(g[0]).toBeLessThan(1); expect(g[2]).toBeGreaterThan(1);
    expect(spread(removeColourCast(cast, { method: 'Gray-world', amount: 50 }))).toBeGreaterThan(spread(removeColourCast(cast, { method: 'Gray-world', amount: 100 })));
  });
});

describe('lowLightEnhance', () => {
  const dark = scene([30, 28, 26]); const r = rng(5);
  for (let i = 0; i < dark.data.length; i += 4) { const n = (r() - 0.5) * 16; dark.data[i] += n; dark.data[i + 1] += (r() - 0.5) * 16; dark.data[i + 2] += (r() - 0.5) * 16; }
  const chromaNoise = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += Math.abs(img.data[i] - img.data[i + 1]) + Math.abs(img.data[i + 2] - img.data[i + 1]); return s / (img.data.length / 4); };
  it('brightens a dark picture and keeps highlights from clipping', () => {
    const out = lowLightEnhance(dark, { lift: 70, lumaNoise: 0, colorNoise: 0 }); expect(lum(out)).toBeGreaterThan(lum(dark) * 1.6);
    const bright = createImage(8, 8, [250, 250, 250, 255]); expect(lowLightEnhance(bright, { lift: 100, lumaNoise: 0, colorNoise: 0 }).data[0]).toBeGreaterThan(240);
  });
  it('colour-speckle removal cuts chroma noise; luma noise reduction smooths grain', () => {
    expect(chromaNoise(lowLightEnhance(dark, { lift: 0, lumaNoise: 0, colorNoise: 80 }))).toBeLessThan(chromaNoise(dark) * 0.6);
    const sd = (img) => { const v = []; for (let i = 0; i < img.data.length; i += 4) v.push(img.data[i + 1]); const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
    const flat = createImage(W, H, [60, 60, 60, 255]); for (let i = 0; i < flat.data.length; i += 4) { const n = (r() - 0.5) * 20; flat.data[i] = flat.data[i + 1] = flat.data[i + 2] = 60 + n; }
    expect(sd(lowLightEnhance(flat, { lift: 0, lumaNoise: 80, colorNoise: 0 }))).toBeLessThan(sd(flat) * 0.6);
    expect(lowLightEnhance(dark, { lift: 0, lumaNoise: 0, colorNoise: 0 }).data).toEqual(dark.data);
  });
});

describe('restorePhoto pipeline', () => {
  it('defaults change a dusty, cast picture; low-light adds brightness; fade adds contrast', () => {
    const img = scene([110, 100, 90]); for (let i = 0; i < img.data.length; i += 4) img.data[i + 2] *= 0.7; img.data[(10 * W + 10) * 4] = 255;
    const o = restorePhoto(img, {}); expect(o.data).not.toEqual(img.data); expect(o.data[(10 * W + 10) * 4]).toBeLessThan(200);
    expect(lum(restorePhoto(img, { lowLight: 80 }))).toBeGreaterThan(lum(restorePhoto(img, {})));
    const flat = createImage(W, H, [128, 128, 128, 255]); for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { const i = (y * W + x) * 4; const v = 100 + (x / W) * 50; flat.data[i] = flat.data[i + 1] = flat.data[i + 2] = v; }
    const f = restorePhoto(flat, { scratches: 0, castMethod: 'Off', lumaNoise: 0, colorNoise: 0, fade: 100 }); expect(f.data[(5 * W + W - 2) * 4]).toBeGreaterThan(240); expect(f.data[(5 * W + 1) * 4]).toBeLessThan(15);
    expect(restorePhoto(img, { scratches: 0, castMethod: 'Off', lumaNoise: 0, colorNoise: 0 }).data).toEqual(img.data);
  });
});
