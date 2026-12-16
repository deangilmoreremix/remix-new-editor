// The editable layer on a thumbnail: what is saved, how it is kept in range, and how it is drawn.
import { describe, it, expect } from 'vitest';
import { normalizeItem, normalizeOverlay, newItem, updateItem, overlayMissing, drawOverlay, OVERLAY_MAX } from '../thumbnailOverlay.js';
import { thumbSettings, drawThumbnail } from '../thumbnail.js';

function fakeCtx() {
  const calls = []; const state = { font: '700 20px sans-serif', fillStyle: '#000' };
  const rec = (k) => (...a) => { calls.push([k, ...a, k === 'fillText' ? state.fillStyle : undefined]); };
  return new Proxy({ calls }, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k === 'measureText') return (txt) => ({ width: String(txt).length * Number(/(\d+)px/.exec(state.font)?.[1] || 16) * 0.55 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k in state) return state[k];
      return rec(k);
    },
    set(t, k, v) { state[k] = v; return true; },
  });
}
const img = (w = 100, h = 60) => ({ width: w, height: h, naturalWidth: w, naturalHeight: h });
const names = (ctx) => ctx.calls.map((c) => c[0]);

describe('a saved item', () => {
  it('keeps every number in range and every colour a real colour', () => {
    const it = normalizeItem({ type: 'text', text: 'Hi', x: -4, y: 9, w: 5, h: 0, rotation: 999, opacity: 7, color: 'red', fill: 'nope', size: 5, weight: 100, align: 'diagonal', radius: 4 });
    expect(it.x).toBeGreaterThanOrEqual(0); expect(it.y).toBeLessThanOrEqual(1 - it.h); expect(it.w).toBeLessThanOrEqual(1); expect(it.h).toBeGreaterThanOrEqual(0.03);
    expect(it.rotation).toBe(180); expect(it.opacity).toBe(1);
    expect(it.color).toBe('#ffffff'); expect(it.fill).toBe(''); expect(it.size).toBe(0.3); expect(it.weight).toBe(700); expect(it.align).toBe('left'); expect(it.radius).toBe(0.5);
  });
  it('limits the text to 80 characters on one line of whitespace', () => {
    expect(normalizeItem({ type: 'text', text: `  a   b\n${'x'.repeat(200)}` }).text.length).toBe(80);
    expect(normalizeItem({ type: 'text', text: '  a   b ' }).text).toBe('a b');
  });
  it('rejects things that are not items', () => {
    [null, undefined, 4, 'x', {}, { type: 'video' }, { type: '__proto__' }].forEach((v) => expect(normalizeItem(v)).toBeNull());
  });
  it('gives a picture item only a known source', () => {
    expect(normalizeItem({ type: 'image', source: 'logo' }).source).toBe('logo');
    expect(normalizeItem({ type: 'image', source: 'https://evil.example/x.png' }).source).toBe('logo');
  });
  it('never stores an address: a picture comes from the prospect\'s own pictures only', () => {
    const it = normalizeItem({ type: 'image', source: 'picture', src: 'https://x.test/a.png', url: 'https://x.test/b.png' });
    expect(JSON.stringify(it)).not.toMatch(/https?:/);
  });
  it('keeps a stored id that is safe and replaces one that is not', () => {
    expect(normalizeItem({ type: 'shape', id: 'abc-1' }).id).toBe('abc-1');
    expect(normalizeItem({ type: 'shape', id: '"><script>' }).id).toMatch(/^[a-z0-9-]+$/i);
  });
});

describe('the saved layer', () => {
  it('holds at most twelve items with unique ids and drops what is not an item', () => {
    const many = Array.from({ length: 30 }, () => ({ type: 'shape', id: 'same' }));
    const out = normalizeOverlay([null, ...many]);
    expect(out).toHaveLength(OVERLAY_MAX);
    expect(new Set(out.map((i) => i.id)).size).toBe(OVERLAY_MAX);
    expect(normalizeOverlay('nope')).toEqual([]);
    expect(thumbSettings({ overlay: [{ type: 'text', text: 'x' }, 7] }).overlay).toHaveLength(1);
    expect(thumbSettings().overlay).toEqual([]);
  });
  it('adds, moves and restyles one item without touching the others', () => {
    const a = newItem('text'); const b = newItem('shape');
    const list = updateItem([a, b], a.id, { x: 0.5, text: 'Changed' });
    expect(list.find((i) => i.id === a.id)).toMatchObject({ x: 0.5, text: 'Changed' });
    expect(list.find((i) => i.id === b.id)).toEqual(b);
  });
  it('keeps a moved item inside the picture', () => {
    const a = newItem('text', { w: 0.4 });
    const [moved] = updateItem([a], a.id, { x: 5, y: -3 });
    expect(moved.x + moved.w).toBeLessThanOrEqual(1.000001);
    expect(moved.y).toBe(0);
  });
});

describe('drawing the layer', () => {
  const base = { width: 960, height: 540 };
  it('draws text, a shape and a picture, each at its place', () => {
    const ctx = fakeCtx();
    const items = [newItem('shape', { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }), newItem('text', { text: 'Hello Ann', x: 0.1, y: 0.5, w: 0.5, h: 0.2 }), newItem('image', { source: 'logo', x: 0.7, y: 0.1, w: 0.2, h: 0.2 })];
    const r = drawOverlay(ctx, items, { ...base, images: { logo: img(360, 120) } });
    expect(r.drawn).toHaveLength(3);
    expect(names(ctx)).toEqual(expect.arrayContaining(['fill', 'fillText', 'drawImage', 'rotate', 'translate']));
  });
  it('fills a prospect\'s words into the text', () => {
    const ctx = fakeCtx();
    drawOverlay(ctx, [newItem('text', { text: 'Hi {{firstname}}' })], { ...base, resolveText: (t) => t.replace('{{firstname}}', 'Priya') });
    expect(ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]).join(' ')).toContain('Hi Priya');
  });
  it('skips a picture item that has no picture, and says what it needed', () => {
    const ctx = fakeCtx();
    const it = newItem('image', { source: 'picture' });
    const r = drawOverlay(ctx, [it], { ...base, images: {} });
    expect(r.drawn).toEqual([]);
    expect(r.skipped).toEqual([{ id: it.id, missing: ['picture'] }]);
    expect(overlayMissing(it, { picture: img() })).toEqual([]);
    expect(names(ctx)).not.toContain('drawImage');
  });
  it('rotates about the middle of the box', () => {
    const ctx = fakeCtx();
    drawOverlay(ctx, [newItem('shape', { x: 0.2, y: 0.2, w: 0.2, h: 0.2, rotation: 90 })], base);
    const t = ctx.calls.find((c) => c[0] === 'translate');
    expect(t[1]).toBeCloseTo((0.2 + 0.1) * 960, 3); expect(t[2]).toBeCloseTo((0.2 + 0.1) * 540, 3);
    expect(ctx.calls.find((c) => c[0] === 'rotate')[1]).toBeCloseTo(Math.PI / 2, 5);
  });
  it('balances save and restore, so nothing leaks into the next item or the picture', () => {
    const ctx = fakeCtx();
    drawOverlay(ctx, [newItem('text'), newItem('shape'), newItem('image', { source: 'logo' })], { ...base, images: { logo: img() } });
    expect(names(ctx).filter((n) => n === 'save').length).toBe(names(ctx).filter((n) => n === 'restore').length);
  });
  it('is drawn on top by drawThumbnail, after the base picture', () => {
    const ctx = fakeCtx();
    drawThumbnail(ctx, { frame: null, text: 'Hi', width: 960, height: 540, overlay: [newItem('shape', { fill: '#ff0000' })] });
    const fills = ctx.calls.filter((c) => c[0] === 'fill');
    expect(fills.length).toBeGreaterThan(0);
  });
});
