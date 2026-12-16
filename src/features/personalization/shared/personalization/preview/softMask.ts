import type React from 'react'
/**
 * The feathered ("soft masked") picture edge, drawn in a form the in-browser exporter can draw.
 *
 * `@remotion/web-renderer` ignores a radial-gradient `mask-image` (the preview feathers, the MP4 shows a hard edge; measured in
 * Chromium, see docs/remotion-upgrade/effects-export-matrix.md) but it does draw a raster `url()` mask when it is
 * `no-repeat`, `100% 100%`, `0% 0%`. So the same falloff as the old `radial-gradient(ellipse at center, #000 38%, transparent 98%)`
 * is baked once into a small PNG (alpha only) and used as that URL mask. Where no canvas exists (tests, server) the radial
 * gradient is returned instead, which is what the preview used before.
 */

/** Stops of the original gradient: fully opaque inside `inner`, fully clear at `outer` (fractions of the farthest-corner radius). */
export const SOFT_MASK_INNER = 0.38
export const SOFT_MASK_OUTER = 0.98

export const SOFT_MASK_GRADIENT = `radial-gradient(ellipse at center, #000 ${SOFT_MASK_INNER * 100}%, rgba(0,0,0,0) ${SOFT_MASK_OUTER * 100}%)`

/** Mask alpha 0..1 at a point of the box, `u` and `v` in -1..1 across the box (an ellipse that reaches the corners, like `farthest-corner`). */
export function softMaskAlpha(u: number, v: number): number {
  const r = Math.hypot(u, v) / Math.SQRT2
  if (r <= SOFT_MASK_INNER) return 1
  if (r >= SOFT_MASK_OUTER) return 0
  return (SOFT_MASK_OUTER - r) / (SOFT_MASK_OUTER - SOFT_MASK_INNER)
}

const SIZE = 96
let cached: string | null | undefined

/** `data:image/png` of the alpha falloff, or null when there is no canvas. Built once. */
export function softMaskPngUrl(): string | null {
  if (cached !== undefined) return cached
  cached = null
  try {
    if (typeof document === 'undefined') return cached
    const canvas = document.createElement('canvas')
    canvas.width = SIZE
    canvas.height = SIZE
    const ctx = canvas.getContext('2d')
    if (!ctx || typeof ctx.createImageData !== 'function') return cached
    const img = ctx.createImageData(SIZE, SIZE)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const a = softMaskAlpha(((x + 0.5) / SIZE) * 2 - 1, ((y + 0.5) / SIZE) * 2 - 1)
        const i = (y * SIZE + x) * 4
        img.data[i + 3] = Math.round(a * 255)
      }
    }
    ctx.putImageData(img, 0, 0)
    const url = canvas.toDataURL('image/png')
    cached = url.startsWith('data:image/png') ? url : null
  } catch {
    cached = null
  }
  return cached
}

/** CSS for the soft edge: a raster URL mask (exports) or the radial gradient (no canvas). Spread into a style object. */
export function softMaskStyle(): React.CSSProperties {
  const url = softMaskPngUrl()
  if (!url) return { WebkitMaskImage: SOFT_MASK_GRADIENT, maskImage: SOFT_MASK_GRADIENT }
  const image = `url("${url}")`
  return {
    WebkitMaskImage: image,
    maskImage: image,
    WebkitMaskSize: '100% 100%',
    maskSize: '100% 100%',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: '0% 0%',
    maskPosition: '0% 0%',
  }
}
