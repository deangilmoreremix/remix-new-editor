/**
 * Free image editing — opening file types the browser cannot show itself:
 * Photoshop (PSD), TIFF and, where the browser can, HEIC/HEIF.
 *
 *   sniffFormat(bytes)     → 'psd' | 'tiff' | 'bigtiff' | 'heic' | null   (by magic bytes, not file name)
 *   decodeAnyImage(blob)   → a canvas (usable with createImageBitmap / drawImage) or throws FreeEditError
 *   readPsdLayers(blob)    → [{ name, visible, opacity, left, top, width, height }]
 *
 * The decoders (ag-psd, MIT; utif, MIT) are loaded with import() only when such a
 * file shows up, so they are not part of the main bundle. HEIC is NOT decoded
 * by us: every HEIC decoder for the web is built on libheif (LGPL), which this
 * project does not ship. We use the browser's own decoder when it has one
 * (Safari) and otherwise say so.
 */
import { makeCanvas, FreeEditError } from './canvasOps.js';

const ascii = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);

/** Which special format are these bytes? (Only the first 12 bytes are read.) */
export function sniffFormat(bytes) {
  if (!bytes || bytes.length < 4) return null;
  if (ascii(bytes, 0, 4) === '8BPS') return 'psd';
  const le = bytes[0] === 0x49 && bytes[1] === 0x49; const be = bytes[0] === 0x4d && bytes[1] === 0x4d;
  if (le || be) {
    const magic = le ? bytes[2] | (bytes[3] << 8) : (bytes[2] << 8) | bytes[3];
    if (magic === 42) return 'tiff';
    if (magic === 43) return 'bigtiff';
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp' && HEIC_BRANDS.has(ascii(bytes, 8, 4))) return 'heic';
  return null;
}

export const SPECIAL_FORMAT_EXT = /\.(psd|psb|tiff?|heic|heif)$/i;

async function headBytes(blob, n = 16) {
  const slice = blob.slice(0, n);
  if (typeof slice.arrayBuffer === 'function') return new Uint8Array(await slice.arrayBuffer());
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(new Uint8Array(r.result)); r.onerror = () => reject(r.error); r.readAsArrayBuffer(slice); });
}
async function allBytes(blob) {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(new Uint8Array(r.result)); r.onerror = () => reject(r.error); r.readAsArrayBuffer(blob); });
}

function checkedPixels(data, width, height) {
  if (!(width > 0 && height > 0)) throw new FreeEditError('This file has no picture in it.', 'decode');
  if (width * height > 100e6) throw new FreeEditError('This picture is too large to open in the browser (over 100 megapixels).', 'too-large');
  return { data: Uint8ClampedArray.from(data.subarray(0, width * height * 4)), width, height };
}

/** `{data,width,height}` RGBA pixels on a new canvas. */
export function pixelsToNewCanvas(p) {
  const c = makeCanvas(p.width, p.height);
  const g = c.getContext('2d');
  const img = g.createImageData(p.width, p.height);
  img.data.set(p.data);
  g.putImageData(img, 0, 0);
  return c;
}

function assertSize(width, height) {
  if (width * height > 100e6) throw new FreeEditError('This picture is too large to open in the browser (over 100 megapixels).', 'too-large');
}

async function decodePsd(bytes) {
  // Header: height at byte 14, width at byte 18 (big-endian). Check before decoding so a huge claimed size cannot exhaust memory.
  if (bytes.length >= 22) { const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); assertSize(dv.getUint32(18), dv.getUint32(14)); }
  const { readPsd } = await import('ag-psd');
  let psd;
  try {
    psd = readPsd(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { skipLayerImageData: true, skipThumbnail: true, skipCompositeImageData: false, useImageData: true });
  } catch (err) {
    throw new FreeEditError(`This Photoshop file could not be read (${err?.message || 'unsupported'}).`, 'decode');
  }
  const img = psd.imageData;
  if (!img?.data) throw new FreeEditError('This Photoshop file has no flattened preview. In Photoshop, save it again with "Maximize Compatibility" on.', 'decode');
  return checkedPixels(img.data, img.width, img.height);
}

async function decodeTiff(bytes) {
  const mod = await import('utif');
  const UTIF = mod.default || mod;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let ifds;
  try { ifds = UTIF.decode(buf); } catch (err) { throw new FreeEditError(`This TIFF file could not be read (${err?.message || 'unsupported'}).`, 'decode'); }
  // The first page that is a real picture (skip thumbnails of 0 size).
  const page = ifds.find((p) => p.t256 && p.t257) || ifds[0];
  if (!page) throw new FreeEditError('This TIFF file has no picture in it.', 'decode');
  assertSize(Number(page.t256?.[0]) || 0, Number(page.t257?.[0]) || 0);
  try { UTIF.decodeImage(buf, page); } catch (err) { throw new FreeEditError(`This TIFF uses a format that cannot be opened here (${err?.message || 'unsupported compression'}).`, 'decode'); }
  const rgba = UTIF.toRGBA8(page);
  return checkedPixels(rgba, page.width, page.height);
}

async function decodeHeic(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob); } catch { /* this browser has no HEIC decoder */ }
  }
  throw new FreeEditError('This browser cannot open HEIC photos (only Safari can). Convert it to JPG first: on an iPhone choose Settings > Camera > Formats > Most Compatible, or export it as JPEG from Photos or Preview, then upload that.', 'heic-unsupported');
}

/**
 * Decode a PSD or TIFF to plain RGBA pixels (no canvas needed). Resolves
 * `{ kind, pixels }`; for HEIC the browser must decode, so use decodeAnyImage.
 */
export async function decodeToPixels(blob) {
  const kind = sniffFormat(await headBytes(blob));
  if (kind === 'psd') return { kind, pixels: await decodePsd(await allBytes(blob)) };
  if (kind === 'tiff') return { kind, pixels: await decodeTiff(await allBytes(blob)) };
  if (kind === 'bigtiff') throw new FreeEditError('BigTIFF files (over 4 GB) cannot be opened here.', 'decode');
  if (kind === 'heic') throw new FreeEditError('HEIC needs the browser decoder: use decodeAnyImage.', 'heic-unsupported');
  throw new FreeEditError('This file is not an image the browser can open. Try a JPG, PNG, WebP, TIFF or PSD.', 'unsupported-format');
}

/**
 * Decode PSD, TIFF or HEIC into something createImageBitmap/drawImage accepts
 * (a canvas, or an ImageBitmap for HEIC). Throws FreeEditError (code
 * 'unsupported-format') for anything else.
 */
export async function decodeAnyImage(blob) {
  const kind = sniffFormat(await headBytes(blob));
  if (kind === 'heic') return decodeHeic(blob);
  const { pixels } = await decodeToPixels(blob);
  return pixelsToNewCanvas(pixels);
}

/** Layer names and boxes of a PSD, without decoding any layer pixels. */
export async function readPsdLayers(blob) {
  const bytes = await allBytes(blob);
  if (sniffFormat(bytes) !== 'psd') throw new FreeEditError('That is not a Photoshop file.', 'decode');
  const { readPsd } = await import('ag-psd');
  const psd = readPsd(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true });
  const out = [];
  const walk = (list, depth) => (list || []).forEach((l) => {
    out.push({ name: l.name || '(unnamed)', visible: !l.hidden, opacity: l.opacity === undefined ? 1 : l.opacity, left: l.left || 0, top: l.top || 0, width: Math.max(0, (l.right || 0) - (l.left || 0)), height: Math.max(0, (l.bottom || 0) - (l.top || 0)), group: !!l.children, depth });
    if (l.children) walk(l.children, depth + 1);
  });
  walk(psd.children, 0);
  return out;
}
