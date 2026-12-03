import { describe, it, expect } from 'vitest';
import { parseCube, applyLut, lutFromFunction, sampleLut, LutError } from '../lut.js';
import { BUILTIN_LOOKS, LOOK_NAMES, getBuiltinLut } from '../looks.js';
import { runPixelTool, getFreeEngineTool, CUSTOM_LUT } from '../tools.js';

const img = (rgbs) => ({ width: rgbs.length, height: 1, data: Uint8ClampedArray.from(rgbs.flatMap(([r, g, b, a = 255]) => [r, g, b, a])) });
const gradient = () => { const px = []; for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) px.push([r, g, b, 200]); return img(px); };

/** A .cube file for an identity 3D LUT of a given size. */
function identityCube(size, extra = '') {
  const lines = [`LUT_3D_SIZE ${size}`, extra];
  for (let b = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1) lines.push(`${r / (size - 1)} ${g / (size - 1)} ${b / (size - 1)}`);
  return lines.join('\n');
}

describe('parseCube', () => {
  it('reads LUT_3D_SIZE, title, comments and data (red varies fastest)', () => {
    const lut = parseCube(`# made by a test\nTITLE "My look"\n\nLUT_3D_SIZE 2\n# a comment\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n`);
    expect(lut.kind).toBe('3d'); expect(lut.size).toBe(2); expect(lut.title).toBe('My look');
    expect(lut.table.length).toBe(24);
    expect([...lut.table.slice(3, 6)]).toEqual([1, 0, 0]);
    expect(lut.domainMin).toEqual([0, 0, 0]); expect(lut.domainMax).toEqual([1, 1, 1]);
  });
  it('reads a 1D LUT and CRLF line endings', () => {
    const lut = parseCube('LUT_1D_SIZE 3\r\n0 0 0\r\n0.5 0.5 0.5\r\n1 1 1\r\n');
    expect(lut.kind).toBe('1d'); expect(lut.size).toBe(3);
  });
  it('reads DOMAIN_MIN / DOMAIN_MAX', () => {
    const lut = parseCube(`DOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n${identityCube(2)}`);
    expect(lut.domainMax).toEqual([2, 2, 2]);
  });
  it('accepts a leading byte-order mark', () => expect(parseCube(String.fromCharCode(0xfeff) + identityCube(2)).size).toBe(2));
  it('rejects empty, wrong-count, non-numeric, missing-size and unsupported files with clear messages', () => {
    expect(() => parseCube('')).toThrow(LutError);
    expect(() => parseCube('   \n')).toThrow(/empty/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n1 1 1')).toThrow(/8 entries but the file has 2/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 x\n')).toThrow(/not a colour triple/);
    expect(() => parseCube('0 0 0\n1 1 1\n')).toThrow(/no LUT_1D_SIZE or LUT_3D_SIZE/);
    expect(() => parseCube('LUT_3D_SIZE 1\n0 0 0')).toThrow(/at least 2/);
    expect(() => parseCube('LUT_3D_SIZE 500\n')).toThrow(/too large/);
    expect(() => parseCube('LUT_1D_SIZE 2\nLUT_3D_SIZE 2\n')).toThrow(/both a 1D and a 3D/);
    expect(() => parseCube('LUT_2D_SIZE 4\n')).toThrow(/not supported/);
    expect(() => parseCube('DOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0\nLUT_1D_SIZE 2\n0 0 0\n1 1 1')).toThrow(/DOMAIN_MAX/);
    expect(() => parseCube('PNG\u0089garbage')).toThrow(LutError);
    expect(() => parseCube(null)).toThrow(LutError);
  });
});

describe('applyLut', () => {
  it('an identity 3D LUT is a no-op (within 1 level) and keeps alpha', () => {
    const src = gradient(); const out = applyLut(src, parseCube(identityCube(9)), 100);
    let worst = 0; for (let i = 0; i < src.data.length; i += 1) worst = Math.max(worst, Math.abs(src.data[i] - out.data[i]));
    expect(worst).toBeLessThanOrEqual(1);
    expect(out.data[3]).toBe(200);
  });
  it('an identity 1D LUT is a no-op (within 1 level)', () => {
    const lut = parseCube('LUT_1D_SIZE 5\n0 0 0\n0.25 0.25 0.25\n0.5 0.5 0.5\n0.75 0.75 0.75\n1 1 1');
    const src = gradient(); const out = applyLut(src, lut, 100);
    let worst = 0; for (let i = 0; i < src.data.length; i += 1) worst = Math.max(worst, Math.abs(src.data[i] - out.data[i]));
    expect(worst).toBeLessThanOrEqual(1);
  });
  it('known mapping: an invert LUT turns black into white', () => {
    const lut = lutFromFunction((r, g, b) => [1 - r, 1 - g, 1 - b], 3);
    const out = applyLut(img([[0, 0, 0], [255, 255, 255], [255, 0, 0]]), lut, 100);
    expect([...out.data]).toEqual([255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 255, 255]);
  });
  it('interpolates trilinearly between lattice points', () => {
    // red is halved, interpolated between the two corners
    const lut = lutFromFunction((r, g, b) => [r * 0.5, g, b], 2);
    expect(applyLut(img([[128, 128, 128]]), lut, 100).data[0]).toBe(64);
    expect(sampleLut(lut, 1, 1, 1)).toEqual([0.5, 1, 1]);
  });
  it('amount mixes the look with the original; 0 leaves the picture alone', () => {
    const lut = lutFromFunction((r, g, b) => [1 - r, 1 - g, 1 - b], 2);
    const src = img([[0, 0, 0]]);
    expect(applyLut(src, lut, 0).data[0]).toBe(0);
    expect(applyLut(src, lut, 50).data[0]).toBe(128); // 127.5 rounded by the clamped array
    expect(applyLut(src, lut, 100).data[0]).toBe(255);
  });
  it('DOMAIN_MAX 2 stretches the input range: 255 only reaches the middle of the table', () => {
    const lut = parseCube(`DOMAIN_MAX 2 2 2\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1`);
    expect(applyLut(img([[255, 255, 255]]), lut, 100).data[0]).toBe(128);
  });
});

describe('built-in looks', () => {
  it('there are 8 and each yields a valid 3D LUT', () => {
    expect(LOOK_NAMES).toEqual(['Teal & orange', 'Bleach bypass', 'Warm film', 'Cool matte', 'Faded black', 'High-contrast B&W', 'Cross-process', 'Sepia']);
    for (const name of LOOK_NAMES) {
      const lut = getBuiltinLut(name);
      expect(lut.kind).toBe('3d'); expect(lut.table.length).toBe(17 ** 3 * 3);
      for (const v of lut.table) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    }
  });
  it('each look changes a colourful picture, and B&W is neutral, Faded black lifts black', () => {
    const src = img([[200, 120, 60], [30, 60, 160], [10, 10, 10]]);
    for (const name of LOOK_NAMES) expect([...applyLut(src, getBuiltinLut(name), 100).data]).not.toEqual([...src.data]);
    const bw = applyLut(src, getBuiltinLut('High-contrast B&W'), 100).data;
    expect(Math.abs(bw[0] - bw[1])).toBeLessThanOrEqual(1); expect(Math.abs(bw[1] - bw[2])).toBeLessThanOrEqual(1);
    expect(applyLut(img([[0, 0, 0]]), getBuiltinLut('Faded black'), 100).data[0]).toBeGreaterThan(20);
  });
  it('the look functions are all pure functions of one colour', () => {
    for (const fn of Object.values(BUILTIN_LOOKS)) expect(fn(0.3, 0.5, 0.7)).toEqual(fn(0.3, 0.5, 0.7));
  });
});

describe('apply-lut registry tool', () => {
  const src = img([[200, 120, 60]]);
  it('is registered with a file control that only shows for the custom option', () => {
    const tool = getFreeEngineTool('apply-lut');
    expect(tool.kind).toBe('pixels');
    const file = tool.controls.find((c) => c.type === 'file');
    expect(file.key).toBe('lutText'); expect(file.showWhen).toEqual({ key: 'look', in: [CUSTOM_LUT] });
  });
  it('runs a built-in look, honours Strength, and runs a custom .cube text', () => {
    const full = runPixelTool('apply-lut', src, { look: 'Sepia', amount: 100 });
    const half = runPixelTool('apply-lut', src, { look: 'Sepia', amount: 50 });
    expect(full.data[0]).not.toBe(200); expect(half.data[0]).toBeGreaterThan(Math.min(full.data[0], 200) - 1);
    const custom = runPixelTool('apply-lut', src, { look: CUSTOM_LUT, lutText: identityCube(5), amount: 100 });
    expect(Math.abs(custom.data[0] - 200)).toBeLessThanOrEqual(1);
  });
  it('shows a clear error for a missing or bad custom file', () => {
    expect(() => runPixelTool('apply-lut', src, { look: CUSTOM_LUT })).toThrow(/Choose a .cube/);
    expect(() => runPixelTool('apply-lut', src, { look: CUSTOM_LUT, lutText: 'nope' })).toThrow(/\.cube/);
  });
});
