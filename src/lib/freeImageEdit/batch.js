/**
 * Free image editing — batch processing: run one tool over many pictures and
 * bundle the results into a ZIP, all on the device. The ZIP is "stored"
 * (no extra compression): pictures are already compressed, so it would not
 * help, and it keeps this dependency-free.
 */
import { runFreeEdit, FreeEditError } from './index.js';
import { extForType } from './exportImage.js';

let crcTable = null;
export function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/** Build a ZIP file (stored entries) from `[{ name, bytes: Uint8Array }]`. Returns a Uint8Array. */
export function buildZip(entries, date = new Date()) {
  const enc = new TextEncoder();
  const { time, day } = dosDateTime(date);
  const chunks = []; const central = []; let offset = 0;
  const u16 = (v) => new Uint8Array([v & 255, (v >> 8) & 255]);
  const u32 = (v) => new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
  const push = (arr, ...parts) => parts.forEach((p) => arr.push(p));
  for (const e of entries) {
    const name = enc.encode(e.name); const crc = crc32(e.bytes); const size = e.bytes.length;
    const local = [];
    push(local, u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(time), u16(day), u32(crc), u32(size), u32(size), u16(name.length), u16(0), name);
    chunks.push(...local, e.bytes);
    push(central, u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(time), u16(day), u32(crc), u32(size), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name);
    offset += 30 + name.length + size;
  }
  const centralSize = central.reduce((a, c) => a + c.length, 0);
  const end = []; push(end, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(centralSize), u32(offset), u16(0));
  const all = [...chunks, ...central, ...end];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0; for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

/** Make file names unique inside the ZIP ("a.jpg", "a (2).jpg"). */
export function uniqueName(name, taken) {
  if (!taken.has(name)) { taken.add(name); return name; }
  const dot = name.lastIndexOf('.'); const base = dot > 0 ? name.slice(0, dot) : name; const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i += 1) { const candidate = `${base} (${i})${ext}`; if (!taken.has(candidate)) { taken.add(candidate); return candidate; } }
}

/**
 * Run `slug` over every source. Each source is `{ name, url }` (blob:, data: or https: URL).
 * A failure on one picture does not stop the others.
 * @returns {Promise<{ results: Array<{name, ok, blob?, type?, error?}>, zip: Blob|null }>}
 */
export async function runBatch({ sources, slug, values = {}, onProgress, signal } = {}) {
  if (!Array.isArray(sources) || !sources.length) throw new FreeEditError('Add at least one picture.', 'no-source');
  const results = []; const entries = []; const taken = new Set();
  for (let i = 0; i < sources.length; i += 1) {
    if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
    const s = sources[i];
    onProgress?.({ index: i, total: sources.length, name: s.name, progress: i / sources.length, message: `Picture ${i + 1} of ${sources.length}: ${s.name}` });
    try {
      const out = await runFreeEdit(slug, { sourceUrl: s.url, values, signal });
      const base = String(s.name || `image-${i + 1}`).replace(/\.[^.]+$/, '');
      const name = uniqueName(`${base}.${extForType(out.type)}`, taken);
      entries.push({ name, bytes: new Uint8Array(await out.blob.arrayBuffer()) });
      results.push({ name, ok: true, blob: out.blob, type: out.type, width: out.width, height: out.height, note: out.note || '' });
      URL.revokeObjectURL(out.url);
    } catch (err) {
      if (err?.code === 'cancelled') throw err;
      results.push({ name: s.name, ok: false, error: err?.message || 'Failed' });
    }
  }
  onProgress?.({ index: sources.length, total: sources.length, progress: 1, message: 'Done' });
  return { results, zip: entries.length ? new Blob([buildZip(entries)], { type: 'application/zip' }) : null };
}
