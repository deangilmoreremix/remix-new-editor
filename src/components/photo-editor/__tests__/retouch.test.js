import { describe, it, expect } from 'vitest';
import * as M from '../model.js';
import { rasterToLayerMask, alphaPlane, boxToSourceFraction, hasGeometryEffects } from '../retouch.js';
import { QUICK_CHIPS, chipById } from '../chips.js';
import { EFFECT_TOOLS, getEffectTool } from '../effectsRunner.js';

describe('object-removal mask', () => {
  it('maps a painted raster to a layer-pixel Uint8Array (1 = remove)', () => {
    const rgba = new Uint8ClampedArray(4 * 4 * 4); // 4x4 raster, paint the top-left 2x2
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([x, y]) => { rgba[(y * 4 + x) * 4 + 3] = 255; });
    const m = rasterToLayerMask(alphaPlane(rgba), 4, 4, 8, 8);
    expect(m).toBeInstanceOf(Uint8Array);
    expect(m.length).toBe(64);
    expect(m[0]).toBe(1); expect(m[3 * 8 + 3]).toBe(1); expect(m[4 * 8 + 4]).toBe(0); expect(m[7]).toBe(0);
    expect(m.reduce((a, b) => a + b, 0)).toBe(16);
  });
  it('ignores faint strokes and handles non-square sizes', () => {
    const a = new Uint8Array(2 * 1); a[0] = 20; a[1] = 200;
    const m = rasterToLayerMask(a, 2, 1, 6, 3);
    expect(Array.from(m.slice(0, 6))).toEqual([0, 0, 0, 1, 1, 1]);
  });
  it('maps box positions through a crop', () => {
    expect(boxToSourceFraction(0.5, 0.5, null)).toEqual({ x: 0.5, y: 0.5 });
    expect(boxToSourceFraction(0, 1, { x: 0.25, y: 0, w: 0.5, h: 1 })).toEqual({ x: 0.25, y: 1 });
    expect(hasGeometryEffects({ effects: [{ slug: 'crop-rotate' }] })).toBe(true);
    expect(hasGeometryEffects({ effects: [{ slug: 'crop-rotate', enabled: false }, { slug: 'blur-sharpen' }] })).toBe(false);
  });
});

describe('pixel replacement keeps the on-canvas size', () => {
  const layer = M.createImageLayer({ id: 'a', assetId: 'old', nat: { w: 1000, h: 500 }, w: 400, h: 200, x: 300, y: 300 });
  it('2x upscale doubles nat but not the displayed size', () => {
    const p = M.replacePixelsPatch(layer, { w: 1000, h: 500 }, { w: 2000, h: 1000 }, 'new');
    expect(p.assetId).toBe('new'); expect(p.nat).toEqual({ w: 2000, h: 1000 });
    expect(p.w).toBeUndefined(); expect(p.x).toBeUndefined();
  });
  it('applies as one reducer step and old asset id is the undo target', () => {
    const s = M.addLayer(M.createState(), layer);
    const n = M.updateLayer(s, 'a', M.replacePixelsPatch(layer, { w: 1000, h: 500 }, { w: 4000, h: 2000 }, 'new4'));
    expect(n.layers[0].w).toBe(400); expect(n.layers[0].nat.w).toBe(4000);
    expect(s.layers[0].assetId).toBe('old');
  });
  it('a same-size result (object removal) leaves nat unchanged', () => {
    expect(M.replacePixelsPatch(layer, { w: 1000, h: 500 }, { w: 1000, h: 500 }, 'r').nat).toEqual({ w: 1000, h: 500 });
  });
});

describe('quick chips -> stack entries', () => {
  it('has the five chips with registry slugs and valid control keys', () => {
    expect(QUICK_CHIPS.map((c) => c.label)).toEqual(['Remove background', 'Enhance', 'Denoise', 'Sharpen', 'Colour correct']);
    QUICK_CHIPS.forEach((c) => {
      const t = getEffectTool(c.slug);
      expect(t).toBeTruthy(); expect(EFFECT_TOOLS).toContain(t);
      const keys = (t.controls || []).map((x) => x.key);
      Object.keys(c.values).forEach((k) => expect(keys).toContain(k));
    });
  });
  it('adds the right entries to a layer', () => {
    let s = M.addLayer(M.createState(), M.createImageLayer({ id: 'a', assetId: 'x' }));
    QUICK_CHIPS.forEach((c) => { s = M.addEffect(s, 'a', c.slug, c.values); });
    expect(s.layers[0].effects.map((e) => e.slug)).toEqual(['remove-background', 'restore-enhance', 'restore-enhance', 'blur-sharpen', 'restore-enhance']);
    expect(s.layers[0].effects[2].values).toEqual({ auto: false, denoise: 60, sharpen: 0, saturation: 0 });
    expect(s.layers[0].effects[3].values).toEqual({ type: 'Sharpen', amount: 40 });
    expect(chipById('colour').values.auto).toBe(true);
  });
});
