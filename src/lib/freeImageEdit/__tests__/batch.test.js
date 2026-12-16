import { describe, it, expect } from 'vitest';
import { crc32, buildZip, uniqueName } from '../batch.js';

describe('crc32', () => {
  it('matches the standard check value', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));
  it('empty input is 0', () => expect(crc32(new Uint8Array())).toBe(0));
});

describe('uniqueName', () => {
  it('keeps the first, numbers repeats, handles no extension', () => {
    const t = new Set();
    expect([uniqueName('a.jpg', t), uniqueName('a.jpg', t), uniqueName('a.jpg', t), uniqueName('b', t), uniqueName('b', t)]).toEqual(['a.jpg', 'a (2).jpg', 'a (3).jpg', 'b', 'b (2)']);
  });
});

describe('buildZip', () => {
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  it('writes a readable archive: local headers, central directory, end record', () => {
    const files = [{ name: 'a.txt', bytes: new TextEncoder().encode('hello') }, { name: 'dir/b.bin', bytes: new Uint8Array([1, 2, 3, 4, 5, 6]) }];
    const z = buildZip(files);
    expect(u32(z, 0)).toBe(0x04034b50);
    // end of central directory is the last 22 bytes
    const eocd = z.length - 22; expect(u32(z, eocd)).toBe(0x06054b50);
    expect(u16(z, eocd + 8)).toBe(2); expect(u16(z, eocd + 10)).toBe(2);
    const cdOffset = u32(z, eocd + 16); const cdSize = u32(z, eocd + 12); expect(cdOffset + cdSize).toBe(eocd);
    expect(u32(z, cdOffset)).toBe(0x02014b50);
    expect(u32(z, cdOffset + 16)).toBe(crc32(files[0].bytes));
    // the second entry's local header offset points at a real local header
    const second = cdOffset + 46 + 5; expect(u32(z, second)).toBe(0x02014b50);
    expect(u32(z, u32(z, second + 42))).toBe(0x04034b50);
  });
  it('an empty archive is just the end record', () => expect(buildZip([]).length).toBe(22));
});
