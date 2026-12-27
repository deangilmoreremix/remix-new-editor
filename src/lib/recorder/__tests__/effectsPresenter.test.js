// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../apps/video-outreach/src/lib/recorder/mediapipeAssets.js', () => ({ wasmLoaderPath: '/loader.js', wasmBinaryPath: '/engine.wasm' }));
import { effectsSettings, effectsActive, needsSegmentation, zoomRect, compositeFrame } from '../effects.js';

const fakeCtx = () => {
  const calls = [];
  const ctx = new Proxy({ calls }, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])), set: (t, k, v) => { calls.push([`set:${String(k)}`, v]); t[k] = v; return true; } });
  return { ctx, calls };
};
const frame = { id: 'frame' };
const person = { id: 'person' };

describe('presenter zoom and brightness', () => {
  it('default to off and clamp; either one turns processing on without needing the person model', () => {
    expect(effectsSettings()).toMatchObject({ zoom: 1, brightness: 1 });
    expect(effectsSettings({ zoom: 9, brightness: 0 })).toMatchObject({ zoom: 2.5, brightness: 0.5 });
    expect(effectsActive(effectsSettings())).toBe(false);
    expect(effectsActive(effectsSettings({ zoom: 1.5 }))).toBe(true);
    expect(effectsActive(effectsSettings({ brightness: 1.2 }))).toBe(true);
    expect(needsSegmentation(effectsSettings({ zoom: 2, brightness: 1.2 }))).toBe(false);
  });

  it('zoomRect shrinks the view about its centre, also inside a face-framing crop', () => {
    expect(zoomRect({ x: 0, y: 0, w: 640, h: 360 }, 2)).toEqual({ x: 160, y: 90, w: 320, h: 180 });
    expect(zoomRect({ x: 100, y: 50, w: 200, h: 100 }, 2)).toEqual({ x: 150, y: 75, w: 100, h: 50 });
    const base = { x: 0, y: 0, w: 10, h: 10 };
    expect(zoomRect(base, 1)).toBe(base);
  });

  it('zoom draws the middle of the camera picture over the whole frame', () => {
    const { ctx, calls } = fakeCtx();
    compositeFrame(ctx, { frame, person: null, settings: effectsSettings({ zoom: 2 }), width: 640, height: 360 });
    expect(calls.find(([k]) => k === 'drawImage')).toEqual(['drawImage', frame, 160, 90, 320, 180, 0, 0, 640, 360]);
  });

  it('brightness applies to the presenter and is switched off again afterwards', () => {
    const { ctx, calls } = fakeCtx();
    compositeFrame(ctx, { frame, person, settings: effectsSettings({ mode: 'blur', brightness: 1.3 }), width: 640, height: 360 });
    const filters = calls.filter(([k]) => k === 'set:filter').map(([, v]) => v);
    expect(filters).toContain('brightness(1.3)');
    const at = calls.findIndex(([k, v]) => k === 'set:filter' && v === 'brightness(1.3)');
    const drawAfter = calls.slice(at).find(([k]) => k === 'drawImage');
    expect(drawAfter[1]).toBe(person);
    expect(filters[filters.length - 1]).toBe('none');
    const plain = fakeCtx();
    compositeFrame(plain.ctx, { frame, person: null, settings: effectsSettings({ brightness: 0.7 }), width: 640, height: 360 });
    expect(plain.calls.some(([k, v]) => k === 'set:filter' && v === 'brightness(0.7)')).toBe(true);
  });

  it('with nothing set the frame is drawn exactly as before', () => {
    const { ctx, calls } = fakeCtx();
    compositeFrame(ctx, { frame, person: null, settings: effectsSettings({ mirror: true }), width: 640, height: 360 });
    expect(calls.find(([k]) => k === 'drawImage')).toEqual(['drawImage', frame, 0, 0, 640, 360]);
    expect(calls.some(([k, v]) => k === 'set:filter' && /brightness/.test(v))).toBe(false);
  });
});
