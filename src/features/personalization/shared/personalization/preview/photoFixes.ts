/**
 * Free, on-device photo touch-ups on plain pixel buffers (RGBA, 8 bits). No canvas, no DOM and no model: just arithmetic, so the same code runs in the
 * browser and in the tests, and costs nothing. Each function returns a NEW buffer and never changes its input; the caller adds the result next to the
 * original picture, so nothing the customer imported is ever replaced.
 *
 *   autoColorCorrect  white balance (grey world) and a gentle levels stretch, only when the picture actually needs it
 *   outlineCutout     a solid outline around a transparent cutout (a product or a person on transparency)
 *   composeOnBackground  a cutout placed on a brand colour, a gradient or another picture
 *   addLogoMark       the business logo as a small watermark in a corner
 */

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const clamp8 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v))

export const makePixels = (width: number, height: number, fill?: [number, number, number, number]): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4)
  if (fill) for (let i = 0; i < data.length; i += 4) { data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; data[i + 3] = fill[3] }
  return { data, width, height }
}

export function hexToRgb(hex: string | null | undefined): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? '').trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function hasTransparency(p: Pixels): boolean {
  for (let i = 3; i < p.data.length; i += 4) if (p.data[i] < 250) return true
  return false
}

// ---------- auto colour ----------

export interface ColorCorrection {
  image: Pixels
  /** False when the picture was already balanced and well spread: the same pixels come back, and nothing should be offered as a change. */
  applied: boolean
  /** Plain words about what changed, for the person to read before they keep the copy. */
  notes: string[]
}

/** Pixels that carry colour information: visible, and neither crushed black nor blown-out white. */
const usable = (r: number, g: number, b: number, a: number): boolean => {
  if (a < 200) return false
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return mx > 24 && mn < 240
}

/**
 * Grey-world white balance followed by a percentile levels stretch. Both are limited: a channel is never scaled by more than 1.25 or less than 0.8,
 * and the stretch clips only the extreme 0.5% at each end, so a deliberately warm or dark photo is nudged, not flattened. A picture that is already
 * balanced (channel means within 4% of each other) and already uses most of the range comes back unchanged with `applied: false`.
 */
export function autoColorCorrect(src: Pixels): ColorCorrection {
  const { data, width, height } = src
  let n = 0
  const sum = [0, 0, 0]
  // The colour cast is measured on pixels that carry colour (not crushed black or blown-out white); the brightness range on every visible pixel.
  for (let i = 0; i < data.length; i += 4) {
    if (!usable(data[i], data[i + 1], data[i + 2], data[i + 3])) continue
    n++
    for (let c = 0; c < 3; c++) sum[c] += data[i + c]
  }
  if (n < 64) return { image: src, applied: false, notes: ['There is too little colour in this picture to correct.'] }
  const mean = sum.map((s) => s / n)
  const grey = (mean[0] + mean[1] + mean[2]) / 3
  const gain = mean.map((m) => Math.min(1.25, Math.max(0.8, grey / Math.max(1, m))))
  const cast = (Math.max(...mean) - Math.min(...mean)) / Math.max(1, grey)
  const needsBalance = cast > 0.04

  const g = needsBalance ? gain : [1, 1, 1]
  const luma = (r: number, gg: number, b: number): number => 0.299 * r + 0.587 * gg + 0.114 * b

  // Brightness range: the 0.5% and 99.5% points of the luminance after the white-balance gain.
  const hist = new Uint32Array(256)
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    hist[clamp8(luma(data[i] * g[0], data[i + 1] * g[1], data[i + 2] * g[2]))]++
    total++
  }
  const cut = total * 0.005
  let lo = 0
  let acc = 0
  while (lo < 255 && acc + hist[lo] < cut) { acc += hist[lo]; lo++ }
  let hi = 255
  acc = 0
  while (hi > 0 && acc + hist[hi] < cut) { acc += hist[hi]; hi-- }
  const spread = (hi - lo) / 255
  const needsLevels = spread < 0.85 && hi - lo > 32
  if (!needsBalance && !needsLevels) return { image: src, applied: false, notes: ['The colours and brightness range already look balanced.'] }

  // The stretch is applied to brightness only: each pixel's colours are multiplied by the same factor, so it never changes the balance between red,
  // green and blue (a per-channel stretch would exaggerate the cast it is meant to remove).
  const span = Math.max(32, hi - lo)
  const out = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * g[0]
    let gg = data[i + 1] * g[1]
    let b = data[i + 2] * g[2]
    if (needsLevels) {
      const y = luma(r, gg, b)
      const target = Math.min(255, Math.max(0, ((y - lo) / span) * 255))
      const k = y > 1 ? Math.min(4, target / y) : 1
      r *= k; gg *= k; b *= k
    }
    out[i] = clamp8(r); out[i + 1] = clamp8(gg); out[i + 2] = clamp8(b)
    out[i + 3] = data[i + 3]
  }
  const notes: string[] = []
  if (needsBalance) notes.push(`Removed a colour cast of about ${Math.round(cast * 100)}%.`)
  if (needsLevels) notes.push(`Stretched the brightness range from ${Math.round(spread * 100)}% to full.`)
  return { image: { data: out, width, height }, applied: true, notes }
}

// ---------- outline ----------

export interface OutlineResult { image: Pixels; padPx: number }

/** Growth of the visible shape by `radiusPx`, as a 0..255 coverage mask (a disc, built from one-pixel steps so it stays round). */
function dilate(alpha: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  let cur = alpha
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        let m = cur[i]
        if (m < 255) {
          // 4-neighbourhood on even steps, 8 on odd ones: an octagon that is close to a circle.
          const diag = step % 2 === 1
          if (x > 0) m = Math.max(m, cur[i - 1])
          if (x < w - 1) m = Math.max(m, cur[i + 1])
          if (y > 0) m = Math.max(m, cur[i - w])
          if (y < h - 1) m = Math.max(m, cur[i + w])
          if (diag) {
            if (x > 0 && y > 0) m = Math.max(m, cur[i - w - 1])
            if (x < w - 1 && y > 0) m = Math.max(m, cur[i - w + 1])
            if (x > 0 && y < h - 1) m = Math.max(m, cur[i + w - 1])
            if (x < w - 1 && y < h - 1) m = Math.max(m, cur[i + w + 1])
          }
        }
        next[i] = m
      }
    }
    cur = next
  }
  return cur
}

/**
 * A solid outline around a transparent cutout. The picture grows by the outline's width on every side so the outline is never clipped. Returns null
 * when the picture has no transparency (there is no shape to outline): the caller says to remove the background first.
 */
export function outlineCutout(src: Pixels, opts: { radiusPx: number; color: string }): OutlineResult | null {
  if (!hasTransparency(src)) return null
  const rgb = hexToRgb(opts.color) ?? [255, 255, 255]
  const r = Math.max(1, Math.min(48, Math.round(opts.radiusPx)))
  const w = src.width + r * 2
  const h = src.height + r * 2
  const alpha = new Uint8Array(w * h)
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) alpha[(y + r) * w + x + r] = src.data[(y * src.width + x) * 4 + 3]
  const grown = dilate(alpha, w, h, r)
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const sx = x - r
      const sy = y - r
      const inside = sx >= 0 && sy >= 0 && sx < src.width && sy < src.height
      const si = inside ? (sy * src.width + sx) * 4 : -1
      const fa = inside ? src.data[si + 3] / 255 : 0
      const oa = grown[i] / 255
      // The picture over the outline colour: where the picture is opaque it shows; where it is not, the outline shows.
      const aOut = fa + oa * (1 - fa)
      const o = i * 4
      if (aOut <= 0) continue
      for (let c = 0; c < 3; c++) {
        const fc = inside ? src.data[si + c] : 0
        out[o + c] = clamp8((fc * fa + rgb[c] * oa * (1 - fa)) / aOut)
      }
      out[o + 3] = clamp8(aOut * 255)
    }
  }
  return { image: { data: out, width: w, height: h }, padPx: r }
}

// ---------- background ----------

export type Backdrop =
  | { kind: 'color'; color: string }
  | { kind: 'gradient'; from: string; to: string; angleDeg?: number }
  | { kind: 'image'; image: Pixels }

/** Bilinear read of an RGBA buffer at a fractional position, clamped to the edges. */
function sample(p: Pixels, x: number, y: number): [number, number, number, number] {
  const cx = Math.min(p.width - 1, Math.max(0, x))
  const cy = Math.min(p.height - 1, Math.max(0, y))
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = Math.min(p.width - 1, x0 + 1)
  const y1 = Math.min(p.height - 1, y0 + 1)
  const fx = cx - x0
  const fy = cy - y0
  const at = (xx: number, yy: number, c: number) => p.data[(yy * p.width + xx) * 4 + c]
  const out: [number, number, number, number] = [0, 0, 0, 0]
  for (let c = 0; c < 4; c++) out[c] = (at(x0, y0, c) * (1 - fx) + at(x1, y0, c) * fx) * (1 - fy) + (at(x0, y1, c) * (1 - fx) + at(x1, y1, c) * fx) * fy
  return out
}

/**
 * The cutout placed on a backdrop, same size as the cutout. A colour or gradient fills the whole frame; a picture is scaled to cover it (cropped, never
 * stretched). Partly transparent edge pixels blend with the backdrop, so a soft cutout edge stays soft.
 */
export function composeOnBackground(fg: Pixels, backdrop: Backdrop): Pixels {
  const { width: w, height: h } = fg
  const out = new Uint8ClampedArray(w * h * 4)
  const fromRgb = backdrop.kind === 'gradient' ? (hexToRgb(backdrop.from) ?? [255, 255, 255]) : [0, 0, 0]
  const toRgb = backdrop.kind === 'gradient' ? (hexToRgb(backdrop.to) ?? [0, 0, 0]) : [0, 0, 0]
  const solid = backdrop.kind === 'color' ? (hexToRgb(backdrop.color) ?? [255, 255, 255]) : [0, 0, 0]
  const angle = ((backdrop.kind === 'gradient' ? (backdrop.angleDeg ?? 180) : 0) * Math.PI) / 180
  // The gradient runs along (sin, -cos): 180 degrees is top to bottom.
  const dx = Math.sin(angle)
  const dy = -Math.cos(angle)
  const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2 || 1
  const scale = backdrop.kind === 'image' ? Math.max(w / backdrop.image.width, h / backdrop.image.height) : 1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let br: number, bg: number, bb: number
      if (backdrop.kind === 'color') [br, bg, bb] = solid
      else if (backdrop.kind === 'gradient') {
        const t = Math.min(1, Math.max(0, ((x - w / 2) * dx + (y - h / 2) * dy) / (2 * half) + 0.5))
        br = fromRgb[0] + (toRgb[0] - fromRgb[0]) * t; bg = fromRgb[1] + (toRgb[1] - fromRgb[1]) * t; bb = fromRgb[2] + (toRgb[2] - fromRgb[2]) * t
      } else {
        const px = (x - w / 2) / scale + backdrop.image.width / 2
        const py = (y - h / 2) / scale + backdrop.image.height / 2
        ;[br, bg, bb] = sample(backdrop.image, px, py)
      }
      const i = (y * w + x) * 4
      const a = fg.data[i + 3] / 255
      out[i] = clamp8(fg.data[i] * a + br * (1 - a))
      out[i + 1] = clamp8(fg.data[i + 1] * a + bg * (1 - a))
      out[i + 2] = clamp8(fg.data[i + 2] * a + bb * (1 - a))
      out[i + 3] = 255
    }
  }
  return { data: out, width: w, height: h }
}

// ---------- logo mark ----------

export type MarkCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'

export interface MarkOptions { corner?: MarkCorner; sizePct?: number; opacity?: number; marginPct?: number }

/** Area-average resize (good for shrinking a logo): each output pixel is the mean of the source pixels it covers, weighted by alpha. */
export function shrinkPixels(p: Pixels, w: number, h: number): Pixels {
  const out = new Uint8ClampedArray(w * h * 4)
  const sx = p.width / w
  const sy = p.height / h
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(p.width, Math.ceil((x + 1) * sx)))
      const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(p.height, Math.ceil((y + 1) * sy)))
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * p.width + xx) * 4
          const al = p.data[i + 3]
          r += p.data[i] * al; g += p.data[i + 1] * al; b += p.data[i + 2] * al; a += al; n++
        }
      }
      const o = (y * w + x) * 4
      if (a > 0) { out[o] = clamp8(r / a); out[o + 1] = clamp8(g / a); out[o + 2] = clamp8(b / a) }
      out[o + 3] = clamp8(a / Math.max(1, n))
    }
  }
  return { data: out, width: w, height: h }
}

/**
 * The logo as a small watermark in a corner. Its width is `sizePct` of the picture's width (clamped to 6..40%), its opacity is kept between 0.2 and 1,
 * and it sits `marginPct` of the picture's shorter side in from the edges. The picture itself is never resized or cropped.
 */
export function addLogoMark(base: Pixels, logo: Pixels, opts: MarkOptions = {}): Pixels {
  const corner = opts.corner ?? 'bottom-right'
  const sizePct = Math.min(40, Math.max(6, opts.sizePct ?? 18))
  const opacity = Math.min(1, Math.max(0.2, opts.opacity ?? 0.9))
  const margin = Math.round((Math.min(base.width, base.height) * Math.min(10, Math.max(0, opts.marginPct ?? 3))) / 100)
  const w = Math.max(1, Math.min(base.width - 2 * margin, Math.round((base.width * sizePct) / 100)))
  const h = Math.max(1, Math.round((w * logo.height) / Math.max(1, logo.width)))
  const mark = shrinkPixels(logo, w, Math.min(h, base.height - 2 * margin > 0 ? base.height - 2 * margin : h))
  const left = corner.endsWith('left') ? margin : base.width - mark.width - margin
  const top = corner.startsWith('top') ? margin : base.height - mark.height - margin
  const out = new Uint8ClampedArray(base.data)
  for (let y = 0; y < mark.height; y++) {
    for (let x = 0; x < mark.width; x++) {
      const bx = left + x
      const by = top + y
      if (bx < 0 || by < 0 || bx >= base.width || by >= base.height) continue
      const mi = (y * mark.width + x) * 4
      const a = (mark.data[mi + 3] / 255) * opacity
      if (a <= 0) continue
      const bi = (by * base.width + bx) * 4
      const ba = base.data[bi + 3] / 255
      const oa = a + ba * (1 - a)
      for (let c = 0; c < 3; c++) out[bi + c] = clamp8((mark.data[mi + c] * a + base.data[bi + c] * ba * (1 - a)) / Math.max(1e-6, oa))
      out[bi + 3] = clamp8(oa * 255)
    }
  }
  return { data: out, width: base.width, height: base.height }
}
