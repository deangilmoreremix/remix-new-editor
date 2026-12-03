/**
 * Free image editing — photo metadata: read EXIF (exifr, MIT), show a readable
 * summary, and make a clean copy with none of it. Everything runs on the device.
 *
 * Removing works by decoding the picture and saving the pixels again through a
 * canvas: a canvas export carries no EXIF, GPS, XMP or IPTC.
 */
import { blobToBitmap, makeCanvas, canvasToBlob, FreeEditError } from './canvasOps.js';
import { describeSavings } from './exportImage.js';

/** Read a Blob/File/ArrayBuffer/Uint8Array into a Uint8Array. */
export async function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input.arrayBuffer === 'function') return new Uint8Array(await input.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(input);
  });
}

/** Raw tags (merged) from a picture's bytes, or null when it has none / is not readable. */
export async function readExif(input) {
  try {
    if (typeof input?.size === 'number' && input.size > 50 * 1024 * 1024) return null; // very large files: skip the info panel rather than read them whole
    const mod = await import('exifr');
    const parse = mod.parse || mod.default?.parse;
    const tags = await parse(await toBytes(input), { tiff: true, ifd0: true, exif: true, gps: true, xmp: true, iptc: true, icc: false, interop: false, mergeOutput: true, translateKeys: true, translateValues: true, reviveValues: true });
    return tags && Object.keys(tags).length ? tags : null;
  } catch {
    return null;
  }
}

const has = (t, ...keys) => keys.some((k) => t[k] !== undefined && t[k] !== null && t[k] !== '');
const text = (v) => (v instanceof Date ? v.toISOString().replace('T', ' ').slice(0, 19) : Array.isArray(v) ? v.join(', ') : String(v));

/** The kinds of private/identifying information found in the tags, in a stable order. */
export function metadataCategories(tags) {
  if (!tags) return [];
  const t = tags;
  const out = [];
  if (has(t, 'latitude', 'longitude', 'GPSLatitude', 'GPSLongitude') || Object.keys(t).some((k) => /^GPS/.test(k))) out.push('GPS location');
  if (has(t, 'Make', 'Model')) out.push('camera model');
  if (has(t, 'LensModel', 'LensMake', 'Lens')) out.push('lens');
  if (has(t, 'DateTimeOriginal', 'CreateDate', 'DateTimeDigitized', 'ModifyDate', 'DateCreated')) out.push('date');
  if (has(t, 'Software', 'CreatorTool')) out.push('software');
  if (has(t, 'Artist', 'Copyright', 'creator', 'Creator', 'rights', 'By-line', 'OwnerName', 'CameraOwnerName')) out.push('author and copyright');
  if (has(t, 'ISO', 'FNumber', 'ExposureTime', 'FocalLength')) out.push('exposure settings');
  if (has(t, 'ImageDescription', 'UserComment', 'description', 'title', 'Caption-Abstract', 'Keywords', 'subject')) out.push('description and keywords');
  return out;
}

const fmtNum = (n, d = 1) => (Number.isInteger(n) ? String(n) : n.toFixed(d));

/**
 * A short, readable summary of the tags: `{ fields: [{label, value}], categories, hasGps }`.
 * `fields` only lists what is present, so an empty list means "no metadata found".
 */
export function summarizeMetadata(tags) {
  const fields = [];
  const categories = metadataCategories(tags);
  if (!tags) return { fields, categories, hasGps: false };
  const t = tags;
  const add = (label, value) => { if (value !== undefined && value !== null && value !== '') fields.push({ label, value: String(value) }); };
  const cam = [t.Make, t.Model].filter(Boolean).map(String);
  add('Camera', cam.length === 2 && cam[1].toLowerCase().startsWith(cam[0].toLowerCase()) ? cam[1] : cam.join(' '));
  add('Lens', t.LensModel);
  const when = t.DateTimeOriginal || t.CreateDate || t.ModifyDate;
  if (when) add('Taken', text(when));
  const lat = Number(t.latitude ?? NaN); const lon = Number(t.longitude ?? NaN);
  if (Number.isFinite(lat) && Number.isFinite(lon)) add('GPS location', `${lat.toFixed(5)}, ${lon.toFixed(5)}`);
  else if (categories.includes('GPS location')) add('GPS location', 'present');
  const shot = [];
  if (t.FNumber) shot.push(`f/${fmtNum(Number(t.FNumber))}`);
  if (t.ExposureTime) shot.push(Number(t.ExposureTime) < 1 ? `1/${Math.round(1 / Number(t.ExposureTime))} s` : `${t.ExposureTime} s`);
  if (t.ISO) shot.push(`ISO ${t.ISO}`);
  if (t.FocalLength) shot.push(`${fmtNum(Number(t.FocalLength))} mm`);
  add('Exposure', shot.join(' · '));
  add('Software', t.Software || t.CreatorTool);
  add('Author', t.Artist || t.creator || t.Creator);
  add('Copyright', t.Copyright || t.rights);
  add('Description', t.ImageDescription);
  if (t.ExifImageWidth && t.ExifImageHeight) add('Size in file', `${t.ExifImageWidth} × ${t.ExifImageHeight}`);
  if (t.Orientation && String(t.Orientation) !== 'Horizontal (normal)' && t.Orientation !== 1) add('Orientation', text(t.Orientation));
  return { fields, categories, hasGps: categories.includes('GPS location') };
}

/** "Removed GPS location, camera model, date" — what was in `before` and is gone from `after`. */
export function describeRemoved(before, after) {
  const was = metadataCategories(before);
  if (!was.length) return 'No location, camera or date information was found in this picture.';
  const still = new Set(metadataCategories(after));
  const gone = was.filter((c) => !still.has(c));
  const left = was.filter((c) => still.has(c));
  const parts = [];
  if (gone.length) parts.push(`Removed ${gone.join(', ')}`);
  if (left.length) parts.push(`Could not remove ${left.join(', ')}`);
  return parts.join('. ');
}

const TYPE_FOR_FORMAT = { JPEG: 'image/jpeg', PNG: 'image/png', WebP: 'image/webp' };

/**
 * Save a clean copy of `source` (a Blob). Resolves `{ blob, width, height, type, note, removed: {...} }`.
 * @param {{format?: string, quality?: number}} opts format: 'Same as original' | JPEG | PNG | WebP
 */
export async function removeMetadataBlob(source, { format = 'Same as original', quality = 92 } = {}) {
  const before = await readExif(source);
  const bitmap = await blobToBitmap(source);
  let type = TYPE_FOR_FORMAT[format];
  if (!type) type = /jpe?g/i.test(source.type) ? 'image/jpeg' : /webp/i.test(source.type) ? 'image/webp' : 'image/png';
  const canvas = makeCanvas(bitmap.width, bitmap.height);
  const g = canvas.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, bitmap.width, bitmap.height); }
  g.drawImage(bitmap, 0, 0);
  const { width, height } = bitmap;
  bitmap.close?.();
  const blob = await canvasToBlob(canvas, type, Math.min(100, Math.max(1, Number(quality) || 92)) / 100);
  if (blob.type && blob.type !== type) throw new FreeEditError('Your browser could not save that file type. Try JPEG or PNG.', 'encode');
  const after = await readExif(blob);
  const removedText = describeRemoved(before, after);
  const note = `${removedText.replace(/\.$/, '')}. ${describeSavings(source.size, blob.size)}.`;
  return { blob, width, height, type, note, removed: { before: summarizeMetadata(before), after: summarizeMetadata(after), text: removedText } };
}
