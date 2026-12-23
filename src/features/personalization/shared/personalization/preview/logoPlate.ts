/**
 * End-card logo legibility. A logo that is an opaque tile in the brand colour (or a transparent logo drawn in the brand colour)
 * disappears on an end card whose background IS the brand colour. This decides, from the logo's own pixels, when it needs a light
 * plate behind it. Pure: it takes RGBA bytes (the browser loader draws the image to a small canvas), never the network.
 */
import type { CSSProperties } from 'react'

export type Rgb = [number, number, number]

export function parseHexColor(value: string | null | undefined): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((value ?? '').trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/**
 * The most common colour among the visible pixels (alpha at least 128), found in 16-level buckets so anti-aliasing does not split it.
 * Returns the mean of the winning bucket, or null when almost nothing is visible.
 */
export function dominantVisibleColor(data: ArrayLike<number>, width: number, height: number): Rgb | null {
  if (!(width > 0) || !(height > 0) || data.length < width * height * 4) return null
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
  let visible = 0
  for (let i = 0; i < width * height * 4; i += 4) {
    if (data[i + 3] < 128) continue
    visible += 1
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
    const b = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
    b.n += 1; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2]
    buckets.set(key, b)
  }
  if (visible < 8) return null
  let best: { n: number; r: number; g: number; b: number } | null = null
  for (const b of buckets.values()) if (!best || b.n > best.n) best = b
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : null
}

/** RGB distance under which a logo's main colour is treated as the same as the card (0..441). */
export const LOGO_BLEND_DISTANCE = 72

/** True when the logo's dominant colour is too close to the end-card colour to stand out. */
export function logoBlendsWithCard(dominant: Rgb | null, cardColor: string): boolean {
  const card = parseHexColor(cardColor)
  if (!dominant || !card) return false
  return colorDistance(dominant, card) < LOGO_BLEND_DISTANCE
}

/** A light rounded plate drawn behind the logo (plain background + padding, so every renderer draws it the same). */
export function logoPlateStyle(logoSidePx: number): CSSProperties {
  const pad = Math.max(6, Math.round(logoSidePx * 0.08))
  return {
    boxSizing: 'content-box',
    padding: pad,
    borderRadius: Math.round(logoSidePx * 0.2),
    background: 'rgba(255,255,255,0.96)',
    boxShadow: '0 6px 18px rgba(0,0,0,0.28)',
  }
}
