// The 30 thumbnail layouts: the colour maths, the no-overflow text fitting, what each layout needs and the drawing contract (a layout missing an input draws nothing).
import { describe, it, expect } from 'vitest';
import { LAYOUTS, LAYOUT_IDS, layoutById, missingFor, drawLayout, contrastRatio, readableOn, brandPalette, DEFAULT_BRAND, fitText, NEED_LABEL } from '../thumbnailLayouts.js';
import { layoutText, domainOf, layoutInputs, thumbSettings, layoutFor } from '../thumbnail.js';

// A 2D context that records what is drawn. Text is 10px per character per 16px of font size, near enough to a real font for fitting.
function fakeCtx() {
  const calls = [];
  const state = { font: '700 20px sans-serif' };
  const size = () => Number(/(\d+)px/.exec(state.font)?.[1] || 16);
  const noop = new Proxy({}, { get: (_t, k) => (...a) => { calls.push([k, ...a]); } });
  return new Proxy({ calls }, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k === 'measureText') return (txt) => ({ width: String(txt).length * size() * 0.55 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (k === 'fillText') return (...a) => { calls.push(['fillText', ...a, state.fillStyle]); };
      if (k in state) return state[k];
      return noop[k];
    },
    set(t, k, v) { state[k] = v; return true; },
  });
}
const img = (w = 100, h = 60) => ({ width: w, height: h, naturalWidth: w, naturalHeight: h });
const FULL = { w: 960, h: 540, frame: img(1280, 720), site: img(1280, 1600), logo: img(360, 120), picture: img(1280, 720), qr: img(256, 256), text: 'Priya, a quick idea for Nair Dental', firstName: 'Priya', company: 'Nair Dental', domain: 'nairdental.com', city: 'Portland', offer: 'New patient exam, $99', quote: 'They made booking so easy.', rating: 5, event: 'Open day this Saturday', cta: 'Book a call', services: ['Cleanings', 'Implants', 'Whitening'] };

describe('the catalogue', () => {
  it('has thirty layouts with unique ids, names and a group each', () => {
    expect(LAYOUTS).toHaveLength(30);
    expect(new Set(LAYOUT_IDS).size).toBe(30);
    expect(new Set(LAYOUTS.map((l) => l.name)).size).toBe(30);
    LAYOUTS.forEach((l) => { expect(l.group).toBeTruthy(); expect(typeof l.draw).toBe('function'); });
  });
  it('only asks for inputs it can describe in plain words', () => {
    LAYOUTS.forEach((l) => l.needs.forEach((n) => expect(NEED_LABEL[n]).toBeTruthy()));
  });
});

describe('colour maths', () => {
  it('white on black is 21:1 and a colour on itself is 1:1', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
  });
  it('chooses white text on dark and dark text on light', () => {
    expect(readableOn('#0b1f4d')).toBe('#ffffff');
    expect(readableOn('#fff7cc')).not.toBe('#ffffff');
  });
  it('keeps the accent readable on the dark colour, and falls back to the default for junk', () => {
    const p = brandPalette({ dark: '#0b1f4d', accent: '#0d2358' });
    expect(contrastRatio(p.accent, p.dark)).toBeGreaterThanOrEqual(3);
    expect(brandPalette({ primary: 'not a colour' }).primary).toBe(DEFAULT_BRAND.primary);
  });
});

describe('fitting text', () => {
  it('never returns a line wider than the box, and never more lines than allowed', () => {
    const ctx = fakeCtx();
    const out = fitText(ctx, 'Priya, a quick idea for Nair Dental that is far too long to ever fit on one line of a thumbnail', { x: 0, y: 0, w: 300, h: 120, weight: 800, max: 60, min: 14, maxLines: 3 });
    expect(out.lines.length).toBeLessThanOrEqual(3);
    out.lines.forEach((l) => expect(ctx.measureText(l).width).toBeLessThanOrEqual(300 + 1));
  });
  it('does not invent text', () => {
    const ctx = fakeCtx();
    const out = fitText(ctx, 'Hello there', { x: 0, y: 0, w: 400, h: 100, weight: 700, max: 40, min: 12, maxLines: 2 });
    expect(out.lines.join(' ').replace(/…/g, '')).toContain('Hello');
  });
});

describe('what a layout needs', () => {
  it('lists exactly the missing inputs', () => {
    const l = layoutById('offer');
    expect(missingFor(l, { ...FULL, offer: '' })).toEqual(['offer']);
    expect(missingFor(l, FULL)).toEqual([]);
  });
  it('says nothing is missing for a layout with no needs, even when almost everything is empty', () => {
    expect(missingFor(layoutById('greeting'), { w: 960, h: 540, text: 'Hi' })).toEqual([]);
  });
  it('refuses to draw a layout that is missing something, and draws nothing', () => {
    const ctx = fakeCtx();
    const r = drawLayout(ctx, 'testimonial', { ...FULL, quote: '' });
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(['quote']);
    expect(ctx.calls.length).toBe(0);
  });
  it('refuses an unknown layout', () => {
    expect(drawLayout(fakeCtx(), 'nope', FULL).ok).toBe(false);
  });
});

describe('drawing', () => {
  it.each(LAYOUT_IDS)('%s draws with everything it needs', (id) => {
    const ctx = fakeCtx();
    const r = drawLayout(ctx, id, FULL);
    expect(r.ok).toBe(true);
    expect(ctx.calls.length).toBeGreaterThan(5);
  });
  it('leaves the canvas state as it found it (save and restore are balanced)', () => {
    const ctx = fakeCtx();
    drawLayout(ctx, 'laptop', FULL);
    const saves = ctx.calls.filter((c) => c[0] === 'save').length;
    const restores = ctx.calls.filter((c) => c[0] === 'restore').length;
    expect(restores).toBe(saves);
  });
  it('still draws when the presenter frame, logo and brand colour are all missing', () => {
    const ctx = fakeCtx();
    expect(drawLayout(ctx, 'greeting', { w: 960, h: 540, text: 'Hi Priya', firstName: 'Priya' }).ok).toBe(true);
  });
});

describe('the words typed for the layouts', () => {
  it('trims, limits and normalises them, and never keeps more than four services', () => {
    const lt = layoutText({ offer: `  ${'x'.repeat(200)} `, services: 'a, b,,c, d, e', rating: 9 });
    expect(lt.offer).toHaveLength(60);
    expect(lt.services).toEqual(['a', 'b', 'c', 'd']);
    expect(lt.rating).toBe(5);
    expect(layoutText().services).toEqual([]);
    expect(layoutText({ rating: 'abc' }).rating).toBe(0);
  });
  it('reads a website host without "www." and returns "" for nonsense', () => {
    expect(domainOf('https://www.nairdental.com/about')).toBe('nairdental.com');
    expect(domainOf('nairdental.com')).toBe('nairdental.com');
    expect(domainOf('')).toBe('');
  });
  it('is part of the saved settings, and an unknown layout id falls back to the classic design', () => {
    expect(thumbSettings({ layout: 'qr' }).layout).toBe('qr');
    expect(thumbSettings({ layout: 'not-a-layout' }).layout).toBe('');
    expect(thumbSettings().layoutText.services).toEqual([]);
  });
  it('builds a prospect\'s inputs from their own details and the words typed, not from anything made up', () => {
    const s = thumbSettings({ layout: 'offer', layoutText: { offer: '$99 exam' }, bannerColor: '#aa3300' });
    const d = layoutInputs({ contact: { firstName: 'Priya', company: 'Nair Dental', website: 'https://nairdental.com' }, settings: s });
    expect(d).toMatchObject({ firstName: 'Priya', company: 'Nair Dental', domain: 'nairdental.com', offer: '$99 exam', quote: '', picture: null, qr: null });
    expect(d.brand.primary).toBe('#aa3300');
    expect(layoutInputs({ contact: {}, settings: thumbSettings() }).brand).toEqual({});
  });
});

describe('the text colour you chose', () => {
  const texts = (ctx) => ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[c.length - 1]);
  it('replaces a layout\'s plain text when it stays readable on that layout\'s background', () => {
    const dark = fakeCtx(); drawLayout(dark, 'diagonal', { ...FULL, textColor: '#ffd400' });
    expect(texts(dark)).toContain('#ffd400');
    const light = fakeCtx(); drawLayout(light, 'quote', { ...FULL, textColor: '#7f1d1d' });
    expect(texts(light)).toContain('#7f1d1d');
  });
  it('is ignored when it would be hard to read on that layout\'s background', () => {
    const light = fakeCtx(); drawLayout(light, 'quote', { ...FULL, textColor: '#ffd400' });   // yellow on a light page
    expect(texts(light)).not.toContain('#ffd400');
    const dark = fakeCtx(); drawLayout(dark, 'diagonal', { ...FULL, textColor: '#101010' });  // near black on navy
    expect(texts(dark)).not.toContain('#101010');
  });
  it('leaves the layout\'s own colours alone when you chose none', () => {
    const a = fakeCtx(); drawLayout(a, 'diagonal', FULL);
    const b = fakeCtx(); drawLayout(b, 'diagonal', { ...FULL, textColor: '' });
    expect(texts(a)).toEqual(texts(b));
  });
});

describe('a layout for one prospect', () => {
  const settings = thumbSettings({ layout: 'greeting' });
  it('uses the campaign layout unless the prospect has their own', () => {
    expect(layoutFor(settings, {}, 'c1')).toBe('greeting');
    expect(layoutFor(settings, { thumbLayouts: { c2: 'qr' } }, 'c1')).toBe('greeting');
    expect(layoutFor(settings, { thumbLayouts: { c1: 'qr' } }, 'c1')).toBe('qr');
  });
  it('lets a prospect have the classic design while the campaign uses a layout', () => {
    expect(layoutFor(settings, { thumbLayouts: { c1: 'classic' } }, 'c1')).toBe('');
  });
  it('ignores a layout id that does not exist', () => {
    expect(layoutFor(settings, { thumbLayouts: { c1: 'made-up' } }, 'c1')).toBe('greeting');
    expect(layoutFor(thumbSettings(), { thumbLayouts: { c1: '__proto__' } }, 'c1')).toBe('');
  });
});
