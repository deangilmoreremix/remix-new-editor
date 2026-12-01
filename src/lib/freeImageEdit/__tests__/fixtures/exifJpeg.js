/**
 * Test fixtures: hand-built EXIF APP1 segments, and minimal PSD / TIFF files.
 * Only used by tests (and by the manual browser checks).
 */
const enc = new TextEncoder();

function ascii(s) { return [...enc.encode(`${s}\0`)]; }
const u16 = (v) => [(v >> 8) & 255, v & 255];
const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

/**
 * A big-endian TIFF block with IFD0 (Make, Model, DateTime, optional GPS pointer) and a GPS IFD.
 * Returns the bytes after the "Exif\0\0" marker.
 */
export function buildTiffExif({ make = 'TestCam', model = 'TC-1', date = '2023:07:04 12:30:00', gps = { lat: 48.8584, lon: 2.2945 } } = {}) {
  const entries = []; // { tag, type, count, data: bytes (already padded or inline) }
  const extra = []; // out-of-line data blocks, appended after the IFDs
  const deg = (v) => { const d = Math.floor(Math.abs(v)); const m = Math.floor((Math.abs(v) - d) * 60); const s = Math.round(((Math.abs(v) - d) * 60 - m) * 60 * 100); return [[d, 1], [m, 1], [s, 100]]; };
  const rationals = (arr) => arr.flatMap(([n, d]) => [...u32(n), ...u32(d)]);

  // Layout: header(8) + IFD0 + GPS IFD + data area. Offsets are computed in two passes.
  const ifd0Items = [
    { tag: 0x010f, type: 2, value: ascii(make) },
    { tag: 0x0110, type: 2, value: ascii(model) },
    { tag: 0x0132, type: 2, value: ascii(date) },
  ];
  if (gps) ifd0Items.push({ tag: 0x8825, type: 4, count: 1, pointer: 'gps' });
  const gpsItems = gps ? [
    { tag: 1, type: 2, value: ascii(gps.lat >= 0 ? 'N' : 'S') },
    { tag: 2, type: 5, count: 3, value: rationals(deg(gps.lat)) },
    { tag: 3, type: 2, value: ascii(gps.lon >= 0 ? 'E' : 'W') },
    { tag: 4, type: 5, count: 3, value: rationals(deg(gps.lon)) },
  ] : [];
  const ifdSize = (items) => 2 + items.length * 12 + 4;
  const ifd0Off = 8; const gpsOff = ifd0Off + ifdSize(ifd0Items);
  let dataOff = gpsOff + (gps ? ifdSize(gpsItems) : 0);
  const emit = (items) => {
    const out = [...u16(items.length)];
    for (const it of items) {
      out.push(...u16(it.tag), ...u16(it.type));
      if (it.pointer) { out.push(...u32(1), ...u32(gpsOff)); continue; }
      const count = it.count || it.value.length;
      out.push(...u32(count));
      if (it.value.length <= 4) { out.push(...it.value, ...new Array(4 - it.value.length).fill(0)); } else { out.push(...u32(dataOff)); extra.push(...it.value); dataOff += it.value.length; }
    }
    out.push(...u32(0));
    return out;
  };
  const ifd0 = emit(ifd0Items);
  const gpsIfd = gps ? emit(gpsItems) : [];
  void entries;
  return Uint8Array.from([0x4d, 0x4d, 0, 42, ...u32(ifd0Off), ...ifd0, ...gpsIfd, ...extra]);
}

/** An APP1 segment (marker + length + "Exif\0\0" + TIFF). */
export function buildExifSegment(opts) {
  const tiff = buildTiffExif(opts);
  const body = [...enc.encode('Exif'), 0, 0, ...tiff];
  const len = body.length + 2;
  return Uint8Array.from([0xff, 0xe1, (len >> 8) & 255, len & 255, ...body]);
}

/** Insert an EXIF APP1 right after SOI of a real JPEG. */
export function injectExif(jpeg, opts) {
  const seg = buildExifSegment(opts);
  const out = new Uint8Array(jpeg.length + seg.length);
  out.set(jpeg.subarray(0, 2), 0); out.set(seg, 2); out.set(jpeg.subarray(2), 2 + seg.length);
  return out;
}

/** A tiny JPEG-shaped file made only of markers: enough for exifr, not a decodable picture. */
export function markerOnlyJpeg(opts) {
  return injectExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), opts);
}

const be16 = (v) => [(v >> 8) & 255, v & 255];
const be32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

/** A minimal valid 8-bit RGB PSD with a raw-data composite image (and no layers). */
export function buildPsd(width, height, rgba) {
  const out = [];
  out.push(...enc.encode('8BPS'), ...be16(1), 0, 0, 0, 0, 0, 0, ...be16(3), ...be32(height), ...be32(width), ...be16(8), ...be16(3));
  out.push(...be32(0)); // colour mode data
  out.push(...be32(0)); // image resources
  out.push(...be32(0)); // layer and mask info
  out.push(...be16(0)); // raw image data
  for (let c = 0; c < 3; c += 1) for (let i = 0; i < width * height; i += 1) out.push(rgba[i * 4 + c]);
  return Uint8Array.from(out);
}
