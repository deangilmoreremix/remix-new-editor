import { describe, it, expect } from 'vitest';
import { makeRasterMapper } from '../rasterMap.js';

describe('raster mapper', () => {
  const layer = { x: 200, y: 150, w: 100, h: 60, rotation: 0, flipX: false, flipY: false, crop: null };
  it('maps canvas <-> raster and round-trips with rotation, flips and a crop', () => {
    const cases = [layer, { ...layer, rotation: 37, flipX: true }, { ...layer, rotation: -90, flipY: true, crop: { x: 0.25, y: 0.1, w: 0.5, h: 0.8 } }];
    cases.forEach((l) => {
      const m = makeRasterMapper(l, 400, 240);
      const q = m.toRaster(210, 140);
      const back = m.toCanvas(q.x, q.y);
      expect(back.x).toBeCloseTo(210, 5); expect(back.y).toBeCloseTo(140, 5);
    });
  });
  it('the layer centre is the raster centre (or the crop centre)', () => {
    const m = makeRasterMapper(layer, 400, 240);
    expect(m.toRaster(200, 150)).toEqual({ x: 200, y: 120 });
    const c = makeRasterMapper({ ...layer, crop: { x: 0, y: 0, w: 0.5, h: 0.5 } }, 400, 240);
    expect(c.toRaster(200, 150).x).toBeCloseTo(100, 6);
    expect(c.scale).toBeCloseTo((400 * 0.5) / 100, 6);
  });
});
