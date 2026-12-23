// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { dHash, hamming, groupNearDuplicates, analysePixels, suggestBrandColours, rankAssetsForRole, cropToAspect, measureImage, measureAssets, withMeasurements, aspectLabel, _clearMeasureCache } from '../enhance/assetIntel.js';
import { mapFonts } from '../enhance/brand.js';
import { checkPage } from '../enhance/qualityGate.js';

/** RGBA pixels from a function (x, y) -> [r, g, b, a]. */
const px = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) d.set(f(x / w, y / h), (y * w + x) * 4); return d; };
const photoA = (u, v) => { const l = 128 + 110 * Math.sin(u * 7 + v * 3) * Math.cos(v * 9 - u * 2); return [l, l * 0.8, 255 - l, 255]; };
const photoB = (u, v) => { const l = 128 + 110 * Math.cos(u * 11 - v * 4) * Math.sin(v * 6 + u * 5 + 1); return [l, 255 - l, l * 0.5, 255]; };

describe('perceptual hash (VP-027)', () => {
  it('gives the same picture at two sizes (nearly) the same hash, and different pictures different ones', () => {
    const big = dHash(px(256, 192, photoA), 256, 192); const small = dHash(px(64, 48, photoA), 64, 48);
    expect(big).toMatch(/^[0-9a-f]{16}$/);
    expect(hamming(big, small)).toBeLessThanOrEqual(6);
    expect(hamming(big, dHash(px(64, 48, photoB), 64, 48))).toBeGreaterThan(10);
  });
  it('survives a brightness change but not a different picture', () => {
    const lighter = (u, v) => { const [r, g, b] = photoA(u, v); return [Math.min(255, r + 20), Math.min(255, g + 20), Math.min(255, b + 20), 255]; };
    expect(hamming(dHash(px(64, 48, photoA), 64, 48), dHash(px(64, 48, lighter), 64, 48))).toBeLessThanOrEqual(6);
  });
  it('is empty for no pixels and hamming is Infinity for bad input', () => {
    expect(dHash(null, 0, 0)).toBe('');
    expect(hamming('', 'abc')).toBe(Infinity);
    expect(hamming('0000000000000000', 'ffffffffffffffff')).toBe(64);
  });
  it('groups near-duplicates only', () => {
    const a = dHash(px(64, 48, photoA), 64, 48); const a2 = dHash(px(128, 96, photoA), 128, 96); const b = dHash(px(64, 48, photoB), 64, 48);
    expect(groupNearDuplicates([{ id: 'a', hash: a }, { id: 'b', hash: b }, { id: 'a2', hash: a2 }, { id: 'x', hash: '' }])).toEqual([['a', 'a2']]);
    expect(groupNearDuplicates([{ id: 'b', hash: b }])).toEqual([]);
  });
});

describe('analysePixels (logo variants, transparency, palette)', () => {
  it('detects a see-through logo (corners clear), its brightness and its colours', () => {
    const logo = px(40, 40, (u, v) => (u > 0.25 && u < 0.75 && v > 0.25 && v < 0.75 ? [220, 30, 30, 255] : [0, 0, 0, 0]));
    const r = analysePixels(logo, 40, 40, { originalWidth: 400, originalHeight: 400 });
    expect(r.hasTransparency).toBe(true); expect(r.cutout).toBe(true);
    expect(r.width).toBe(400); expect(r.aspectLabel).toBe('square');
    expect(r.meanLuminance).toBeGreaterThan(0.2); expect(r.meanLuminance).toBeLessThan(0.45);
    expect(r.palette[0].hex).toMatch(/^#d[0-9a-f]1[0-9a-f]1[0-9a-f]$/i); expect(r.palette[0].neutral).toBe(false);
    expect(r.hash).toMatch(/^[0-9a-f]{16}$/);
  });
  it('a solid photo has no transparency', () => {
    const r = analysePixels(px(32, 24, photoA), 32, 24);
    expect(r.hasTransparency).toBe(false); expect(r.cutout).toBe(false);
  });
  it('marks white, black and grey as neutral', () => {
    const r = analysePixels(px(8, 8, (u) => (u < 0.5 ? [255, 255, 255, 255] : [10, 10, 10, 255])), 8, 8);
    expect(r.palette.every((c) => c.neutral)).toBe(true);
  });
  it('returns null for missing pixels', () => { expect(analysePixels(new Uint8ClampedArray(4), 10, 10)).toBeNull(); });
  it('labels shapes', () => { expect([aspectLabel(100, 100), aspectLabel(1600, 900), aspectLabel(400, 300), aspectLabel(300, 400), aspectLabel(100, 300)]).toEqual(['square', 'wide', 'landscape', 'portrait', 'tall']); });
});

describe('suggestBrandColours (VP-025)', () => {
  it('lists the logo first, skips neutrals and near-repeats, and says where each came from', () => {
    const out = suggestBrandColours([
      { id: 'p1', role: 'picture', palette: [{ hex: '#e11d1d', share: 0.4 }, { hex: '#2563eb', share: 0.3 }, { hex: '#ffffff', share: 0.2, neutral: true }] },
      { id: 'l1', role: 'logo', palette: [{ hex: '#e51c1c', share: 0.5 }, { hex: '#111111', share: 0.4, neutral: true }] },
    ]);
    expect(out.map((c) => c.hex)).toEqual(['#e51c1c', '#2563eb']);
    expect(out[0]).toMatchObject({ source: 'logo', from: 'l1' });
  });
  it('ignores tiny areas and bad values', () => { expect(suggestBrandColours([{ palette: [{ hex: 'red', share: 1 }, { hex: '#00ff00', share: 0.001 }] }])).toEqual([]); });
});

describe('rankAssetsForRole (VP-027)', () => {
  const A = (id, extra = {}) => ({ id, url: `https://s.test/${id}.jpg`, type: 'image', category: 'product', width: 1600, height: 1200, rights: 'unreviewed', provenance: { confidence: 0.5 }, ...extra });
  it('prefers category fit, big enough size and a matching shape, with reasons', () => {
    const r = rankAssetsForRole([A('tiny', { width: 200, height: 150 }), A('logo', { category: 'logo', isSiteLogo: true }), A('good'), A('other', { category: 'other' })], 'gallery');
    expect(r.map((x) => x.id)[0]).toBe('good');
    expect(r.at(-1).id).toBe('logo');
    expect(r.find((x) => x.id === 'tiny').warnings.join(' ')).toMatch(/Too small/);
    expect(r[0].reasons).toContain('product');
  });
  it('uses the scan confidence and the product found on the same page', () => {
    const profile = { products: [{ id: 'p1', name: 'Copper pipe', provenance: { sourceUrl: 'https://s.test/pipes/' } }], services: [] };
    const r = rankAssetsForRole([A('x', { provenance: { confidence: 0.5 } }), A('y', { provenance: { confidence: 0.5 }, sourcePage: 'https://s.test/pipes' })], 'product', { profile });
    expect(r[0].id).toBe('y'); expect(r[0].item).toMatchObject({ name: 'Copper pipe', how: 'same-page' });
    const named = rankAssetsForRole([A('z', { alt: 'Copper pipe fittings' })], 'product', { profile });
    expect(named[0].item.how).toBe('named');
  });
  it('asks for a crop when the shape differs and gives the rectangle', () => {
    const r = rankAssetsForRole([A('wide', { width: 2000, height: 600 })], 'gallery')[0];
    expect(r.crop.needed).toBe(true); expect(r.crop.rect.sw / r.crop.rect.sh).toBeCloseTo(4 / 3, 1);
    expect(rankAssetsForRole([A('ok', { width: 1600, height: 1200 })], 'gallery')[0].crop.needed).toBe(false);
  });
  it('ranks rejected and broken pictures last and unusable; never reorders equal scores', () => {
    const r = rankAssetsForRole([A('r', { rejected: true, provenance: { confidence: 1 } }), A('a'), A('b'), A('br', { broken: true })], 'gallery');
    expect(r.map((x) => x.id)).toEqual(['a', 'b', 'r', 'br']);
    expect(r.filter((x) => !x.usable).map((x) => x.id)).toEqual(['r', 'br']);
  });
  it('puts a near-duplicate behind the better copy and points at it', () => {
    const h = dHash(px(64, 48, photoA), 64, 48); const h2 = dHash(px(128, 96, photoA), 128, 96);
    const r = rankAssetsForRole([A('small', { width: 700, height: 525, hash: h2 }), A('big', { width: 2400, height: 1800, hash: h }), A('other', { width: 1600, height: 1200, hash: dHash(px(64, 48, photoB), 64, 48) })], 'gallery');
    expect(r.find((x) => x.id === 'small').duplicateOf).toBe('big');
    expect(r.findIndex((x) => x.id === 'small')).toBe(2);
  });
  it('for logos: logo category and see-through background win', () => {
    const r = rankAssetsForRole([A('ph', { category: 'product' }), A('solid', { category: 'logo', isSiteLogo: true, width: 400, height: 120 }), A('clear', { category: 'logo', isSiteLogo: true, width: 400, height: 120, hasTransparency: true })], 'logo');
    expect(r.map((x) => x.id)).toEqual(['clear', 'solid', 'ph']);
  });
  it('does not mutate its input', () => { const list = [A('a'), A('b')]; const copy = JSON.stringify(list); rankAssetsForRole(list, 'hero'); expect(JSON.stringify(list)).toBe(copy); });
});

describe('cropToAspect', () => {
  it('crops a wide picture around the focal point and leaves a matching one alone', () => {
    expect(cropToAspect(2000, 1000, 1)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
    expect(cropToAspect(2000, 1000, 1, { x: 0, y: 0 })).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 1000 });
    expect(cropToAspect(1000, 2000, 1, { x: 0.5, y: 1 })).toEqual({ sx: 0, sy: 1000, sw: 1000, sh: 1000 });
    expect(cropToAspect(1600, 900, 16 / 9)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 900 });
    expect(cropToAspect(0, 10, 1)).toBeNull();
  });
});

describe('measureImage (native createImageBitmap + canvas)', () => {
  beforeEach(() => _clearMeasureCache());
  const fakeWin = (data = px(8, 8, photoA), size = { width: 800, height: 800 }) => ({
    createImageBitmap: vi.fn(async () => ({ ...size, close: vi.fn() })),
    OffscreenCanvas: class { constructor(w, h) { this.w = w; this.h = h; } getContext() { return { drawImage: vi.fn(), getImageData: (_x, _y, w, h) => ({ data: px(w, h, photoA) }) }; } },
  });
  it('reads a file and reports the original size and a hash', async () => {
    const r = await measureImage(new Blob(['x'], { type: 'image/png' }), { win: fakeWin() });
    expect(r.ok).toBe(true); expect(r).toMatchObject({ width: 800, height: 800, hasTransparency: false }); expect(r.hash).toMatch(/^[0-9a-f]{16}$/);
  });
  it('rejects non-https addresses without fetching, and reports a CORS failure honestly', async () => {
    const f = vi.fn();
    expect(await measureImage('http://x.test/a.png', { win: fakeWin(), fetchImpl: f })).toEqual({ ok: false, reason: 'blocked' });
    expect(f).not.toHaveBeenCalled();
    expect(await measureImage('https://x.test/a.png', { win: fakeWin(), fetchImpl: async () => { throw new TypeError('Failed to fetch'); } })).toEqual({ ok: false, reason: 'cors' });
  });
  it('says unsupported when the browser has no createImageBitmap', async () => {
    expect((await measureImage(new Blob(['x']), { win: {} })).reason).toBe('unsupported');
  });
  it('remembers a measured address so withMeasurements can lay it over the profile asset', async () => {
    const res = { ok: true, blob: async () => new Blob(['x']) };
    await measureImage('https://x.test/a.png', { win: fakeWin(), fetchImpl: async () => res });
    const out = withMeasurements([{ id: 'a', url: 'https://x.test/a.png', width: 0 }, { id: 'b', url: 'https://x.test/b.png' }]);
    expect(out[0].hash).toMatch(/^[0-9a-f]{16}$/); expect(out[0].width).toBe(800); expect(out[1].hash).toBeUndefined();
  });
  it('measureAssets skips videos and rejected pictures and limits concurrency', async () => {
    let live = 0; let peak = 0;
    const measure = vi.fn(async () => { live += 1; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 2)); live -= 1; return { ok: true }; });
    const assets = [...Array.from({ length: 7 }, (_, i) => ({ id: `i${i}`, url: `https://x.test/${i}.jpg` })), { id: 'v', url: 'https://x.test/v.mp4', type: 'video' }, { id: 'r', url: 'https://x.test/r.jpg', rejected: true }];
    const out = await measureAssets(assets, { limit: 3, measure });
    expect(Object.keys(out)).toHaveLength(7); expect(peak).toBeLessThanOrEqual(3); expect(out.v).toBeUndefined();
  });
});

describe('page checks from measurements', () => {
  const puck = { root: { props: { background: '#ffffff', text: '#0f172a' } }, content: [{ type: 'PageImage', props: { id: 'i1', src: 'https://s.test/a.jpg', alt: 'a' } }, { type: 'PageImage', props: { id: 'i2', src: 'https://s.test/b.jpg', alt: 'b' } }] };
  const h = dHash(px(64, 48, photoA), 64, 48);
  it('warns about a small picture and informs about two that look the same', () => {
    const imports = [{ id: 'a', url: 'https://s.test/a.jpg', rights: 'owned', width: 300, height: 200, hash: h }, { id: 'b', url: 'https://s.test/b.jpg', rights: 'owned', width: 3000, height: 2000, hash: dHash(px(128, 96, photoA), 128, 96) }];
    const r = checkPage({ puck, page: { video_url: 'https://c.test/v.mp4' }, imports });
    expect(r.issues.find((i) => i.rule === 'low-resolution').severity).toBe('warning');
    expect(r.issues.find((i) => i.rule === 'duplicate-picture').severity).toBe('info');
    expect(r.ok).toBe(true);
  });
  it('says nothing without measurements', () => {
    const r = checkPage({ puck, page: { video_url: 'x' }, imports: [{ id: 'a', url: 'https://s.test/a.jpg', rights: 'owned' }] });
    expect(r.issues.map((i) => i.rule)).not.toContain('low-resolution');
  });
});

describe('font matching (VP-026)', () => {
  it('maps well-known fonts that are not served to the closest served look, and reports unknown ones', () => {
    const r = mapFonts(['Avenir Next', 'Futura PT', 'Oswald', 'Rubik', 'Wingdings']);
    expect(r.mapped.map((m) => m.key)).toEqual(['nunito', 'outfit', 'anton', 'figtree']);
    expect(r.mapped.every((m) => m.exact === false)).toBe(true);
    expect(r.unmatched).toEqual(['wingdings']);
    expect(mapFonts(['Roboto']).mapped[0].key).toBe('inter');   // the earlier table still wins
  });
});
