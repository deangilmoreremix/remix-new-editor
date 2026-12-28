/**
 * A brand's three colours (main, second, accent) read from a logo's pixels, plus helpers that keep text readable on them.
 * Pure and browser-only in spirit: the pixels come from a canvas the caller already has, nothing is uploaded.
 */
import { contrastRatio } from '../model'

export type CoLogoPos = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'
export const CO_LOGO_POSITIONS: Array<{ id: CoLogoPos; label: string }> = [
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-right', label: 'Bottom right' },
  { id: 'top-left', label: 'Top left' },
  { id: 'top-right', label: 'Top right' },
]
export const isCoLogoPos = (v: unknown): v is CoLogoPos => CO_LOGO_POSITIONS.some((p) => p.id === v)

export interface BrandPalette { primary: string; secondary: string; accent: string }
/** `derived` says which colours were made from the main one because the logo had no distinct third or second colour. */
export interface FoundPalette extends BrandPalette { derived: { secondary: boolean; accent: boolean } }

const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

type RGB = [number, number, number]
const toRgb = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const toHex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function toHsl([r, g, b]: RGB): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, s, l]
}
function fromHsl(h: number, s: number, l: number): RGB {
  const hue = ((h % 360) + 360) % 360
  const k = (n: number) => (n + hue / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/** Mixes two colours; t = 0 is a, 1 is b. */
export function mixHex(a: string, b: string, t: number): string {
  if (!isHex(a) || !isHex(b)) return isHex(a) ? a : isHex(b) ? b : ''
  const x = toRgb(a), y = toRgb(b)
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
}

/**
 * Up to three distinct colours from RGBA pixels. Transparent, near-white and near-black pixels are ignored (they are the
 * background and the outline of most logos). The most common vivid colour is the main one; the next ones must be clearly
 * different from it. Returns null when the picture holds no usable colour at all (a grey or one-colour-on-white logo
 * with no coloured pixels).
 */
export function paletteFromPixels(data: ArrayLike<number>): FoundPalette | null {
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
  const found = [...buckets.values()].map((e) => {
    const rgb: RGB = [e.r / e.n, e.g / e.n, e.b / e.n]
    const max = Math.max(...rgb), min = Math.min(...rgb)
    const sat = max === 0 ? 0 : (max - min) / max
    return { rgb, n: e.n, score: e.n * (0.25 + sat) }
  }).sort((a, b) => b.score - a.score)
  if (!found.length) return null
  const primary = found[0].rgb
  // A pixel count that is only anti-aliasing noise must not become a "colour of the logo".
  const total = found.reduce((s, f) => s + f.n, 0)
  const real = found.filter((f) => f.n / total >= 0.04)
  const distinct = (c: RGB, from: RGB[]) => from.every((o) => dist(c, o) >= 70)
  const second = real.slice(1).find((f) => distinct(f.rgb, [primary]))
  const third = real.slice(1).find((f) => f !== second && distinct(f.rgb, second ? [primary, second.rgb] : [primary]))
  const [h, s, l] = toHsl(primary)
  const derivedSecond: RGB = fromHsl(h, Math.min(1, s * 0.9), Math.max(0.12, l * 0.55))
  const derivedAccent: RGB = fromHsl(h + 28, Math.min(1, Math.max(0.55, s)), Math.min(0.62, Math.max(0.5, l + 0.12)))
  return {
    primary: toHex(primary),
    secondary: toHex(second ? second.rgb : derivedSecond),
    accent: toHex(third ? third.rgb : derivedAccent),
    derived: { secondary: !second, accent: !third },
  }
}

/** Reads a loaded picture at a small size. Returns null when the browser will not let the pixels be read (a picture from another site without permission). */
export function paletteFromImage(img: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number }): FoundPalette | null {
  const w = img.naturalWidth || 0, h = img.naturalHeight || 0
  if (!w || !h) return null
  const scale = Math.min(1, 96 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale))
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  try {
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return paletteFromPixels(ctx.getImageData(0, 0, c.width, c.height).data)
  } catch {
    return null
  }
}

export const DARK_INK = '#0f172a'
export const LIGHT_INK = '#ffffff'
/** Whichever of dark or white text reads better on this colour. */
export function readableInk(bg: string): string {
  if (!isHex(bg)) return LIGHT_INK
  return (contrastRatio(DARK_INK, bg) ?? 0) > (contrastRatio(LIGHT_INK, bg) ?? 0) ? DARK_INK : LIGHT_INK
}

/** Moves a colour toward white or black (whichever way it was already leaning) until it reaches the contrast against `bg`, or as far as it can. */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (!isHex(fg) || !isHex(bg)) return fg
  if ((contrastRatio(fg, bg) ?? 0) >= min) return fg
  const target = (contrastRatio(DARK_INK, bg) ?? 0) > (contrastRatio(LIGHT_INK, bg) ?? 0) ? '#000000' : '#ffffff'
  for (let t = 0.1; t <= 1.0001; t += 0.1) { const c = mixHex(fg, target, t); if ((contrastRatio(c, bg) ?? 0) >= min) return c }
  return target
}
