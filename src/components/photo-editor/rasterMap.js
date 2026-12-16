/** Maps between canvas coordinates and the pixels of a raster that is stretched over a layer. */
import { canvasToRasterPx, fromLocal } from './geometry.js';

/**
 * @param layer  the layer (x, y, w, h, rotation, flips, crop)
 * @param rw,rh  raster size in pixels
 * @param useCrop true for a photo's own pixels (the crop selects a part of them); false for masks,
 *               which always cover the whole layer box.
 */
export function makeRasterMapper(layer, rw, rh, useCrop = true) {
  const crop = useCrop ? layer.crop : null;
  return {
    /** raster px per canvas px (horizontal) */
    scale: (rw * (crop ? crop.w : 1)) / layer.w,
    toRaster(cx, cy) {
      const q = canvasToRasterPx(layer, cx, cy, 1, 1);
      const u = crop ? crop.x + q.x * crop.w : q.x; const v = crop ? crop.y + q.y * crop.h : q.y;
      return { x: u * rw, y: v * rh };
    },
    toCanvas(rx, ry) {
      let u = rx / rw; let v = ry / rh;
      if (crop) { u = (u - crop.x) / crop.w; v = (v - crop.y) / crop.h; }
      let lx = (u - 0.5) * layer.w; let ly = (v - 0.5) * layer.h;
      if (layer.flipX) lx = -lx;
      if (layer.flipY) ly = -ly;
      return fromLocal(layer, lx, ly);
    },
  };
}
