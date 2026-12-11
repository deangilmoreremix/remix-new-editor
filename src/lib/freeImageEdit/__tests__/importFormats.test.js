import { describe, it, expect, beforeAll } from 'vitest';
import UTIF from 'utif';
import { writePsd, initializeCanvas } from 'ag-psd';
import { sniffFormat, decodeToPixels, decodeAnyImage, readPsdLayers, SPECIAL_FORMAT_EXT } from '../importFormats.js';
import { buildPsd } from './fixtures/exifJpeg.js';

const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
/** A 3x2 RGBA test picture: red, green, blue / yellow, white, black (alpha 255). */
const RGBA = Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);

describe('sniffFormat', () => {
  it('recognises PSD, both TIFF byte orders, BigTIFF and HEIC brands', () => {
    expect(sniffFormat(Uint8Array.from(ascii('8BPS\0\u0001')))).toBe('psd');
    expect(sniffFormat(Uint8Array.from([0x49, 0x49, 0x2a, 0]))).toBe('tiff');
    expect(sniffFormat(Uint8Array.from([0x4d, 0x4d, 0, 0x2a]))).toBe('tiff');
    expect(sniffFormat(Uint8Array.from([0x49, 0x49, 0x2b, 0]))).toBe('bigtiff');
    for (const brand of ['heic', 'heix', 'mif1']) expect(sniffFormat(Uint8Array.from([0, 0, 0, 24, ...ascii('ftyp'), ...ascii(brand), 0, 0, 0, 0]))).toBe('heic');
  });
  it('leaves normal pictures and junk alone (AVIF and MP4 are not HEIC)', () => {
    expect(sniffFormat(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    expect(sniffFormat(Uint8Array.from([0x89, ...ascii('PNG')]))).toBeNull();
    expect(sniffFormat(Uint8Array.from([0, 0, 0, 24, ...ascii('ftyp'), ...ascii('avif'), 0, 0, 0, 0]))).toBeNull();
    expect(sniffFormat(Uint8Array.from([0, 0, 0, 24, ...ascii('ftyp'), ...ascii('isom'), 0, 0, 0, 0]))).toBeNull();
    expect(sniffFormat(new Uint8Array(2))).toBeNull(); expect(sniffFormat(null)).toBeNull();
  });
  it('knows the file extensions to offer', () => {
    for (const n of ['a.psd', 'B.TIF', 'c.tiff', 'd.HEIC', 'e.heif']) expect(SPECIAL_FORMAT_EXT.test(n)).toBe(true);
    expect(SPECIAL_FORMAT_EXT.test('a.jpg')).toBe(false);
  });
});

describe('TIFF', () => {
  it('decodes a TIFF written by utif to the same pixels', async () => {
    const buf = UTIF.encodeImage(RGBA, 3, 2);
    const { kind, pixels } = await decodeToPixels(new Blob([buf]));
    expect(kind).toBe('tiff'); expect(pixels.width).toBe(3); expect(pixels.height).toBe(2);
    expect([...pixels.data]).toEqual([...RGBA]);
  });
  it('a truncated TIFF gives a readable error', async () => {
    const buf = new Uint8Array(UTIF.encodeImage(RGBA, 3, 2)).slice(0, 12);
    await expect(decodeToPixels(new Blob([buf]))).rejects.toThrow(/TIFF/);
  });
});

describe('PSD', () => {
  // ag-psd makes its pixel buffers on a canvas, and jsdom has no canvas (getContext returns null). A real browser has one;
  // here, give ag-psd plain buffers the way its docs set it up outside a browser.
  beforeAll(() => {
    initializeCanvas(
      (width, height) => Object.assign(document.createElement('canvas'), { width, height }),
      (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    );
  });
  it('decodes a hand-built PSD composite', async () => {
    const { kind, pixels } = await decodeToPixels(new Blob([buildPsd(3, 2, RGBA)]));
    expect(kind).toBe('psd'); expect(pixels.width).toBe(3); expect(pixels.height).toBe(2);
    expect([...pixels.data]).toEqual([...RGBA]);
  });
  it('decodes a PSD written by ag-psd and lists its layers', async () => {
    const layer = (name, hidden) => ({ name, hidden, top: 0, left: 0, bottom: 2, right: 3, imageData: { width: 3, height: 2, data: new Uint8ClampedArray(RGBA) } });
    const bytes = writePsd({ width: 3, height: 2, imageData: { width: 3, height: 2, data: new Uint8ClampedArray(RGBA) }, children: [layer('Background', false), layer('Notes', true)] });
    const blob = new Blob([bytes]);
    expect((await decodeToPixels(blob)).pixels.width).toBe(3);
    const layers = await readPsdLayers(blob);
    expect(layers.map((l) => [l.name, l.visible, l.width, l.height])).toEqual([['Background', true, 3, 2], ['Notes', false, 3, 2]]);
  });
  it('a corrupt PSD gives a readable error', async () => {
    await expect(decodeToPixels(new Blob([Uint8Array.from([...ascii('8BPS'), 0, 1, 0, 0])]))).rejects.toThrow(/Photoshop/);
  });
  it('readPsdLayers refuses other files', async () => {
    await expect(readPsdLayers(new Blob([Uint8Array.from([1, 2, 3, 4, 5, 6])]))).rejects.toThrow(/not a Photoshop/);
  });
});

describe('HEIC and unknown files', () => {
  const heic = new Blob([Uint8Array.from([0, 0, 0, 24, ...ascii('ftyp'), ...ascii('heic'), 0, 0, 0, 0, 0, 0, 0, 0])]);
  it('without a native decoder, says clearly that this browser cannot open HEIC and how to convert', async () => {
    const saved = globalThis.createImageBitmap; globalThis.createImageBitmap = undefined;
    try { await expect(decodeAnyImage(heic)).rejects.toMatchObject({ code: 'heic-unsupported', message: expect.stringMatching(/cannot open HEIC.*Convert/s) }); } finally { globalThis.createImageBitmap = saved; }
  });
  it('with a native decoder (Safari), uses it', async () => {
    const saved = globalThis.createImageBitmap; const fake = { width: 4, height: 4, close() {} };
    globalThis.createImageBitmap = async () => fake;
    try { expect(await decodeAnyImage(heic)).toBe(fake); } finally { globalThis.createImageBitmap = saved; }
  });
  it('a browser that throws on HEIC gets the same clear message', async () => {
    const saved = globalThis.createImageBitmap; globalThis.createImageBitmap = async () => { throw new Error('nope'); };
    try { await expect(decodeAnyImage(heic)).rejects.toMatchObject({ code: 'heic-unsupported' }); } finally { globalThis.createImageBitmap = saved; }
  });
  it('anything else is "unsupported-format"', async () => {
    await expect(decodeAnyImage(new Blob(['hello world']))).rejects.toMatchObject({ code: 'unsupported-format' });
  });
});
