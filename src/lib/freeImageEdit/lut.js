/**
 * Free image editing — colour LUTs (".cube" files). Pure functions: safe in a
 * Worker and in tests.
 *
 * parseCube(text)  → { kind: '1d'|'3d', size, table: Float32Array, domainMin, domainMax, title }
 * applyLut(img, lut, amount)  → new picture (trilinear for 3D, linear for 1D)
 *
 * Table layout follows the Adobe/Resolve .cube spec: RGB triples, red varies
 * fastest, then green, then blue (3D); one triple per step (1D).
 */

export class LutError extends Error {
  constructor(message) { super(message); this.name = 'LutError'; this.code = 'lut'; }
}

const MAX_3D = 129;
const MAX_1D = 65536;

/** Parse a .cube LUT. Throws LutError with a message safe to show to the user. */
export function parseCube(text) {
  if (typeof text !== 'string' || !text.trim()) throw new LutError('The LUT file is empty.');
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n|\r|\n/);
  let title = ''; let size1 = 0; let size3 = 0;
  let domainMin = [0, 0, 0]; let domainMax = [1, 1, 1];
  const nums = []; let sawKeyword = false;
  const triple = (parts, what, no) => {
    const v = parts.slice(1).map(Number);
    if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) throw new LutError(`${what} on line ${no} needs three numbers.`);
    return v;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;
    const parts = raw.split(/\s+/);
    const key = parts[0].toUpperCase();
    if (/^[A-Z_0-9]+$/.test(key) && /[A-Z]/.test(key) && Number.isNaN(Number(parts[0]))) {
      sawKeyword = true;
      if (key === 'TITLE') { title = raw.slice(5).trim().replace(/^"|"$/g, ''); continue; }
      if (key === 'DOMAIN_MIN') { domainMin = triple(parts, 'DOMAIN_MIN', i + 1); continue; }
      if (key === 'DOMAIN_MAX') { domainMax = triple(parts, 'DOMAIN_MAX', i + 1); continue; }
      if (key === 'LUT_1D_SIZE' || key === 'LUT_3D_SIZE') {
        const sz = Number(parts[1]);
        if (!Number.isInteger(sz) || sz < 2) throw new LutError(`${key} must be a whole number of at least 2.`);
        if (key === 'LUT_1D_SIZE') size1 = sz; else size3 = sz;
        continue;
      }
      if (key === 'LUT_1D_INPUT_RANGE' || key === 'LUT_3D_INPUT_RANGE') {
        const lo = Number(parts[1]); const hi = Number(parts[2]);
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new LutError(`${key} needs two numbers.`);
        domainMin = [lo, lo, lo]; domainMax = [hi, hi, hi];
        continue;
      }
      if (key === 'LUT_2D_SIZE' || key === 'LUT_IN_VIDEO_RANGE' || key === 'LUT_OUT_VIDEO_RANGE') throw new LutError(`This LUT uses ${key}, which is not supported. Use a 1D or 3D .cube file.`);
      throw new LutError(`Unknown line "${raw.slice(0, 40)}" in the LUT file (line ${i + 1}). Is this a .cube file?`);
    }
    const v = parts.map(Number);
    if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) throw new LutError(`Line ${i + 1} is not a colour triple ("${raw.slice(0, 40)}"). Is this a .cube file?`);
    nums.push(v[0], v[1], v[2]);
  }
  if (!sawKeyword && !nums.length) throw new LutError('This does not look like a .cube LUT file.');
  if (size1 && size3) throw new LutError('This LUT has both a 1D and a 3D table, which is not supported.');
  if (!size1 && !size3) throw new LutError('The LUT file has no LUT_1D_SIZE or LUT_3D_SIZE line.');
  const kind = size3 ? '3d' : '1d';
  const size = size3 || size1;
  if (kind === '3d' && size > MAX_3D) throw new LutError(`A ${size}-point 3D LUT is too large (the limit is ${MAX_3D}).`);
  if (kind === '1d' && size > MAX_1D) throw new LutError(`A ${size}-point 1D LUT is too large (the limit is ${MAX_1D}).`);
  const expected = kind === '3d' ? size * size * size : size;
  if (nums.length / 3 !== expected) throw new LutError(`The LUT says it has ${expected} entries but the file has ${Math.floor(nums.length / 3)}.`);
  for (let c = 0; c < 3; c += 1) if (!(domainMax[c] > domainMin[c])) throw new LutError('DOMAIN_MAX must be larger than DOMAIN_MIN.');
  return { kind, size, table: Float32Array.from(nums), domainMin, domainMax, title };
}

/** Build a 3D LUT object from a function (r,g,b in 0..1) -> [r,g,b]. */
export function lutFromFunction(fn, size = 17, title = '') {
  const table = new Float32Array(size * size * size * 3);
  let p = 0;
  for (let b = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1) {
    const o = fn(r / (size - 1), g / (size - 1), b / (size - 1));
    table[p] = o[0]; table[p + 1] = o[1]; table[p + 2] = o[2]; p += 3;
  }
  return { kind: '3d', size, table, domainMin: [0, 0, 0], domainMax: [1, 1, 1], title };
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Colour for one input (0..1 per channel), already clamped. Exposed for tests. */
export function sampleLut(lut, r, g, b) {
  const { size, table, domainMin: lo, domainMax: hi } = lut;
  const t = [clamp01((r - lo[0]) / (hi[0] - lo[0])), clamp01((g - lo[1]) / (hi[1] - lo[1])), clamp01((b - lo[2]) / (hi[2] - lo[2]))];
  const out = [0, 0, 0];
  if (lut.kind === '1d') {
    for (let c = 0; c < 3; c += 1) {
      const f = t[c] * (size - 1); const i0 = Math.min(size - 2, Math.floor(f)); const w = f - i0;
      out[c] = table[i0 * 3 + c] * (1 - w) + table[(i0 + 1) * 3 + c] * w;
    }
    return out;
  }
  const fr = t[0] * (size - 1); const fg = t[1] * (size - 1); const fb = t[2] * (size - 1);
  const r0 = Math.min(size - 2, Math.floor(fr)); const g0 = Math.min(size - 2, Math.floor(fg)); const b0 = Math.min(size - 2, Math.floor(fb));
  const dr = fr - r0; const dg = fg - g0; const db = fb - b0;
  const s1 = size; const s2 = size * size;
  const base = (b0 * s2 + g0 * s1 + r0) * 3;
  for (let c = 0; c < 3; c += 1) {
    const at = (ir, ig, ib) => table[base + (ib * s2 + ig * s1 + ir) * 3 + c];
    const c00 = at(0, 0, 0) * (1 - dr) + at(1, 0, 0) * dr;
    const c10 = at(0, 1, 0) * (1 - dr) + at(1, 1, 0) * dr;
    const c01 = at(0, 0, 1) * (1 - dr) + at(1, 0, 1) * dr;
    const c11 = at(0, 1, 1) * (1 - dr) + at(1, 1, 1) * dr;
    out[c] = (c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db;
  }
  return out;
}

/** Apply a LUT to a `{data,width,height}` picture. `amount` is 0..100 (how much of the look to mix in). Alpha is kept. */
export function applyLut(img, lut, amount = 100) {
  const mix = Math.min(1, Math.max(0, Number(amount) / 100));
  const out = new Uint8ClampedArray(img.data.length);
  const { data } = img;
  if (mix === 0) { out.set(data); return { data: out, width: img.width, height: img.height }; }
  const { size, table, domainMin: lo, domainMax: hi } = lut;
  const sc = [(size - 1) / (hi[0] - lo[0]), (size - 1) / (hi[1] - lo[1]), (size - 1) / (hi[2] - lo[2])];
  const is3 = lut.kind === '3d'; const s1 = size; const s2 = size * size; const top = size - 2;
  for (let i = 0; i < data.length; i += 4) {
    let fr = (data[i] / 255 - lo[0]) * sc[0]; let fg = (data[i + 1] / 255 - lo[1]) * sc[1]; let fb = (data[i + 2] / 255 - lo[2]) * sc[2];
    fr = fr < 0 ? 0 : fr > size - 1 ? size - 1 : fr; fg = fg < 0 ? 0 : fg > size - 1 ? size - 1 : fg; fb = fb < 0 ? 0 : fb > size - 1 ? size - 1 : fb;
    let r2; let g2; let b2;
    if (is3) {
      const r0 = fr > top ? top : fr | 0; const g0 = fg > top ? top : fg | 0; const b0 = fb > top ? top : fb | 0;
      const dr = fr - r0; const dg = fg - g0; const db = fb - b0;
      const o = (b0 * s2 + g0 * s1 + r0) * 3;
      const o1 = o + 3; const o2 = o + s1 * 3; const o3 = o2 + 3; const o4 = o + s2 * 3; const o5 = o4 + 3; const o6 = o4 + s1 * 3; const o7 = o6 + 3;
      const res = [0, 0, 0];
      for (let c = 0; c < 3; c += 1) {
        const c00 = table[o + c] * (1 - dr) + table[o1 + c] * dr;
        const c10 = table[o2 + c] * (1 - dr) + table[o3 + c] * dr;
        const c01 = table[o4 + c] * (1 - dr) + table[o5 + c] * dr;
        const c11 = table[o6 + c] * (1 - dr) + table[o7 + c] * dr;
        res[c] = (c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db;
      }
      [r2, g2, b2] = res;
    } else {
      const i0r = fr > top ? top : fr | 0; const i0g = fg > top ? top : fg | 0; const i0b = fb > top ? top : fb | 0;
      r2 = table[i0r * 3] * (1 - (fr - i0r)) + table[(i0r + 1) * 3] * (fr - i0r);
      g2 = table[i0g * 3 + 1] * (1 - (fg - i0g)) + table[(i0g + 1) * 3 + 1] * (fg - i0g);
      b2 = table[i0b * 3 + 2] * (1 - (fb - i0b)) + table[(i0b + 1) * 3 + 2] * (fb - i0b);
    }
    const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
    out[i] = r + (r2 * 255 - r) * mix; out[i + 1] = g + (g2 * 255 - g) * mix; out[i + 2] = b + (b2 * 255 - b) * mix; out[i + 3] = data[i + 3];
  }
  return { data: out, width: img.width, height: img.height };
}
