// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { effectsSettings, effectsActive, needsSegmentation, backgroundSrc, compositeFrame, maskToImageData, loadEffects, saveEffects, applyCameraEffects, BUILTIN_BACKGROUNDS } from '../effects.js';
import { FakeStream, FakeTrack } from './fakes.js';

const fakeCtx = () => {
  const calls = [];
  const ctx = new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])),
    set: (t, k, v) => { calls.push([`set:${String(k)}`, v]); t[k] = v; return true; },
  });
  return { ctx, calls };
};
const frame = { videoWidth: 640, videoHeight: 360 };
const person = { width: 640, height: 360, id: 'person' };

describe('camera effects', () => {
  it('settings default to off and clamp values', () => {
    expect(effectsSettings()).toMatchObject({ mode: 'none', background: 'office', blur: 0.6, touchUp: 0, mirror: false });
    expect(effectsSettings({ mode: 'laser', touchUp: 9, blur: -1 })).toMatchObject({ mode: 'none', touchUp: 1, blur: 0 });
    expect(effectsActive(effectsSettings())).toBe(false);
    expect(effectsActive(effectsSettings({ mirror: true }))).toBe(true);
    expect(needsSegmentation(effectsSettings({ touchUp: 0.5 }))).toBe(false);
    expect(needsSegmentation(effectsSettings({ mode: 'blur' }))).toBe(true);
  });

  it('backgrounds: built-ins by id, uploaded images by data URL, anything else falls back', () => {
    expect(backgroundSrc('studio')).toBe('/recorder/backgrounds/studio.jpg');
    expect(backgroundSrc('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');
    expect(backgroundSrc('javascript:alert(1)')).toBe(BUILTIN_BACKGROUNDS[0].src);
  });

  it('blur draws a blurred frame under the person', () => {
    const { ctx, calls } = fakeCtx();
    compositeFrame(ctx, { frame, person, settings: effectsSettings({ mode: 'blur', blur: 1 }), width: 640, height: 360 });
    const filterAt = calls.findIndex(([k, v]) => k === 'set:filter' && /blur\(24px\)/.test(v));
    const frameAt = calls.findIndex(([k, img]) => k === 'drawImage' && img === frame);
    const personAt = calls.findIndex(([k, img]) => k === 'drawImage' && img === person);
    expect(filterAt).toBeGreaterThan(-1);
    expect(frameAt).toBeGreaterThan(filterAt);
    expect(personAt).toBeGreaterThan(frameAt);
  });

  it('a virtual background goes under the person; touch-up blends a softened copy; mirror flips', () => {
    const { ctx, calls } = fakeCtx();
    const bg = { naturalWidth: 1920, naturalHeight: 1080, id: 'bg' };
    compositeFrame(ctx, { frame, person, settings: effectsSettings({ mode: 'background', touchUp: 0.5, mirror: true }), backgroundImage: bg, width: 640, height: 360 });
    const draws = calls.filter(([k]) => k === 'drawImage').map(([, img]) => img.id || 'frame');
    expect(draws).toEqual(['bg', 'person', 'person']);
    expect(calls.some(([k, v]) => k === 'set:globalAlpha' && v > 0.25)).toBe(true);
    expect(calls.some(([k, a, b, c, d, e]) => k === 'setTransform' && a === -1 && e === 640)).toBe(true);
  });

  it('turns person confidence into a soft alpha mask', () => {
    class ID { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } }
    const m = maskToImageData(new Float32Array([0, 0.25, 0.5, 0.75, 1, 0.9]), 3, 2, ID);
    expect(Array.from({ length: 6 }, (_, i) => m.data[i * 4 + 3])).toEqual([0, 0, 128, 255, 255, 255]);
  });

  it('remembers settings, but not a huge uploaded image', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveEffects(effectsSettings({ mode: 'blur', touchUp: 0.3 }), storage);
    expect(loadEffects(storage)).toMatchObject({ mode: 'blur', touchUp: 0.3 });
    saveEffects(effectsSettings({ mode: 'background', background: `data:image/png;base64,${'A'.repeat(2_000_000)}` }), storage);
    expect(loadEffects(storage).background).toBe('office');
  });

  it('with no effect on, the camera stream passes through untouched', async () => {
    const cam = new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);
    const fx = await applyCameraEffects(cam, effectsSettings());
    expect(fx.stream).toBe(cam);
    expect(fx.passthrough).toBe(true);
    fx.stop();
    expect(cam.getTracks().every((t) => t.stopped)).toBe(true);
    const kept = new FakeStream([new FakeTrack('video')]);
    (await applyCameraEffects(kept, effectsSettings(), { keepSource: true })).stop();
    expect(kept.getTracks()[0].stopped).toBe(false);
  });
});

describe('background controls, edge smoothing and flicker reduction', () => {
  it('new settings default to "no change" and clamp', async () => {
    const s = effectsSettings();
    expect(s).toMatchObject({ bgKind: 'image', bgScale: 1, bgX: 0, bgY: 0, bgBrightness: 1, shadow: 0, edge: 0.5, compare: false });
    expect(effectsSettings({ bgScale: 99, bgX: -9, bgBrightness: 0, shadow: 5, edge: -1, smooth: 5 })).toMatchObject({ bgScale: 3, bgX: -1, bgBrightness: 0.2, shadow: 1, edge: 0, smooth: 0.9 });
    expect(effectsSettings({ bgKind: 'video' }).bgKind).toBe('video');
  });

  it('a video background and compare are not remembered between sessions', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveEffects(effectsSettings({ mode: 'background', bgKind: 'video', background: 'blob:http://x/1', compare: true, shadow: 0.4 }), storage);
    const back = loadEffects(storage);
    expect(back).toMatchObject({ bgKind: 'image', background: 'office', compare: false, shadow: 0.4 });
  });

  it('background placement: fills the frame, zooms, slides but never shows an edge', async () => {
    const { backgroundRect } = await import('../effects.js');
    const fit = backgroundRect(1920, 1080, 640, 360);
    expect(fit).toMatchObject({ dx: 0, dy: 0, dw: 640, dh: 360 });
    const zoom = backgroundRect(1920, 1080, 640, 360, { scale: 2 });
    expect(zoom.dw).toBe(1280);
    expect(zoom.dx).toBe(-320);
    const left = backgroundRect(1920, 1080, 640, 360, { scale: 2, x: -1 });
    const right = backgroundRect(1920, 1080, 640, 360, { scale: 2, x: 1 });
    expect(left.dx + left.dw).toBe(640); // slid left: right edge flush with the frame
    expect(right.dx).toBe(0); // slid right: left edge flush
    expect(backgroundRect(1920, 1080, 640, 360, { scale: 1, x: 1 }).dx).toBe(0); // nothing to slide at 1x
  });

  it('brightness and shadow are applied around the background and the person; compare draws the original on the left', () => {
    const { ctx, calls } = fakeCtx();
    const bg = { naturalWidth: 1920, naturalHeight: 1080, id: 'bg' };
    compositeFrame(ctx, { frame, person, settings: effectsSettings({ mode: 'background', bgBrightness: 0.5, shadow: 1, bgScale: 2, compare: true }), backgroundImage: bg, width: 640, height: 360 });
    expect(calls.some(([k, v]) => k === 'set:filter' && v === 'brightness(0.5)')).toBe(true);
    const shadowAt = calls.findIndex(([k, v]) => k === 'set:shadowBlur' && v > 0);
    const personAt = calls.findIndex(([k, img]) => k === 'drawImage' && img === person);
    expect(shadowAt).toBeGreaterThan(-1);
    expect(personAt).toBeGreaterThan(shadowAt);
    expect(calls.findLast(([k]) => k === 'set:shadowBlur')[1]).toBe(0); // reset afterwards
    const bgDraw = calls.find(([k, img]) => k === 'drawImage' && img === bg);
    expect(bgDraw[4]).toBe(1280); // zoomed 2x
    const clipAt = calls.findIndex(([k]) => k === 'clip');
    expect(clipAt).toBeGreaterThan(-1);
    expect(calls.slice(clipAt).some(([k, img]) => k === 'drawImage' && img === frame)).toBe(true);
    expect(calls.some(([k, x, y, w]) => k === 'fillRect' && x === 319 && w === 2)).toBe(true);
  });

  it('edge softness widens or sharpens the cut-out ramp (the default is unchanged)', () => {
    class ID { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } }
    const conf = new Float32Array([0.3, 0.4, 0.5, 0.6, 0.7]);
    const alpha = (edge) => Array.from(maskToImageData(conf, 5, 1, ID, edge).data).filter((_, i) => i % 4 === 3);
    const sharp = alpha(0); const soft = alpha(1); const def = alpha(0.5);
    expect(def).toEqual(Array.from(maskToImageData(conf, 5, 1, ID).data).filter((_, i) => i % 4 === 3));
    expect(sharp[0]).toBe(0); expect(sharp[4]).toBe(255);
    expect(soft[0]).toBeGreaterThan(0); expect(soft[4]).toBeLessThan(255);
  });

  it('flicker reduction: a pixel that flips for one frame barely moves; with it off it follows exactly', async () => {
    const { createMaskSmoother } = await import('../effects.js');
    const on = createMaskSmoother();
    on(new Float32Array([1, 0]), 0.6);
    const flicker = on(new Float32Array([0, 0]), 0.6);
    expect(flicker[0]).toBeCloseTo(0.6);
    const settled = on(new Float32Array([0, 0]), 0.6);
    expect(settled[0]).toBeCloseTo(0.36);
    const off = createMaskSmoother();
    off(new Float32Array([1, 0]), 0);
    expect(off(new Float32Array([0, 0]), 0)[0]).toBe(0);
    // a different size starts fresh instead of mixing
    expect(on(new Float32Array([1, 1, 1]), 0.6)).toHaveLength(3);
  });
});
