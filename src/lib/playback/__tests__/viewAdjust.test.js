import { describe, test, expect } from 'vitest';
import {
  PICTURE_PRESETS, PICTURE_DEFAULTS, buildFilter, normalizePicture, isPictureDefault, activePictureCount, matchingPreset,
  buildTransform, clampPan, rotationFit, normalizeView, nextZoomStep, actualSizeZoom, pinchZoom, isViewDefault,
  loadPicture, savePicture, clearPicture,
} from '../viewAdjust.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), size: () => m.size }; };

describe('Improve Picture', () => {
  test('has all twelve presets and Original is a no-op', () => {
    expect(Object.keys(PICTURE_PRESETS)).toHaveLength(12);
    expect(buildFilter(PICTURE_PRESETS.original.values)).toBe('none');
    expect(isPictureDefault(PICTURE_DEFAULTS)).toBe(true);
  });
  test('every other preset changes the picture and is recognised again', () => {
    Object.entries(PICTURE_PRESETS).filter(([id]) => id !== 'original').forEach(([id, p]) => {
      expect(buildFilter(p.values), id).not.toBe('none');
      expect(matchingPreset(p.values)).toBe(id);
    });
  });
  test('builds plain CSS filters', () => {
    expect(buildFilter({ brightness: 120, contrast: 90, blur: 2 })).toBe('brightness(120%) contrast(90%) blur(2px)');
    expect(buildFilter({ grayscale: 100 })).toBe('grayscale(100%)');
  });
  test('warmth leans orange when warm and blue when cool', () => {
    expect(buildFilter({ warmth: 50 })).toMatch(/sepia/);
    expect(buildFilter({ warmth: 50 })).toMatch(/hue-rotate\(-5deg\)/);
    expect(buildFilter({ warmth: -50 })).toMatch(/hue-rotate\(15deg\)/);
  });
  test('values are clamped and junk is ignored', () => {
    expect(normalizePicture({ brightness: 9999, blur: -5, hue: 'x', evil: 'url(javascript:1)' })).toEqual({ ...PICTURE_DEFAULTS, brightness: 150 });
    expect(buildFilter({ brightness: NaN })).toBe('none');
    expect(activePictureCount({ brightness: 120, blur: 1 })).toBe(2);
  });
  test('saved picture settings are per user, sanitised, clearable', () => {
    const s = mem();
    savePicture('a', { brightness: 120, src: 'https://private/x' }, s);
    expect(loadPicture('a', s).brightness).toBe(120);
    expect(loadPicture('b', s)).toBeNull();
    expect(JSON.stringify(loadPicture('a', s))).not.toContain('private');
    clearPicture('a', s);
    expect(loadPicture('a', s)).toBeNull();
  });
});

describe('Zoom & View', () => {
  const box = { width: 800, height: 450 };
  test('default view is no transform', () => {
    expect(buildTransform({}, box)).toBe('none');
    expect(isViewDefault({ zoom: 1.5 })).toBe(false);
  });
  test('composes pan, zoom, rotate and flips', () => {
    expect(buildTransform({ zoom: 2, panX: 100, panY: 0, flipH: true }, box)).toBe('translate(100px, 0px) scale(2) rotate(0deg) scaleX(-1)');
  });
  test('pan is limited to the zoomed picture and impossible at 1x', () => {
    expect(clampPan(999, -999, 2, box)).toEqual({ panX: 400, panY: -225 });
    expect(clampPan(50, 50, 1, box)).toEqual({ panX: 0, panY: 0 });
  });
  test('quarter turns shrink to fit; half turns do not', () => {
    expect(rotationFit(90, box)).toBeCloseTo(450 / 800);
    expect(rotationFit(180, box)).toBe(1);
    expect(normalizeView({ rotate: -90 }).rotate).toBe(270);
    expect(normalizeView({ rotate: 450 }).rotate).toBe(90);
  });
  test('zoom steps walk 100/125/150/200/300 and stay in range', () => {
    expect(nextZoomStep(1, 1)).toBe(1.25);
    expect(nextZoomStep(3, 1)).toBe(4);
    expect(nextZoomStep(4, 1)).toBe(4);
    expect(nextZoomStep(1.25, -1)).toBe(1);
    expect(nextZoomStep(1, -1)).toBe(1);
    expect(normalizeView({ zoom: 99 }).zoom).toBe(4);
    expect(normalizeView({ zoom: 0.2 }).zoom).toBe(1);
  });
  test('actual size is one video pixel per screen pixel', () => {
    expect(actualSizeZoom(1600, 900, box)).toBe(2);
    expect(actualSizeZoom(400, 225, box)).toBe(1); // already smaller than the frame
    expect(actualSizeZoom(0, 0, box)).toBeNull();
  });
  test('pinch scales zoom proportionally and clamps', () => {
    expect(pinchZoom(1, 100, 200)).toBe(2);
    expect(pinchZoom(2, 100, 1000)).toBe(4);
    expect(pinchZoom(2, 0, 50)).toBe(2);
  });
});
