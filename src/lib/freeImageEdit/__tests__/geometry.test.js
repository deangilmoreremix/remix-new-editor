import { describe, it, expect } from 'vitest';
import { parseRatio, planReframe, planWatermark, planTiles, checkUpscaleSize, parseFactor, parseMethod, UPSCALE_METHODS, MAX_EDGE } from '../geometry.js';
import { isFreeEditTool, FREE_EDIT_TOOLS } from '../index.js';

describe('parseRatio', () => {
  it('reads w:h', () => expect(parseRatio('16:9')).toEqual({ w: 16, h: 9 }));
  it('rejects junk', () => {
    expect(() => parseRatio('wide')).toThrow(/aspect ratio/);
    expect(() => parseRatio('0:5')).toThrow();
    expect(() => parseRatio(undefined)).toThrow();
  });
});

describe('planReframe', () => {
  it('blur: wider target adds side space, picture keeps its pixels, blur covers the frame', () => {
    const p = planReframe(1000, 1000, '16:9', 'blur'); // portrait/square → wider
    expect(p.outH).toBe(1000);
    expect(p.outW).toBe(1778);
    expect(p.draw).toMatchObject({ sx: 0, sy: 0, sw: 1000, sh: 1000, dw: 1000, dh: 1000, dy: 0 });
    expect(p.draw.dx).toBeCloseTo(389, 0);
    expect(p.cover.dw).toBeGreaterThanOrEqual(p.outW);
    expect(p.cover.dh).toBeGreaterThanOrEqual(p.outH);
  });

  it('blur: taller target adds space top and bottom', () => {
    const p = planReframe(1600, 900, '9:16', 'blur');
    expect(p.outW).toBe(1600);
    expect(p.outH).toBe(2844);
    expect(p.draw.dx).toBe(0);
    expect(p.draw.dy).toBeCloseTo((2844 - 900) / 2, 0);
  });

  it('color: same frame as blur but no cover', () => {
    const p = planReframe(1000, 1000, '16:9', 'color');
    expect(p.cover).toBeNull();
    expect(p.outW).toBe(1778);
  });

  it('crop: largest window of that ratio, centred, nothing added', () => {
    const p = planReframe(1600, 900, '1:1', 'crop');
    expect([p.outW, p.outH]).toEqual([900, 900]);
    expect(p.draw).toMatchObject({ sx: 350, sy: 0, sw: 900, sh: 900, dx: 0, dy: 0, dw: 900, dh: 900 });
  });

  it('same ratio changes nothing', () => {
    const p = planReframe(1600, 900, '16:9', 'blur');
    expect([p.outW, p.outH]).toEqual([1600, 900]);
    expect(p.draw.dx).toBeCloseTo(0, 0);
  });

  it('never exceeds MAX_EDGE', () => {
    const p = planReframe(8000, 8000, '16:9', 'blur');
    expect(Math.max(p.outW, p.outH)).toBeLessThanOrEqual(MAX_EDGE);
    expect(p.draw.dw).toBeLessThanOrEqual(p.outW);
  });

  it('rejects an empty picture', () => expect(() => planReframe(0, 10, '1:1')).toThrow());
});

describe('planWatermark', () => {
  const base = [1000, 500];
  it('bottom-right inside a margin, keeps the mark shape', () => {
    const p = planWatermark(...base, 200, 100, { position: 'bottom-right', scale: 20, opacity: 70 });
    expect(p.w).toBe(200);
    expect(p.h).toBe(100);
    expect(p.x + p.w).toBeLessThan(1000);
    expect(p.y + p.h).toBeLessThan(500);
    expect(p.alpha).toBeCloseTo(0.7);
  });
  it.each([
    ['top-left', (p) => p.x < 50 && p.y < 50],
    ['top-right', (p) => p.x > 500 && p.y < 50],
    ['bottom-left', (p) => p.x < 50 && p.y > 300],
    ['center', (p) => Math.abs(p.x + p.w / 2 - 500) < 1 && Math.abs(p.y + p.h / 2 - 250) < 1],
  ])('%s', (position, check) => {
    expect(check(planWatermark(...base, 100, 100, { position, scale: 10 }))).toBe(true);
  });
  it('a tall mark is shrunk to fit the picture', () => {
    const p = planWatermark(1000, 100, 100, 1000, { scale: 50 });
    expect(p.h).toBeLessThanOrEqual(100);
    expect(p.w / p.h).toBeCloseTo(0.1);
  });
  it('clamps opacity and size, falls back for unknown positions', () => {
    const p = planWatermark(1000, 500, 100, 100, { position: 'nowhere', scale: 999, opacity: 500 });
    expect(p.alpha).toBe(1);
    expect(p.w).toBeLessThanOrEqual(500);
  });
});

describe('planTiles', () => {
  const area = (cores) => cores.reduce((a, t) => a + t.w * t.h, 0);
  it('cores cover the picture exactly, with no gaps or overlaps', () => {
    for (const [w, h] of [[100, 80], [128, 128], [301, 77], [8, 8], [1000, 33]]) {
      const tiles = planTiles(w, h);
      expect(area(tiles)).toBe(w * h);
      const seen = new Uint8Array(w * h);
      for (const t of tiles) for (let y = t.y; y < t.y + t.h; y += 1) for (let x = t.x; x < t.x + t.w; x += 1) seen[y * w + x] += 1;
      expect(seen.every((v) => v === 1)).toBe(true);
    }
  });
  it('read regions stay inside the picture and contain their core with context', () => {
    for (const t of planTiles(301, 77)) {
      expect(t.px).toBeGreaterThanOrEqual(0);
      expect(t.py).toBeGreaterThanOrEqual(0);
      expect(t.px + t.pw).toBeLessThanOrEqual(301);
      expect(t.py + t.ph).toBeLessThanOrEqual(77);
      expect(t.px).toBeLessThanOrEqual(t.x);
      expect(t.px + t.pw).toBeGreaterThanOrEqual(t.x + t.w);
      expect(t.pw).toBeLessThanOrEqual(128);
    }
  });
  it('a small picture is a single tile', () => expect(planTiles(50, 40)).toHaveLength(1));
  it('rejects nonsense', () => {
    expect(() => planTiles(0, 5)).toThrow();
    expect(() => planTiles(100, 100, { tile: 20, overlap: 16 })).toThrow();
  });
});

describe('upscale limits', () => {
  it('AI: normal small photos at 2x, tiny ones at 4x', () => {
    expect(checkUpscaleSize(700, 700, 2, 'ai')).toBeNull();
    expect(checkUpscaleSize(300, 300, 4, 'ai')).toBeNull();
  });
  it('AI: explains when a picture is too big and points at the alternatives', () => {
    expect(checkUpscaleSize(1200, 1000, 2, 'ai')).toMatch(/Fast method/);
    expect(checkUpscaleSize(600, 600, 4, 'ai')).toMatch(/Try 2x/);
  });
  it('Fast: any normal photo, but not a result over 64 megapixels', () => {
    expect(checkUpscaleSize(4000, 3000, 2, 'quick')).toBeNull(); // 48 MP out
    expect(checkUpscaleSize(4000, 3000, 4, 'quick')).toMatch(/larger than 64/);
    expect(checkUpscaleSize(1920, 1080, 4, 'quick')).toBeNull();
  });
  it('defaults to the fast method', () => expect(checkUpscaleSize(100, 100, 2)).toBeNull());
  it('rejects an unknown factor', () => expect(checkUpscaleSize(10, 10, 3)).toMatch(/2x or 4x/));
  it('parseFactor reads the control values', () => {
    expect(parseFactor('4x')).toBe(4);
    expect(parseFactor('2x')).toBe(2);
    expect(parseFactor(4)).toBe(4);
    expect(parseFactor(undefined)).toBe(2);
    expect(parseFactor('garbage')).toBe(2);
  });
  it('parseMethod reads the control labels, defaulting to fast', () => {
    expect(parseMethod(UPSCALE_METHODS[0].label)).toBe('quick');
    expect(parseMethod(UPSCALE_METHODS[1].label)).toBe('ai');
    expect(parseMethod(undefined)).toBe('quick');
    expect(parseMethod('ai')).toBe('ai');
  });
});

describe('free tool registry', () => {
  it('still includes the original four, plus the engine tools', () => {
    expect(FREE_EDIT_TOOLS).toEqual(expect.arrayContaining(['add-watermark', 'reframe', 'remove-background', 'remove-object', 'blur-background', 'upscale']));
    expect(isFreeEditTool('upscale')).toBe(true);
    expect(isFreeEditTool('crop-rotate')).toBe(true);
    expect(isFreeEditTool('face-swap')).toBe(false);
  });
});
