import { describe, it, expect } from 'vitest';
import { planBrandColours, applyBrandKitToRoot, brandKitFrom } from '../enhance/brand.js';
import { approvedView } from '../enhance/approvedView.js';
import { brandImageLibrary, cleanKitImages } from '../enhance/profileImages.js';
import { sanitizeKit, makeSavedKit, kitForPage } from '../enhance/brandKits.js';
import { ensureBrandFonts, brandFontKeys } from '../enhance/brandFonts.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { contrastRatio } from '../templates.js';

const img = (id, o = {}) => ({ id, type: 'image', url: `https://cdn.example.com/${id}.jpg`, category: 'product', alt: id, approved: true, rights: 'owned', ...o });
const profile = (o = {}) => ({ website: 'https://ex.com', business: { name: { value: 'Ex' } }, brand: { colors: ['#ffee00', '#336699'], fonts: ['Poppins'] }, assets: [img('a'), img('b', { approved: false }), img('c', { rejected: true }), img('d', { rights: 'unknown' }), img('lg', { category: 'logo' })], approvedExtras: ['brand.fonts'], ...o });

describe('VP-025 brand colours', () => {
  it('keeps a readable site colour as is', () => expect(planBrandColours(['#336699'], { background: '#ffffff' })).toMatchObject({ accent: '#336699', adjusted: false }));
  it('darkens a pale primary colour to 3:1 instead of dropping it', () => {
    const r = planBrandColours(['#ffee00'], { background: '#ffffff' });
    expect(r.adjusted).toBe(true); expect(contrastRatio(r.accent, '#ffffff')).toBeGreaterThanOrEqual(3); expect(r.from).toBe('#ffee00');
  });
  it('lightens a dark colour on a dark page', () => {
    const r = planBrandColours(['#101030'], { background: '#0b0f19' });
    expect(contrastRatio(r.accent, '#0b0f19')).toBeGreaterThanOrEqual(3);
  });
  it('applies to the page theme root and ignores non-hex values', () => {
    expect(applyBrandKitToRoot({ background: '#fff' }, { colors: ['red', '#336699'] }).accent).toBe('#336699');
    expect(applyBrandKitToRoot({ accent: '#111111' }, { colors: [] }).accent).toBe('#111111');
  });
  it('never uses a colour the owner switched off', () => {
    const p = profile({ brand: { colors: ['#336699', '#aa0000'], rejectedColors: ['#336699'] } });
    expect(approvedView(p).brand.colors).toEqual(['#aa0000']);
    expect(brandKitFrom(p).colors).toEqual(['#aa0000']);
  });
});

describe('VP-026 brand fonts', () => {
  it('only approved fonts reach the kit, mapped to supported keys', () => {
    expect(brandKitFrom(approvedView(profile())).fonts).toEqual(['poppins']);
    expect(brandKitFrom(approvedView(profile({ approvedExtras: [] }))).fonts).toEqual([]);
    expect(applyBrandKitToRoot({}, { fonts: ['poppins', 'evil;}'] })).toMatchObject({ headingFont: 'poppins' });
    expect(applyBrandKitToRoot({}, { fonts: ['poppins', 'evil;}'] }).bodyFont).toBeUndefined();
  });
  it('loads through FontFace and reports the fallback honestly', async () => {
    const ok = await ensureBrandFonts(['poppins'], { doc: { fonts: { load: async () => [{}] } } });
    expect(ok[0]).toMatchObject({ key: 'poppins', status: 'loaded' });
    expect((await ensureBrandFonts(['poppins'], { doc: { fonts: { load: async () => [] } } }))[0].status).toBe('fallback');
    expect((await ensureBrandFonts(['poppins'], { doc: { fonts: { load: async () => { throw new Error('x'); } } } }))[0].status).toBe('fallback');
    expect((await ensureBrandFonts(['poppins'], { doc: {} }))[0].status).toBe('fallback');
    expect((await ensureBrandFonts(['nope'], { doc: {} }))[0].status).toBe('unsupported');
    expect(brandFontKeys({ headingFont: 'poppins', bodyFont: 'x' })).toEqual(['poppins']);
  });
});

describe('VP-027 reusable brand imagery', () => {
  it('kit keeps only approved, rights-cleared pictures (no logo, no rejected)', () => {
    const kit = brandKitFrom(profile());
    expect(kit.images.map((i) => i.url)).toEqual(['https://cdn.example.com/a.jpg']);
  });
  it('survives the saved-kit store and applies to another page', () => {
    const r = makeSavedKit({ kit: brandKitFrom(profile()), name: 'Ex' });
    expect(r.ok).toBe(true);
    expect(kitForPage(r.kit).images).toHaveLength(1);
  });
  it('another page offers the kit set; a picture rejected there is dropped', () => {
    const kit = { images: [{ url: 'https://cdn.example.com/a.jpg', alt: 'a', name: 'A', category: 'product' }, { url: 'https://cdn.example.com/z.jpg' }] };
    const other = { assets: [img('z', { rejected: true })] };
    expect(brandImageLibrary(other, kit).map((i) => i.url)).toEqual(['https://cdn.example.com/a.jpg']);
    expect(brandImageLibrary(null, kit)).toHaveLength(2);
  });
  it('sanitises: https only, no secrets, no repeats, capped', () => {
    const list = cleanKitImages([{ url: 'http://x.com/a.jpg' }, { url: 'https://x.com/a.jpg?token=1' }, { url: 'https://x.com/a.jpg' }, { url: 'https://x.com/a.jpg' }, ...Array.from({ length: 30 }, (_, i) => ({ url: `https://x.com/${i}.jpg` }))]);
    expect(list.length).toBe(12); expect(list[0].url).toBe('https://x.com/a.jpg');
    expect(sanitizeKit({ images: 'x' }).images).toEqual([]);
  });
});

describe('website-to-page: automatic brand application', () => {
  const cfg = { puck: { root: { props: { background: '#ffffff', accent: '#2563eb' } }, content: [] } };
  it('puts the approved colour, font and picture set on the page theme and kit, and nothing unapproved', () => {
    const out = applySiteProfile(cfg, profile());
    expect(contrastRatio(out.puck.root.props.accent, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(out.puck.root.props.headingFont).toBe('poppins');
    expect(out.brandKit.images.map((i) => i.url)).toEqual(['https://cdn.example.com/a.jpg']);
    const none = applySiteProfile(cfg, profile({ approvedExtras: [], brand: { colors: ['#336699'], rejectedColors: ['#336699'], fonts: ['Poppins'] } }));
    expect(none.puck.root.props.accent).toBe('#2563eb'); expect(none.puck.root.props.headingFont).toBeUndefined();
  });
});
