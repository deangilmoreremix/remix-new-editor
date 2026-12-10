// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GOOGLE_FONTS, googleFontName, fontCssUrl, fontFileFromCss, loadWebFont, _clearFontCache } from '../webFonts.js';
import { thumbFontFamily, safeFontFamily, drawThumbnail } from '../thumbnail.js';
import { thumbExtras } from '../research/thumbs.js';

const css = (file = 'https://fonts.gstatic.com/s/montserrat/v26/abc.woff2') => `@font-face { font-family: 'Montserrat'; font-weight: 800; src: url(${file}) format('woff2'); }`;
const deps = (over = {}) => {
  const added = [];
  const FontFaceImpl = vi.fn(function FF(family, src, desc) { this.family = family; this.src = src; this.desc = desc; this.load = vi.fn(async () => this); });
  return { added, FontFaceImpl, doc: { fonts: { add: (f) => added.push(f) } }, fetchImpl: vi.fn(async () => ({ ok: true, text: async () => css() })), ...over };
};

beforeEach(() => _clearFontCache());

describe('which fonts may be loaded', () => {
  it('knows only listed Google Fonts, whatever the case or spacing', () => {
    expect(googleFontName('  montserrat ')).toBe('Montserrat');
    expect(googleFontName('Playfair Display')).toBe('Playfair Display');
    expect(googleFontName('Proxima Nova')).toBe('');
    expect(googleFontName('"; drop table')).toBe('');
    expect(googleFontName('')).toBe(''); expect(googleFontName(null)).toBe('');
    expect(new Set(GOOGLE_FONTS).size).toBe(GOOGLE_FONTS.length);
  });
  it('only ever builds an address on Google for a listed name', () => {
    expect(fontCssUrl('Open Sans')).toBe('https://fonts.googleapis.com/css2?family=Open+Sans:wght@800&display=swap');
    expect(fontCssUrl('evil.example/x')).toBe('');
  });
  it('takes the font file only from Google\'s font host', () => {
    expect(fontFileFromCss(css())).toBe('https://fonts.gstatic.com/s/montserrat/v26/abc.woff2');
    expect(fontFileFromCss(css('https://evil.example/a.woff2'))).toBe('');
    expect(fontFileFromCss('')).toBe('');
  });
  it('the thumbnail accepts safe system fonts and listed Google Fonts, nothing else', () => {
    expect(thumbFontFamily('Georgia')).toBe('Georgia'); expect(thumbFontFamily('montserrat')).toBe('Montserrat');
    expect(thumbFontFamily('Proxima Nova')).toBe(''); expect(safeFontFamily('Montserrat')).toBe('');
    expect(thumbExtras({ overrides: { font: 'Montserrat' } }, { bannerColor: '#000000' }).settings.fontFamily).toBe('Montserrat');
    expect(thumbExtras({ overrides: { font: 'Proxima Nova' } }, { bannerColor: '#000000' }).settings.fontFamily).toBeUndefined();
  });
});

describe('loadWebFont', () => {
  it('fetches the CSS, loads the file once and adds it to the page', async () => {
    const d = deps();
    expect(await loadWebFont('Montserrat', d)).toBe(true);
    expect(d.fetchImpl).toHaveBeenCalledWith('https://fonts.googleapis.com/css2?family=Montserrat:wght@800&display=swap');
    expect(d.added).toHaveLength(1);
    expect(d.FontFaceImpl.mock.calls[0]).toEqual(['Montserrat', 'url(https://fonts.gstatic.com/s/montserrat/v26/abc.woff2)', { weight: '800' }]);
    expect(await loadWebFont('MONTSERRAT', d)).toBe(true); // already loaded: no second request
    expect(d.fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('does nothing for a font that is not listed', async () => {
    const d = deps();
    expect(await loadWebFont('Proxima Nova', d)).toBe(false);
    expect(d.fetchImpl).not.toHaveBeenCalled();
  });
  it('fails soft, and may try again after a failure', async () => {
    const bad = deps({ fetchImpl: vi.fn(async () => { throw new Error('offline'); }) });
    expect(await loadWebFont('Lato', bad)).toBe(false);
    const notOk = deps({ fetchImpl: vi.fn(async () => ({ ok: false, text: async () => '' })) });
    expect(await loadWebFont('Lato', notOk)).toBe(false);
    const good = deps();
    expect(await loadWebFont('Lato', good)).toBe(true);
    const wrongHost = deps({ fetchImpl: vi.fn(async () => ({ ok: true, text: async () => css('https://evil.example/a.woff2') })) });
    expect(await loadWebFont('Roboto', wrongHost)).toBe(false);
    expect(wrongHost.added).toHaveLength(0);
  });
  it('is false where the browser has no font loading', async () => {
    expect(await loadWebFont('Lato', { fetchImpl: vi.fn(), FontFaceImpl: undefined, doc: { fonts: {} } })).toBe(false);
    expect(await loadWebFont('Lato', { fetchImpl: vi.fn(), FontFaceImpl: class {}, doc: {} })).toBe(false);
  });
});

describe('the thumbnail draws with the chosen font', () => {
  it('puts a listed Google Font first in the canvas font, and ignores an unlisted one', () => {
    const fonts = [];
    const ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? (s) => ({ width: String(s).length * 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { if (k === 'font') fonts.push(v); return true; } });
    drawThumbnail(ctx, { frame: null, text: 'Hi Mike', fontFamily: 'Montserrat' });
    drawThumbnail(ctx, { frame: null, text: 'Hi Mike', fontFamily: 'Proxima Nova' });
    expect(fonts.some((f) => f.includes('"Montserrat", Inter'))).toBe(true);
    expect(fonts.some((f) => f.includes('Proxima'))).toBe(false);
  });
});
