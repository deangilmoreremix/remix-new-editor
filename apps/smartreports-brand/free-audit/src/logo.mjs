// The agency logo for report covers. A person chooses a picture in their browser; it is treated as untrusted. The real type is read from the bytes (never the file
// name or the Content-Type), only PNG, JPEG and WebP are accepted (SVG and GIF are refused: SVG can carry script, GIF can animate), a file with extra bytes after the
// end of the image (a polyglot) is refused, and what is kept is a fresh, small PNG or JPEG that sharp re-encodes from the pixels, so no metadata, profile or hidden
// data from the original survives. Nothing here talks to the network.
import sharp from 'sharp';

export const LOGO_MAX_BYTES = 300 * 1024; // the file as sent
export const LOGO_MAX_SIDE = 4000; // pixels, either way
export const LOGO_MIN_SIDE = 16;
export const LOGO_MAX_PIXELS = 16_000_000;
export const LOGO_BOX = { width: 600, height: 240 }; // the largest the kept picture is (it is only shrunk, never enlarged)
const KEPT_MAX_BYTES = 200 * 1024;

export class LogoRefusal extends Error {
  constructor(message, code = 'BAD_LOGO') { super(message); this.code = code; }
}

/** The kind of image these bytes really are, from their first bytes: 'png', 'jpeg', 'webp', or null (including SVG, GIF and anything else). */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** True when the file carries something after the image proper: a PNG that does not end at IEND, a JPEG that does not end at its end marker, a WebP whose RIFF size is not the file. */
function hasTrailingData(buf, kind) {
  if (kind === 'png') {
    const tail = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]); // IEND chunk and its CRC
    return buf.length < 8 || !buf.subarray(buf.length - 8).equals(tail);
  }
  if (kind === 'jpeg') return !(buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9);
  return buf.readUInt32LE(4) + 8 !== buf.length; // webp
}

/** Markup or script-like text anywhere in the file: not something a real logo contains. Checked in addition to re-encoding, so a polyglot is refused rather than quietly cleaned. */
const MARKUP = /<\s*(svg|script|html|iframe|object|embed|\?php)|javascript:|<!doctype/i;

/**
 * Checks and re-encodes an uploaded picture. Resolves { buf, type, width, height } (type is 'image/png' or 'image/jpeg') or throws LogoRefusal with a message a person can read.
 */
export async function processLogo(input) {
  const raw = Buffer.isBuffer(input) ? input : null;
  if (!raw || !raw.length) throw new LogoRefusal('Choose a picture file first.');
  if (raw.length > LOGO_MAX_BYTES) throw new LogoRefusal(`That file is too large. Use a logo under ${Math.round(LOGO_MAX_BYTES / 1024)} KB.`, 'TOO_LARGE');
  const head = raw.toString('latin1', 0, 512).trimStart().toLowerCase();
  if (head.startsWith('<svg') || head.startsWith('<?xml') || head.startsWith('<!doctype')) throw new LogoRefusal('SVG files are not accepted. Save the logo as a PNG, JPEG or WebP picture.', 'UNSUPPORTED');
  if (raw.toString('latin1', 0, 3) === 'GIF') throw new LogoRefusal('GIF files are not accepted. Save the logo as a PNG, JPEG or WebP picture.', 'UNSUPPORTED');
  const kind = sniffImage(raw);
  if (!kind) throw new LogoRefusal('That is not a PNG, JPEG or WebP picture.', 'UNSUPPORTED');
  if (hasTrailingData(raw, kind)) throw new LogoRefusal('That picture file is damaged or has extra data attached, so it was not used. Export it again as a plain PNG, JPEG or WebP.', 'BAD_LOGO');
  if (MARKUP.test(raw.toString('latin1'))) throw new LogoRefusal('That file contains markup or script text, so it was not used. Export the logo again as a plain picture.', 'BAD_LOGO');
  try {
    const img = sharp(raw, { limitInputPixels: LOGO_MAX_PIXELS, failOn: 'error' });
    const meta = await img.metadata();
    if ((meta.pages || 1) > 1) throw new LogoRefusal('Animated pictures are not accepted. Use a still PNG, JPEG or WebP.', 'UNSUPPORTED');
    const w = meta.width || 0; const h = meta.height || 0;
    if (w < LOGO_MIN_SIDE || h < LOGO_MIN_SIDE) throw new LogoRefusal(`That picture is too small. Use a logo at least ${LOGO_MIN_SIDE} pixels each way.`, 'BAD_LOGO');
    if (w > LOGO_MAX_SIDE || h > LOGO_MAX_SIDE) throw new LogoRefusal(`That picture is too large (${w} by ${h}). Use one no bigger than ${LOGO_MAX_SIDE} pixels each way.`, 'TOO_LARGE');
    // Straighten by the orientation tag first (sharp drops the tag with the rest of the metadata), then shrink to fit, never enlarge.
    const base = () => sharp(raw, { limitInputPixels: LOGO_MAX_PIXELS, failOn: 'error' }).rotate().resize({ width: LOGO_BOX.width, height: LOGO_BOX.height, fit: 'inside', withoutEnlargement: true });
    const usesAlpha = Boolean(meta.hasAlpha);
    let out;
    if (usesAlpha || kind === 'png') out = await base().png({ compressionLevel: 9, palette: true }).toBuffer({ resolveWithObject: true });
    else out = await base().jpeg({ quality: 88, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    if (out.data.length > KEPT_MAX_BYTES) {
      out = await base().flatten({ background: '#ffffff' }).jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      if (out.data.length > KEPT_MAX_BYTES) throw new LogoRefusal('That picture is too detailed to keep small. Use a simpler logo.', 'TOO_LARGE');
    }
    const type = sniffImage(out.data) === 'jpeg' ? 'image/jpeg' : 'image/png';
    return { buf: out.data, type, width: out.info.width, height: out.info.height };
  } catch (e) {
    if (e instanceof LogoRefusal) throw e;
    throw new LogoRefusal('That picture could not be read. Export it again as a PNG, JPEG or WebP.', 'BAD_LOGO');
  }
}

/** What the report builders accept: a Buffer of a real PNG or JPEG with its size, else null. Used so a bad value from anywhere can never reach a file. */
export function cleanLogo(x) {
  if (!x || typeof x !== 'object' || !Buffer.isBuffer(x.buf)) return null;
  const kind = sniffImage(x.buf);
  if (kind !== 'png' && kind !== 'jpeg') return null;
  if (x.buf.length > KEPT_MAX_BYTES) return null;
  const width = Number(x.width); const height = Number(x.height);
  if (!(width >= 1 && height >= 1 && width <= LOGO_BOX.width && height <= LOGO_BOX.height)) return null;
  return { buf: x.buf, type: kind === 'png' ? 'image/png' : 'image/jpeg', ext: kind === 'png' ? 'png' : 'jpeg', width: Math.round(width), height: Math.round(height) };
}

/** The picture drawn to fit a box (width and height in any one unit), keeping its shape. */
export function fitLogo(logo, maxW, maxH) {
  const s = Math.min(maxW / logo.width, maxH / logo.height);
  return { w: logo.width * s, h: logo.height * s };
}
