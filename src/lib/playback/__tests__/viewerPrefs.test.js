import { describe, expect, it } from 'vitest';
import { sanitizePrefs, savePrefs, loadPrefs } from '../playbackCore.js';

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: (k) => { delete m[k]; } }; };

describe('remembered viewing choices', () => {
  it('keeps only known, clamped values', () => {
    const out = sanitizePrefs({ viewer: { remember: true, picture: { brightness: 999, contrast: 90, bogus: 5 }, captions: { sizeScale: 9, color: '#ABCDEF', boxColor: 'red', position: 'top', evil: 1 }, cover: { on: true, mode: 'blur', top: -4, height: 7 } } }).viewer;
    expect(out).toEqual({ remember: true, picture: { brightness: 150, contrast: 90 }, captions: { sizeScale: 3, color: '#ABCDEF', position: 'top' }, cover: { on: true, mode: 'blur', top: 0, height: 0.6 } });
  });
  it('ignores junk and never stores free text', () => {
    expect(sanitizePrefs({ viewer: 'x' }).viewer).toBeUndefined();
    expect(sanitizePrefs({ viewer: { captions: { color: '<script>' } } }).viewer).toEqual({});
  });
  it('round-trips, and saving an empty choice forgets them', () => {
    const s = mem();
    savePrefs(null, { viewer: { remember: true, picture: { sepia: 40 } } }, s);
    expect(loadPrefs(null, s).viewer).toEqual({ remember: true, picture: { sepia: 40 } });
    savePrefs(null, { viewer: {} }, s);
    expect(loadPrefs(null, s).viewer).toEqual({});
  });
  it('leaves the existing preferences untouched', () => {
    expect(sanitizePrefs({ volume: 40, muted: true, speed: 1.5, view: 'advanced', miniCorner: 'tl', miniWidth: 300 })).toEqual({ volume: 40, muted: true, speed: 1.5, view: 'advanced', miniCorner: 'tl', miniWidth: 300 });
  });
});
