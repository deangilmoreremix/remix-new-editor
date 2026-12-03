import { describe, it, expect } from 'vitest';
import { dabClone, dabHeal, spotHeal, dabDodgeBurn, dabSmudge, createSmudge, dabBlur, dabSharpen, dabColorReplace, dabErase, falloff, meanColor } from '../retouchBrushes.js';
import { RetouchStroke } from '../retouchStroke.js';

const pic = (w, h, fn = () => [128, 128, 128, 255]) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const c = fn(x, y); data.set(c, (y * w + x) * 4); }
  return { data, width: w, height: h };
};
const px = (p, x, y) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));
const same = (a, b) => a.data.every((v, i) => v === b.data[i]);
const copy = (p) => ({ data: new Uint8ClampedArray(p.data), width: p.width, height: p.height });

describe('brush profile', () => {
  it('is 1 inside the hard core, 0 at the edge and monotonic between', () => {
    expect(falloff(0, 10, 0.5)).toBe(1);
    expect(falloff(5, 10, 0.5)).toBe(1);
    expect(falloff(10, 10, 0.5)).toBe(0);
    expect(falloff(7, 10, 0.5)).toBeGreaterThan(falloff(9, 10, 0.5));
  });
});

describe('dab bounds and no-ops', () => {
  const base = pic(40, 40, (x, y) => [x * 6 + ((x + y) % 3) * 20, 90 + ((x * y) % 5) * 10, 200 - x * 3, 255]);
  const tools = {
    dodge: (p) => dabDodgeBurn(p, 20, 20, { radius: 6, exposure: 1, mode: 'dodge', range: 'midtones' }),
    burn: (p) => dabDodgeBurn(p, 20, 20, { radius: 6, exposure: 1, mode: 'burn', range: 'midtones' }),
    blur: (p) => dabBlur(p, 20, 20, { radius: 6, strength: 1 }),
    sharpen: (p) => dabSharpen(p, 20, 20, { radius: 6, strength: 1 }),
    recolor: (p) => dabColorReplace(p, 20, 20, { radius: 6, color: [255, 0, 0], sample: [120, 90, 120], tolerance: 100 }),
    erase: (p) => dabErase(p, 20, 20, { radius: 6, opacity: 1 }),
    clone: (p) => dabClone(p, copy(base), 20, 20, { radius: 6, offsetX: 10, offsetY: 0 }),
    heal: (p) => dabHeal(p, copy(base), 20, 20, { radius: 6, offsetX: 10, offsetY: 0 }),
    spot: (p) => spotHeal(p, 20, 20, { radius: 6 }),
  };
  Object.entries(tools).forEach(([name, run]) => {
    it(`${name} only changes pixels inside the brush radius`, () => {
      const p = copy(base); run(p);
      let changed = 0;
      for (let y = 0; y < 40; y += 1) for (let x = 0; x < 40; x += 1) {
        const diff = px(p, x, y).some((v, i) => v !== px(base, x, y)[i]);
        if (diff) { changed += 1; expect(Math.hypot(x + 0.5 - 20, y + 0.5 - 20)).toBeLessThan(6); }
      }
      expect(changed).toBeGreaterThan(0);
    });
  });
  it('strength 0 / opacity 0 / exposure 0 are no-ops', () => {
    const a = copy(base); dabDodgeBurn(a, 20, 20, { radius: 6, exposure: 0, mode: 'dodge' }); expect(same(a, base)).toBe(true);
    const b = copy(base); dabBlur(b, 20, 20, { radius: 6, strength: 0 }); expect(same(b, base)).toBe(true);
    const c = copy(base); dabSharpen(c, 20, 20, { radius: 6, strength: 0 }); expect(same(c, base)).toBe(true);
    const d = copy(base); dabClone(d, pic(40, 40, () => [0, 0, 0, 255]), 20, 20, { radius: 6, offsetX: 0, offsetY: 0, opacity: 0 }); expect(same(d, base)).toBe(true);
    const e = copy(base); dabErase(e, 20, 20, { radius: 6, opacity: 0 }); expect(same(e, base)).toBe(true);
    const f = copy(base); const sm = createSmudge(); dabSmudge(f, sm, 10, 20, { radius: 5, strength: 0 }); dabSmudge(f, sm, 16, 20, { radius: 5, strength: 0 }); expect(same(f, base)).toBe(true);
  });
  it('respects a selection weight of 0', () => {
    const p = copy(base); dabDodgeBurn(p, 20, 20, { radius: 6, exposure: 1, mode: 'dodge', weight: () => 0 });
    expect(same(p, base)).toBe(true);
  });
});

describe('dodge and burn', () => {
  it('dodge brightens and burn darkens, per range', () => {
    const mid = pic(20, 20, () => [128, 128, 128, 255]);
    const d = copy(mid); dabDodgeBurn(d, 10, 10, { radius: 6, exposure: 1, mode: 'dodge', range: 'midtones' });
    const b = copy(mid); dabDodgeBurn(b, 10, 10, { radius: 6, exposure: 1, mode: 'burn', range: 'midtones' });
    expect(px(d, 10, 10)[0]).toBeGreaterThan(128);
    expect(px(b, 10, 10)[0]).toBeLessThan(128);
  });
  it('the range limits which tones change', () => {
    const dark = pic(20, 20, () => [20, 20, 20, 255]);
    const light = pic(20, 20, () => [240, 240, 240, 255]);
    const a = copy(dark); dabDodgeBurn(a, 10, 10, { radius: 6, exposure: 1, mode: 'dodge', range: 'highlights' });
    const b = copy(light); dabDodgeBurn(b, 10, 10, { radius: 6, exposure: 1, mode: 'dodge', range: 'highlights' });
    expect(px(a, 10, 10)[0]).toBe(20);
    expect(px(b, 10, 10)[0]).toBeGreaterThan(240);
  });
});

describe('smudge', () => {
  it('drags colour along the stroke', () => {
    const p = pic(60, 20, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const s = new RetouchStroke(p, { tool: 'smudge', size: 12, hardness: 0.6, strength: 0.8 });
    s.begin({ x: 12, y: 10 });
    for (let x = 12; x <= 40; x += 2) s.move({ x, y: 10 });
    expect(px(p, 26, 10)[0]).toBeGreaterThan(60); // red pushed into the blue area
    expect(px(p, 26, 10)[2]).toBeLessThan(255);
    expect(px(p, 55, 0)).toEqual([0, 0, 255, 255]); // far away is untouched
  });
});

describe('clone and heal', () => {
  it('clone copies the source pixels at the offset', () => {
    const p = pic(60, 20, (x) => [x * 4, 10, 10, 255]);
    const src = copy(p);
    dabClone(p, src, 10, 10, { radius: 4, hardness: 1, offsetX: 30, offsetY: 0 });
    expect(px(p, 10, 10)).toEqual(px(src, 40, 10));
    expect(px(p, 9, 10)).toEqual(px(src, 39, 10));
  });
  it('heal keeps the destination mean colour but takes the source texture', () => {
    const dst = pic(60, 30, () => [100, 150, 200, 255]);
    const src = pic(60, 30, (x, y) => { const v = (x + y) % 2 ? 230 : 190; return [v, v, v, 255]; }); // bright checker
    const before = meanColor(dst, 5, 5, 15, 15);
    dabHeal(dst, src, 10, 10, { radius: 6, hardness: 1, offsetX: 30, offsetY: 5, blur: 3 });
    const after = meanColor(dst, 5, 5, 15, 15);
    [0, 1, 2].forEach((c) => expect(Math.abs(after[c] - before[c])).toBeLessThan(6));
    // texture arrived: neighbouring centre pixels differ
    expect(Math.abs(px(dst, 10, 10)[0] - px(dst, 11, 10)[0])).toBeGreaterThan(10);
    // a plain clone would have copied the bright colour instead
    const clone = pic(60, 30, () => [100, 150, 200, 255]);
    dabClone(clone, src, 10, 10, { radius: 6, hardness: 1, offsetX: 30, offsetY: 5 });
    expect(meanColor(clone, 8, 8, 12, 12)[0]).toBeGreaterThan(170);
  });
  it('spot heal removes a blemish using the surrounding ring', () => {
    const p = pic(40, 40, () => [200, 160, 140, 255]);
    for (let y = 18; y < 23; y += 1) for (let x = 18; x < 23; x += 1) p.data.set([60, 20, 20, 255], (y * 40 + x) * 4);
    spotHeal(p, 20.5, 20.5, { radius: 5, hardness: 0.9 });
    const c = px(p, 20, 20);
    expect(Math.abs(c[0] - 200)).toBeLessThan(8); expect(Math.abs(c[1] - 160)).toBeLessThan(8);
  });
});

describe('colour replacement and eraser', () => {
  it('changes matching pixels to the new hue and keeps non-matching ones', () => {
    const p = pic(30, 10, (x) => (x < 15 ? [200, 40, 40, 255] : [40, 40, 200, 255]));
    dabColorReplace(p, 15, 5, { radius: 14, hardness: 1, color: [0, 255, 0], sample: [200, 40, 40], tolerance: 30 });
    const a = px(p, 10, 5);
    expect(a[1]).toBeGreaterThan(a[0]); // red turned green
    expect(px(p, 20, 5)).toEqual([40, 40, 200, 255]); // blue untouched
  });
  it('soft eraser reduces alpha, more at the centre than at the edge', () => {
    const p = pic(20, 20);
    dabErase(p, 10, 10, { radius: 8, hardness: 0.2, opacity: 1 });
    expect(px(p, 10, 10)[3]).toBeLessThan(5);
    expect(px(p, 16, 10)[3]).toBeGreaterThan(px(p, 10, 10)[3]);
    expect(px(p, 0, 0)[3]).toBe(255);
  });
  it('blur smooths a hard edge and sharpen increases it', () => {
    const edge = pic(30, 12, (x) => (x < 15 ? [60, 60, 60, 255] : [200, 200, 200, 255]));
    const bl = copy(edge); dabBlur(bl, 15, 6, { radius: 8, strength: 1, hardness: 1, detail: 3 });
    expect(px(bl, 14, 6)[0]).toBeGreaterThan(60); expect(px(bl, 15, 6)[0]).toBeLessThan(200);
    const sh = copy(bl); dabSharpen(sh, 15, 6, { radius: 8, strength: 1, hardness: 1, detail: 3 });
    const row = (q) => Array.from({ length: 30 }, (_, x) => px(q, x, 6)[0]);
    expect(Math.min(...row(sh))).toBeLessThan(Math.min(...row(bl))); // undershoot = more edge contrast
    expect(Math.max(...row(sh))).toBeGreaterThan(Math.max(...row(bl)) - 1);
  });
});

describe('RetouchStroke', () => {
  it('stamps along a path and reports the dirty rectangle', () => {
    const p = pic(60, 20, () => [128, 128, 128, 255]);
    const s = new RetouchStroke(p, { tool: 'dodge', size: 8, hardness: 0.5, strength: 1, range: 'midtones' });
    s.begin({ x: 10, y: 10 }); s.move({ x: 40, y: 10 });
    const d = s.takeDirty();
    expect(d.x0).toBeLessThanOrEqual(6); expect(d.x1).toBeGreaterThanOrEqual(44);
    expect(s.takeDirty()).toBeNull();
    expect(px(p, 25, 10)[0]).toBeGreaterThan(128);
  });
});
