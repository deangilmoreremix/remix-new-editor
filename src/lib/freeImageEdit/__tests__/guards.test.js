import { describe, it, expect } from 'vitest';
import { createImage } from '../pixels.js';
import { dropShadow } from '../transforms.js';
import { readExif } from '../metadata.js';

describe('allocation guards', () => {
  it('refuses absurd picture sizes instead of allocating them', () => {
    expect(() => createImage(50000, 50000)).toThrow(/too large/);
    expect(() => createImage(NaN, 10)).toThrow();
    expect(createImage(4, 4).data.length).toBe(64);
  });

  it('caps drop-shadow padding so an extreme blur cannot exhaust memory', () => {
    const img = createImage(10, 10, [255, 0, 0, 255]);
    const out = dropShadow(img, { blur: 100000, offsetX: 0, offsetY: 0 });
    expect(out.width).toBeLessThanOrEqual(10 + 2 * 2 * 200);
  });

  it('skips the photo-info read for very large files', async () => {
    const big = { size: 60 * 1024 * 1024 };
    expect(await readExif(big)).toBeNull();
  });
});
