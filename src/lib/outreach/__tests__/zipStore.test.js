import { describe, it, expect } from 'vitest';
import { createZip, createZipBlob, ZIP_MAX_BYTES } from '../zipStore.js';

const now = new Date(2024, 0, 2, 3, 4, 6);
const bytes = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(new Uint8Array(r.result)); r.onerror = () => reject(r.error); r.readAsArrayBuffer(blob); });

describe('createZipBlob', () => {
  it('writes exactly the same zip as createZip, from Blobs, bytes and text', async () => {
    const a = new Uint8Array([1, 2, 3, 4, 5]);
    const b = new Uint8Array(70000).map((_, i) => i % 251);
    const expected = createZip([{ name: 'a.png', data: a }, { name: 'b.png', data: b }, { name: 'manifest.csv', data: 'x,y\n1,2\n' }], { now });
    const got = await createZipBlob([{ name: 'a.png', data: new Blob([a]) }, { name: 'b.png', data: b }, { name: 'manifest.csv', data: new Blob(['x,y\n1,2\n']) }], { now });
    expect(got.type).toBe('application/zip');
    expect(await bytes(got)).toEqual(expected);
  });

  it('makes names unique and handles an empty list', async () => {
    const z = await bytes(await createZipBlob([{ name: 'a.txt', data: 'one' }, { name: 'a.txt', data: 'two' }], { now }));
    expect(new TextDecoder().decode(z)).toContain('a (2).txt');
    expect((await bytes(await createZipBlob([], { now }))).length).toBe(22);
  });

  it('refuses a result over the 4 GB limit of this format instead of writing a broken zip', async () => {
    const huge = Object.create(Blob.prototype, { size: { value: ZIP_MAX_BYTES + 1 } });
    await expect(createZipBlob([{ name: 'big.png', data: huge }], { now })).rejects.toThrow(/4 GB/);
  });
});
