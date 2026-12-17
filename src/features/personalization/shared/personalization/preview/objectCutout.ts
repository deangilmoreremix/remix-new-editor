/**
 * Turns the on-device model's mask of an object ("this chair") into a cut-out picture: the picture with everything outside the mask made transparent,
 * edges softened a little, cropped to the object. Pure pixel code; the model itself runs in `localAI/engine.ts` (`segmentObject`).
 *
 * The model works on a downscaled copy (at most `SEGMENT_MAX_SIDE` on the longest side), so its mask is smaller than the picture the cut-out is
 * made from; `resizeAlpha` scales the mask up (bilinear) and the cut-out is made from the full-size pixels.
 */
import { shrinkPixels, type Pixels } from './photoFixes'

/** The longest side of the copy sent to the model. SlimSAM resizes to 1024 internally, so more than that only costs time. */
export const SEGMENT_MAX_SIDE = 1024

export interface MaskLike { alpha: Uint8Array; width: number; height: number }

/** The copy of a picture to send to the model, plus the factor between it and the original (1 when no shrinking was needed). */
export function forSegmentation(p: Pixels): { image: Pixels; scale: number } {
  const longest = Math.max(p.width, p.height)
  if (longest <= SEGMENT_MAX_SIDE) return { image: p, scale: 1 }
  const scale = SEGMENT_MAX_SIDE / longest
  return { image: shrinkPixels(p, Math.max(1, Math.round(p.width * scale)), Math.max(1, Math.round(p.height * scale))), scale }
}

/** A click on a picture shown at `shownW` x `shownH`, as a point in the pixels of an `imgW` x `imgH` picture (clamped inside it). */
export function clickToImagePoint(clickX: number, clickY: number, shownW: number, shownH: number, imgW: number, imgH: number): [number, number] {
  const fx = Math.min(1, Math.max(0, clickX / Math.max(1, shownW)))
  const fy = Math.min(1, Math.max(0, clickY / Math.max(1, shownH)))
  return [Math.min(imgW - 1, Math.round(fx * imgW)), Math.min(imgH - 1, Math.round(fy * imgH))]
}

/** Bilinear resize of a 0..255 mask. */
export function resizeAlpha(alpha: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  if (sw === dw && sh === dh) return alpha
  const out = new Uint8Array(dw * dh)
  const rx = sw / dw
  const ry = sh / dh
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * ry - 0.5))
    const y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * rx - 0.5))
      const x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0
      const a = alpha[y0 * sw + x0] * (1 - tx) + alpha[y0 * sw + x1] * tx
      const b = alpha[y1 * sw + x0] * (1 - tx) + alpha[y1 * sw + x1] * tx
      out[y * dw + x] = Math.round(a * (1 - ty) + b * ty)
    }
  }
  return out
}

/** A 3x3 box blur of the mask, `passes` times: softens the stair-steps on the edge without moving it by more than a pixel or two. */
export function softenEdge(alpha: Uint8Array, w: number, h: number, passes: number): Uint8Array {
  let cur = alpha
  for (let n = 0; n < passes; n++) {
    const next = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        let cnt = 0
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= w) continue
            sum += cur[yy * w + xx]
            cnt++
          }
        }
        next[y * w + x] = Math.round(sum / cnt)
      }
    }
    cur = next
  }
  return cur
}

export interface CutoutResult { image: Pixels; /** Share of the original picture the object covers, 0..1. */ coverage: number; /** Where the object was, in the original picture's pixels. */ box: [number, number, number, number] }

/** Smallest share of the picture an object must cover to count as a cut-out (below this the click most likely hit nothing). */
export const MIN_COVERAGE = 0.003

/**
 * The picture with everything outside the mask made transparent, cropped to the object (plus `padPx`). Returns null when the mask is empty or tiny:
 * the caller says "nothing was selected there" instead of adding an empty picture. A picture that was already partly transparent keeps its own
 * transparency inside the object (the smaller of the two alphas wins).
 */
export function cutOutObject(src: Pixels, mask: MaskLike, opts: { featherPasses?: number; padPx?: number } = {}): CutoutResult | null {
  if (!(mask.width > 0) || mask.alpha.length !== mask.width * mask.height) return null
  let alpha = resizeAlpha(mask.alpha, mask.width, mask.height, src.width, src.height)
  // The model's mask is 0 or 255; one pass of softening is enough for a clean edge at photo sizes.
  alpha = softenEdge(alpha, src.width, src.height, opts.featherPasses ?? 1)
  let minX = src.width, minY = src.height, maxX = -1, maxY = -1, covered = 0
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (alpha[y * src.width + x] > 127) { covered++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
    }
  }
  const coverage = covered / (src.width * src.height)
  if (maxX < 0 || coverage < MIN_COVERAGE) return null
  const pad = Math.max(0, Math.round(opts.padPx ?? 4))
  const x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad)
  const x1 = Math.min(src.width - 1, maxX + pad), y1 = Math.min(src.height - 1, maxY + pad)
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y + y0) * src.width + (x + x0)) * 4
      const o = (y * w + x) * 4
      const a = alpha[(y + y0) * src.width + (x + x0)]
      out[o] = src.data[si]; out[o + 1] = src.data[si + 1]; out[o + 2] = src.data[si + 2]
      out[o + 3] = Math.round((src.data[si + 3] * a) / 255)
    }
  }
  return { image: { data: out, width: w, height: h }, coverage, box: [x0, y0, x1, y1] }
}
