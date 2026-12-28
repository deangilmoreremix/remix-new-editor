/**
 * Picks the brand colour out of a logo's pixels, in the browser (nothing is uploaded). Transparent, near-white and
 * near-black pixels are ignored; the winner is the most common colour weighted towards vivid ones, so a blue logo on a
 * white tile gives the blue and not the white.
 */
export function dominantColor(data: ArrayLike<number>): string | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
    if (a < 128) continue
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    if (min > 236 || max < 28) continue
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    e.n += 1; e.r += r; e.g += g; e.b += b
    buckets.set(key, e)
  }
  let best: { n: number; r: number; g: number; b: number } | null = null
  let bestScore = 0
  for (const e of buckets.values()) {
    const r = e.r / e.n, g = e.g / e.n, b = e.b / e.n
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const sat = max === 0 ? 0 : (max - min) / max
    const score = e.n * (0.25 + sat)
    if (score > bestScore) { best = e; bestScore = score }
  }
  if (!best) return null
  const hex = (v: number) => Math.round(v / best!.n).toString(16).padStart(2, '0')
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`
}

/** Reads a loaded picture at a small size. Returns null when the browser will not let the pixels be read (a picture from another site without permission). */
export function colorFromImage(img: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number }): string | null {
  const w = img.naturalWidth || 0, h = img.naturalHeight || 0
  if (!w || !h) return null
  const scale = Math.min(1, 96 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale))
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  try {
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return dominantColor(ctx.getImageData(0, 0, c.width, c.height).data)
  } catch {
    return null
  }
}
