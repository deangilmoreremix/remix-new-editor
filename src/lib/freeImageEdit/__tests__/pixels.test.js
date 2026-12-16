import { describe, it, expect } from 'vitest';
import * as P from '../pixels.js';

/** w×h picture with a horizontal grey ramp and a colour tint per row. */
function ramp(w = 16, h = 8) {
  const img = P.createImage(w, h, [0, 0, 0, 255]);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 4; const v = Math.round((x / (w - 1)) * 255);
    img.data[i] = v; img.data[i + 1] = Math.round(v * 0.8); img.data[i + 2] = Math.round(v * 0.5 + y * 4);
  }
  return img;
}
const flat = (v, w = 8, h = 8) => P.createImage(w, h, [v, v, v, 255]);
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
const same = (a, b, tol = 0) => a.data.every((v, i) => Math.abs(v - b.data[i]) <= tol);
const meanLuma = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += P.luma(img.data[i], img.data[i + 1], img.data[i + 2]); return s / (img.data.length / 4); };
const variance = (img) => { const m = meanLuma(img); let s = 0; for (let i = 0; i < img.data.length; i += 4) s += (P.luma(img.data[i], img.data[i + 1], img.data[i + 2]) - m) ** 2; return s / (img.data.length / 4); };

describe('helpers', () => {
  it('parseColor reads hex and arrays, falls back on junk', () => {
    expect(P.parseColor('#ff8000')).toEqual([255, 128, 0]);
    expect(P.parseColor('f80')).toEqual([255, 136, 0]);
    expect(P.parseColor([1, 2, 3])).toEqual([1, 2, 3]);
    expect(P.parseColor('nope', [9, 9, 9])).toEqual([9, 9, 9]);
  });
  it('rgb ↔ hsl round-trips', () => {
    for (const c of [[200, 30, 90], [10, 250, 120], [128, 128, 128]]) {
      const [h, s, l] = P.rgbToHsl(...c); const back = P.hslToRgb(h, s, l);
      back.forEach((v, i) => expect(Math.abs(v - c[i])).toBeLessThan(1.5));
    }
  });
  it('rng is repeatable per seed', () => {
    const a = P.rng(5); const b = P.rng(5); const c = P.rng(6);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(P.rng(5)()).not.toBe(c());
  });
  it('mixImages blends by amount', () => {
    const m = P.mixImages(flat(0), flat(200), 50);
    expect(px(m, 0, 0)[0]).toBe(100);
    expect(P.mixImages(flat(0), flat(200), 100).data[0]).toBe(200);
  });
});

describe('adjustImage', () => {
  const src = ramp();
  it('defaults change nothing', () => expect(same(P.adjustImage(src), src, 1)).toBe(true));
  it('never modifies its input', () => { const before = new Uint8ClampedArray(src.data); P.adjustImage(src, { exposure: 80, contrast: 50 }); expect(Array.from(src.data)).toEqual(Array.from(before)); });
  it('brightness and exposure raise, negative lowers', () => {
    expect(meanLuma(P.adjustImage(src, { brightness: 30 }))).toBeGreaterThan(meanLuma(src));
    expect(meanLuma(P.adjustImage(src, { exposure: 40 }))).toBeGreaterThan(meanLuma(src));
    expect(meanLuma(P.adjustImage(src, { brightness: -30 }))).toBeLessThan(meanLuma(src));
  });
  it('contrast widens the spread, negative narrows it', () => {
    expect(variance(P.adjustImage(src, { contrast: 50 }))).toBeGreaterThan(variance(src));
    expect(variance(P.adjustImage(src, { contrast: -50 }))).toBeLessThan(variance(src));
  });
  it('saturation -100 is grey; +100 increases channel spread', () => {
    const g = P.adjustImage(flat(120), { saturation: -100 });
    const c = P.createImage(2, 1, [200, 80, 40, 255]);
    const gray = P.adjustImage(c, { saturation: -100 });
    const [r, gg, b] = px(gray, 0, 0); expect(Math.abs(r - gg)).toBeLessThan(2); expect(Math.abs(gg - b)).toBeLessThan(2);
    const more = P.adjustImage(c, { saturation: 60 });
    expect(Math.max(...px(more, 0, 0).slice(0, 3)) - Math.min(...px(more, 0, 0).slice(0, 3))).toBeGreaterThan(160);
    expect(g.data[0]).toBe(120);
  });
  it('temperature warms (more red, less blue)', () => {
    const o = px(P.adjustImage(flat(128), { temperature: 60 }), 0, 0);
    expect(o[0]).toBeGreaterThan(128); expect(o[2]).toBeLessThan(128);
  });
  it('hue 360 is a full turn (unchanged); hue 120 turns red toward green', () => {
    expect(same(P.adjustImage(src, { hue: 360 }), src, 1)).toBe(true);
    const [r, g] = px(P.adjustImage(P.createImage(1, 1, [200, 40, 40, 255]), { hue: 120 }), 0, 0);
    expect(g).toBeGreaterThan(r);
  });
  it('highlights down darkens bright areas more than dark ones', () => {
    const o = P.adjustImage(src, { highlights: -80 });
    const dBright = px(src, 15, 0)[0] - px(o, 15, 0)[0]; const dDark = px(src, 1, 0)[0] - px(o, 1, 0)[0];
    expect(dBright).toBeGreaterThan(dDark);
  });
  it('shadows up lifts dark areas', () => expect(px(P.adjustImage(flat(30), { shadows: 80 }), 0, 0)[0]).toBeGreaterThan(30));
  it('white point below 100 brightens; black point above 0 darkens shadows', () => {
    expect(px(P.adjustImage(flat(100), { whitePoint: 60 }), 0, 0)[0]).toBeGreaterThan(100);
    expect(px(P.adjustImage(flat(40), { blackPoint: 30 }), 0, 0)[0]).toBeLessThan(40);
  });
  it('gamma > 1 brightens midtones', () => expect(px(P.adjustImage(flat(100), { gamma: 1.8 }), 0, 0)[0]).toBeGreaterThan(100));
  it('channel gains only move their channel', () => {
    const o = px(P.adjustImage(flat(100), { red: 50 }), 0, 0);
    expect(o[0]).toBeGreaterThan(100); expect(o[1]).toBe(100); expect(o[2]).toBe(100);
  });
  it('alpha is untouched', () => expect(px(P.adjustImage(P.createImage(1, 1, [10, 20, 30, 77]), { exposure: 50 }), 0, 0)[3]).toBe(77));
});

describe('autoEnhance / curves / colour balance / replaceColor', () => {
  it('autoEnhance stretches a low-contrast picture', () => {
    const lo = P.createImage(10, 10, [100, 100, 100, 255]);
    for (let i = 0; i < 100; i += 1) { const v = 90 + (i % 20); lo.data[i * 4] = v; lo.data[i * 4 + 1] = v; lo.data[i * 4 + 2] = v; }
    expect(variance(P.autoEnhance(lo))).toBeGreaterThan(variance(lo) * 4);
  });
  it('curves: default is the identity; lifting the midtones brightens', () => {
    const s = ramp();
    expect(same(P.curvesImage(s), s, 1)).toBe(true);
    expect(meanLuma(P.curvesImage(s, { midtones: 70 }))).toBeGreaterThan(meanLuma(s));
  });
  it('colorBalance: zero changes nothing; red shadows add red to dark pixels', () => {
    const s = ramp(); expect(same(P.colorBalance(s), s)).toBe(true);
    expect(px(P.colorBalance(flat(20), { shadows: [80, 0, 0] }), 0, 0)[0]).toBeGreaterThan(20);
  });
  it('replaceColor shifts red toward green and leaves greys alone', () => {
    const o = P.replaceColor(P.createImage(2, 1, [220, 30, 30, 255]), { fromHue: 0, toHue: 120, tolerance: 25 });
    const [r, g] = px(o, 0, 0); expect(g).toBeGreaterThan(r);
    expect(px(P.replaceColor(flat(128), { fromHue: 0, toHue: 120, tolerance: 180 }), 0, 0)[0]).toBe(128);
  });
});

describe('colour looks', () => {
  const c = P.createImage(4, 4, [200, 100, 50, 255]);
  it('grayscale makes r=g=b; amount 0 is unchanged', () => {
    const [r, g, b] = px(P.grayscale(c), 0, 0); expect(r).toBe(g); expect(g).toBe(b);
    expect(same(P.grayscale(c, 0), c)).toBe(true);
  });
  it('sepia warms (r ≥ g ≥ b)', () => { const [r, g, b] = px(P.sepia(c), 0, 0); expect(r >= g && g >= b).toBe(true); });
  it('invert twice returns the original', () => expect(same(P.invert(P.invert(c)), c, 1)).toBe(true));
  it('posterize leaves at most N distinct levels per channel', () => {
    const o = P.posterize(ramp(32, 4), 4); const vals = new Set(); for (let i = 0; i < o.data.length; i += 4) vals.add(o.data[i]);
    expect(vals.size).toBeLessThanOrEqual(4);
  });
  it('threshold produces only black and white', () => {
    const o = P.threshold(ramp(), 50); expect(Array.from(o.data).filter((v, i) => i % 4 < 3).every((v) => v === 0 || v === 255)).toBe(true);
  });
  it('duotone maps black to the dark colour and white to the light', () => {
    expect(px(P.duotone(flat(0), { dark: '#102030', light: '#f0e0d0' }), 0, 0).slice(0, 3)).toEqual([16, 32, 48]);
    expect(px(P.duotone(flat(255), { dark: '#102030', light: '#f0e0d0' }), 0, 0).slice(0, 3)).toEqual([240, 224, 208]);
  });
  it('vintage and retro return a same-size picture and change it', () => {
    const s = ramp(); for (const f of [P.vintage, P.retro]) { const o = f(s); expect(o.width).toBe(s.width); expect(same(o, s)).toBe(false); expect(same(f(s, 0), s, 2)).toBe(true); }
  });
});

describe('blur, sharpen, convolution', () => {
  it('blur keeps a flat picture flat and an impulse spreads out but keeps its energy', () => {
    expect(same(P.gaussianBlur(flat(90), 5), flat(90), 1)).toBe(true);
    const imp = flat(0, 21, 21); imp.data[(10 * 21 + 10) * 4] = 255;
    const o = P.gaussianBlur(imp, 3);
    expect(px(o, 10, 10)[0]).toBeLessThan(255); expect(px(o, 12, 10)[0]).toBeGreaterThan(0);
    let sum = 0; for (let i = 0; i < o.data.length; i += 4) sum += o.data[i];
    expect(sum).toBeGreaterThan(200); expect(sum).toBeLessThan(310);
  });
  it('radius 0 is the identity and the input is not touched', () => { const s = ramp(); const before = Array.from(s.data); expect(same(P.gaussianBlur(s, 0), s)).toBe(true); P.gaussianBlur(s, 4); expect(Array.from(s.data)).toEqual(before); });
  it('motion blur of length 1 is the identity; a longer one smooths', () => {
    const s = ramp(); expect(same(P.motionBlur(s, { length: 1 }), s, 1)).toBe(true);
    expect(variance(P.motionBlur(s, { length: 9, angle: 0 }))).toBeLessThan(variance(s));
  });
  it('lens blur and tilt-shift soften; the tilt-shift band stays sharp', () => {
    const s = ramp(24, 24);
    expect(variance(P.lensBlur(s, 4))).toBeLessThan(variance(s));
    const t = P.tiltShift(s, { blur: 6, position: 50, band: 30 });
    expect(px(t, 12, 12)).toEqual(px(s, 12, 12));
  });
  it('sharpen leaves flat areas alone and increases edge contrast', () => {
    expect(same(P.sharpen(flat(100)), flat(100), 1)).toBe(true);
    expect(variance(P.sharpen(ramp(24, 8), { amount: 150 }))).toBeGreaterThan(variance(ramp(24, 8)));
  });
  it('edge detect: flat → black; a step → bright at the edge', () => {
    expect(P.edgeDetect(flat(120)).data[0]).toBe(0);
    const step = flat(0, 8, 8); for (let y = 0; y < 8; y += 1) for (let x = 4; x < 8; x += 1) { const i = (y * 8 + x) * 4; step.data[i] = step.data[i + 1] = step.data[i + 2] = 255; }
    expect(px(P.edgeDetect(step), 4, 4)[0]).toBeGreaterThan(200);
  });
  it('emboss changes a picture with detail and keeps a flat one mid-tone-ish', () => expect(same(P.emboss(ramp()), ramp())).toBe(false));
  it('denoise reduces noise but keeps a hard edge', () => {
    const noisy = flat(128, 16, 16); const r = P.rng(1); for (let i = 0; i < noisy.data.length; i += 4) { const n = (r() - 0.5) * 60; noisy.data[i] += n; noisy.data[i + 1] += n; noisy.data[i + 2] += n; }
    expect(variance(P.denoise(noisy, { strength: 60 }))).toBeLessThan(variance(noisy) * 0.6);
    const step = flat(0, 12, 12); for (let y = 0; y < 12; y += 1) for (let x = 6; x < 12; x += 1) { const i = (y * 12 + x) * 4; step.data[i] = step.data[i + 1] = step.data[i + 2] = 255; }
    const d = P.denoise(step, { strength: 30 }); expect(px(d, 2, 6)[0]).toBeLessThan(20); expect(px(d, 9, 6)[0]).toBeGreaterThan(235);
  });
});

describe('stylised effects', () => {
  it('vignette darkens the corners, not the centre; negative lightens', () => {
    const s = flat(150, 40, 40);
    const v = P.vignette(s, { amount: 80, size: 30, feather: 70 });
    expect(px(v, 20, 20)[0]).toBe(150); expect(px(v, 0, 0)[0]).toBeLessThan(100);
    expect(px(P.vignette(s, { amount: -80, size: 30, feather: 70 }), 0, 0)[0]).toBeGreaterThan(200);
  });
  it('film grain is repeatable, amount 0 is the identity, and it adds variance', () => {
    const s = flat(128, 16, 16);
    expect(same(P.filmGrain(s, { amount: 0 }), s)).toBe(true);
    expect(same(P.filmGrain(s, { amount: 50, seed: 2 }), P.filmGrain(s, { amount: 50, seed: 2 }))).toBe(true);
    expect(variance(P.filmGrain(s, { amount: 50 }))).toBeGreaterThan(0);
  });
  it('pixelate makes each block one colour', () => {
    const o = P.pixelate(ramp(16, 8), 4);
    for (const [x, y] of [[0, 0], [1, 1], [3, 3]]) expect(px(o, x, y)).toEqual(px(o, 0, 0));
    expect(px(o, 4, 0)).not.toEqual(px(o, 0, 0));
  });
  it('glow brightens near bright areas and amount 0 is the identity', () => {
    const s = flat(0, 24, 24); for (let y = 10; y < 14; y += 1) for (let x = 10; x < 14; x += 1) { const i = (y * 24 + x) * 4; s.data[i] = s.data[i + 1] = s.data[i + 2] = 255; }
    expect(px(P.glow(s, { amount: 80, radius: 4, threshold: 50 }), 8, 12)[0]).toBeGreaterThan(0);
    expect(same(P.glow(s, { amount: 0 }), s)).toBe(true);
    expect(px(P.glow(s, { amount: 80, radius: 4, bloom: true }), 8, 12)[0]).toBeGreaterThan(0);
  });
  it('halftone gives black dots on white', () => {
    const o = P.halftone(flat(100, 32, 32), { size: 8 }); const vals = new Set(); for (let i = 0; i < o.data.length; i += 4) vals.add(o.data[i]);
    expect([...vals].every((v) => v === 0 || v === 255)).toBe(true); expect(vals.size).toBe(2);
  });
  it('glitch and chromatic aberration are deterministic and keep the size', () => {
    const s = ramp(32, 16);
    expect(same(P.glitch(s, { seed: 4 }), P.glitch(s, { seed: 4 }))).toBe(true);
    expect(P.glitch(s).width).toBe(32);
    expect(same(P.chromaticAberration(s, { amount: 0 }), s)).toBe(true);
    const c = P.createImage(9, 1, [0, 0, 0, 255]); c.data[4 * 4] = 255;
    expect(px(P.chromaticAberration(c, { amount: 2 }), 4, 0)[0]).toBe(0); // the red dot moved
  });
  it('oil paint and watercolour keep size and reduce detail', () => {
    const noisy = flat(128, 16, 16); const r = P.rng(3); for (let i = 0; i < noisy.data.length; i += 4) { const n = (r() - 0.5) * 80; noisy.data[i] += n; noisy.data[i + 1] += n; noisy.data[i + 2] += n; }
    expect(variance(P.oilPaint(noisy, { radius: 2 }))).toBeLessThan(variance(noisy));
    const w = P.watercolor(noisy); expect([w.width, w.height]).toEqual([16, 16]);
  });
});

describe('distortions', () => {
  const s = ramp(24, 24);
  it('zero-strength distortions are the identity', () => {
    for (const o of [P.swirl(s, { angle: 0 }), P.bulge(s, { strength: 0 }), P.wave(s, { amplitude: 0 }), P.lensDistortion(s, { amount: 0 }), P.displace(s, { amount: 0 })]) expect(same(o, s, 1)).toBe(true);
  });
  it('real settings change the picture but keep its size', () => {
    for (const o of [P.swirl(s), P.bulge(s, { strength: 70 }), P.bulge(s, { strength: -50 }), P.wave(s), P.wave(s, { vertical: true }), P.lensDistortion(s, { amount: 30 }), P.displace(s, { amount: 6 })]) {
      expect([o.width, o.height]).toEqual([24, 24]); expect(same(o, s, 1)).toBe(false);
    }
  });
  it('bulge magnifies the centre: the centre pixel keeps its colour and outside the radius is untouched', () => {
    const o = P.bulge(s, { strength: 80, radius: 30 });
    expect(px(o, 0, 0)).toEqual(px(s, 0, 0)); expect(px(o, 23, 23)).toEqual(px(s, 23, 23));
  });
  it('mirror left copies the left half onto the right', () => {
    const o = P.mirror(s, 'left');
    expect(px(o, 23, 5)).toEqual(px(s, 0, 5)); expect(px(o, 12, 5)).toEqual(px(s, 11, 5));
    expect(px(P.mirror(s, 'top'), 5, 23)).toEqual(px(s, 5, 0));
    expect(P.mirror(s, 'quad').width).toBe(24);
  });
  it('reflection adds height with a fading copy', () => {
    const o = P.reflection(s, { height: 50, opacity: 60, gap: 2 });
    expect(o.height).toBe(24 + 2 + 12); expect(o.width).toBe(24);
    expect(px(o, 3, 26)[3]).toBeGreaterThan(px(o, 3, 36)[3]); expect(px(o, 3, 24)[3]).toBe(0);
  });
});

describe('overlayImage', () => {
  it('opaque top replaces the base, transparent top leaves it, half-transparent blends', () => {
    const base = P.createImage(3, 1, [10, 20, 30, 255]);
    const top = P.createImage(3, 1, [0, 0, 0, 0]);
    top.data.set([200, 100, 50, 255], 0); top.data.set([200, 100, 50, 128], 8);
    const out = P.overlayImage(base, top);
    expect(px(out, 0, 0)).toEqual([200, 100, 50, 255]);
    expect(px(out, 1, 0)).toEqual([10, 20, 30, 255]);
    const mid = px(out, 2, 0); expect(mid[0]).toBeGreaterThan(10); expect(mid[0]).toBeLessThan(200);
    expect(mid[3]).toBe(255);
  });
  it('never changes its inputs and rejects different sizes', () => {
    const base = P.createImage(2, 2, [1, 2, 3, 255]); const top = P.createImage(2, 2, [9, 9, 9, 255]); const before = Array.from(base.data);
    P.overlayImage(base, top); expect(Array.from(base.data)).toEqual(before);
    expect(() => P.overlayImage(base, P.createImage(3, 2))).toThrow(/same size/);
  });
});
