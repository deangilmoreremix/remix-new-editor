// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderControls } from '../controls.js';
import { EFFECT_TOOLS, getEffectTool, effectDefaults, effectsKey, scaleForProxy } from '../effectsRunner.js';
import { shadowExtent } from '../geometry.js';
import { makeRasterMapper } from '../rasterMap.js';
import { dataHasAlpha } from '../assets.js';
import { stillAdjacent } from '../model.js';
import { retouchBlockedReason } from '../retouch.js';
import { TOOLS } from '../toolbar.js';
import { IMAGE_ACCEPT } from '../actions.js';

describe('Photo Editor extras', () => {
  it('registers the on-device AI tools as layer effects', () => {
    ['remove-background', 'portrait-retouch', 'background-studio', 'select-object', 'restore-old-photo', 'apply-lut'].forEach((s) => expect(getEffectTool(s), s).toBeTruthy());
    expect(new Set(EFFECT_TOOLS.map((t) => t.slug)).size).toBe(EFFECT_TOOLS.length);
  });

  it('background studio drops "Your image" (an effect cannot carry a second picture)', () => {
    const mode = getEffectTool('background-studio').controls.find((c) => c.key === 'mode');
    expect(mode.options).not.toContain('Your image');
    expect(mode.options.length).toBeGreaterThan(2);
    expect(getEffectTool('background-studio').secondary).toBeUndefined();
  });

  it('cut-out effect keeps the photo size (no cropped output) and has click coordinates', () => {
    const t = getEffectTool('select-object');
    expect(t.controls.find((c) => c.key === 'output').options.some((o) => /cropped/i.test(o))).toBe(false);
    expect(effectDefaults('select-object')).toMatchObject({ x: 50, y: 50 });
  });

  it('AI effects get default values and a stable cache key per value', () => {
    expect(effectDefaults('portrait-retouch').smoothing).toBeGreaterThan(0);
    const a = { assetId: 'a1', effects: [{ id: 'e', slug: 'select-object', values: { x: 10, y: 20 } }] };
    const b = { assetId: 'a1', effects: [{ id: 'e', slug: 'select-object', values: { x: 11, y: 20 } }] };
    expect(effectsKey(a)).not.toBe(effectsKey(b));
  });

  it('file control reads the chosen file text into the value (custom .cube LUT)', async () => {
    const lut = getEffectTool('apply-lut');
    const onChange = vi.fn();
    const root = renderControls(lut.controls, { look: 'Custom .cube file…' }, onChange);
    const input = root.querySelector('input[type=file]');
    expect(input).toBeTruthy();
    expect(input.accept).toContain('.cube');
    const file = new File(['LUT_3D_SIZE 2\n'], 'x.cube', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 10));
    expect(onChange).toHaveBeenCalledWith('lutText', 'LUT_3D_SIZE 2\n', true);
  });

  it('file control is only visible for the custom option', () => {
    const lut = getEffectTool('apply-lut');
    const root = renderControls(lut.controls, {}, () => {});
    expect(root.querySelector('[data-key=lutText]').hidden).toBe(true);
    root.update({ look: lut.controls[0].options.at(-1) });
    expect(root.querySelector('[data-key=lutText]').hidden).toBe(false);
  });

  it('has a click-to-cut-out tool and accepts PSD/TIFF files', () => {
    expect(TOOLS.some((t) => t.id === 'pickobject')).toBe(true);
    expect(IMAGE_ACCEPT).toMatch(/\.psd/);
    expect(IMAGE_ACCEPT).toMatch(/\.tiff?/);
  });

  it('scales only pixel-valued settings for the preview proxy', () => {
    const v = { mode: 'x', edge: 1080, width: 800, height: 0, percent: 50 };
    expect(scaleForProxy('resize', v, 0.5)).toEqual({ mode: 'x', edge: 540, width: 400, height: 0, percent: 50 });
    expect(scaleForProxy('resize', v, 1)).toBe(v);
    expect(scaleForProxy('nope', v, 0.5)).toBe(v);
    const f = scaleForProxy('frames-corners', { borderWidth: 24, shadowBlur: 20, radius: 10 }, 0.5);
    expect(f).toMatchObject({ borderWidth: 12, shadowBlur: 10, radius: 10 });
  });

  it('measures how far a drop shadow reaches past the layer', () => {
    expect(shadowExtent({ shadow: { enabled: false, blur: 30, offsetX: 5, offsetY: 5 } })).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(shadowExtent({ shadow: { enabled: true, blur: 10, offsetX: 40, offsetY: 0 } })).toEqual({ left: 0, right: 50, top: 10, bottom: 10 });
    expect(shadowExtent({})).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
  });

  it('maps a click through the layer crop (collage cells show part of the photo)', () => {
    const layer = { x: 200, y: 100, w: 200, h: 100, rotation: 0, flipX: false, flipY: false, crop: { x: 0.25, y: 0, w: 0.5, h: 1 } };
    // a quarter of the way across the visible box (x = 150..250 is the left quarter of 100..300... box spans 100..300)
    const left = layer.x - layer.w / 2;
    const pt = makeRasterMapper(layer, 400, 200).toRaster(left + layer.w * 0.25, layer.y);
    expect(Math.round(pt.x)).toBe(150); // 0.25 + 0.25 * 0.5 = 0.375 of 400
    expect(Math.round(pt.y)).toBe(100);
  });

  it('finds a single see-through pixel when deciding whether an opened photo is transparent', () => {
    const d = new Uint8ClampedArray(200 * 200 * 4).fill(255);
    expect(dataHasAlpha(d)).toBe(false);
    d[(133 * 200 + 77) * 4 + 3] = 0;
    expect(dataHasAlpha(d)).toBe(true);
  });

  it('refuses to retouch a photo whose effects move pixels around, but not other effects', () => {
    expect(retouchBlockedReason({ effects: [{ slug: 'crop-rotate', enabled: true }] })).toMatch(/change its shape/);
    expect(retouchBlockedReason({ effects: [{ slug: 'resize' }] })).toBeTruthy();
    expect(retouchBlockedReason({ effects: [{ slug: 'crop-rotate', enabled: false }] })).toBeNull();
    expect(retouchBlockedReason({ effects: [{ slug: 'blur-sharpen' }] })).toBeNull();
    expect(retouchBlockedReason({})).toBeNull();
  });

  it('knows whether two layers are still neighbours before a merge is committed', () => {
    const L = (id, parentId = null) => ({ id, parentId });
    const state = (layers) => ({ layers });
    expect(stillAdjacent(state([L('lower'), L('upper')]), 'upper', 'lower')).toBe(true);
    expect(stillAdjacent(state([L('lower'), L('extra'), L('upper')]), 'upper', 'lower')).toBe(false); // a layer slipped in between
    expect(stillAdjacent(state([L('upper'), L('lower')]), 'upper', 'lower')).toBe(false); // order swapped
    expect(stillAdjacent(state([L('lower')]), 'upper', 'lower')).toBe(false); // top removed
    expect(stillAdjacent(state([L('g'), L('lower', 'g'), L('upper', 'g')]), 'upper', 'lower')).toBe(true); // same group
  });
});
