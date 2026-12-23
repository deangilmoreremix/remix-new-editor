// src/lib/playback/gifStream.js
//
// Writes an animated GIF one frame at a time (gifenc, a palette per frame), so a long export never holds every RGBA frame in
// memory. `encodeGifBytes` (outreach) takes the whole frame list; this is the streaming form the final GIF export uses.

/**
 * @param {{ colors?: number }} [options]
 * @returns {Promise<{ add: (rgba: Uint8ClampedArray, width: number, height: number, delayMs: number) => void, finish: () => Uint8Array, frames: () => number }>}
 */
export async function createGifWriter({ colors = 256 } = {}) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const gif = GIFEncoder();
  const size = Math.max(2, Math.min(256, Math.round(colors) || 256));
  let n = 0;
  return {
    add(rgba, width, height, delayMs) {
      const palette = quantize(rgba, size);
      gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay: delayMs, ...(n === 0 ? { repeat: 0 } : {}) });
      n += 1;
    },
    finish() { gif.finish(); return gif.bytes(); },
    frames: () => n,
  };
}
