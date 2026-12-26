/**
 * Pure helpers for the export-only canvas path of the shatter-reveal fragments (see `ShatterCanvasExport.tsx`).
 *
 * Why a canvas: the web renderer (@remotion/web-renderer 4.0.540) draws a faded element as a group by rasterising it axis-aligned into a layer and
 * then drawing that bitmap through the element's rotation (a bilinear resample), and it draws a glyph twice when the element has a text-shadow
 * (once with the shadow, once plainly). Both make rotated glyph edges heavier than in the browser (probes: `harness/glyphrot.mjs`). Drawing the
 * fragments on one canvas, rotated natively, with the group composited 1:1 and the glyph drawn once, removes both.
 */

export interface GradientStop {
  color: string
  /** 0..1 */
  position: number
}

export interface ParsedLinearGradient {
  angleDeg: number
  stops: GradientStop[]
}

/** Split a CSS value at its top-level commas (commas inside parentheses stay). */
export function splitTopLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of value) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

/** `linear-gradient(135deg, #111 0%, #222 50%, #333 100%)` -> angle and stops; null for anything else (`to right`, radial, repeating, calc). */
export function parseLinearGradient(css: string): ParsedLinearGradient | null {
  const match = /^\s*linear-gradient\((.*)\)\s*$/is.exec(css)
  if (!match) return null
  const parts = splitTopLevel(match[1])
  if (parts.length < 2) return null
  let angleDeg = 180
  let rest = parts
  const angle = /^(-?\d*\.?\d+)deg$/i.exec(parts[0])
  if (angle) {
    angleDeg = Number(angle[1])
    rest = parts.slice(1)
  } else if (/^to\s/i.test(parts[0]) || /^-?\d*\.?\d+(turn|rad|grad)$/i.test(parts[0])) return null
  if (rest.length < 2) return null
  const raw: Array<{ color: string; position: number | null }> = []
  for (const part of rest) {
    const m = /^(.*?)(?:\s+(-?\d*\.?\d+)%)?$/s.exec(part.trim())
    if (!m || !m[1] || /calc\(|var\(/.test(part)) return null
    raw.push({ color: m[1].trim(), position: m[2] === undefined ? null : Number(m[2]) / 100 })
  }
  if (raw[0].position === null) raw[0].position = 0
  if (raw[raw.length - 1].position === null) raw[raw.length - 1].position = 1
  let prev = 0
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].position === null) {
      let next = i + 1
      while (raw[next].position === null) next++
      const from = raw[prev].position as number
      const to = raw[next].position as number
      for (let k = i; k < next; k++) raw[k].position = from + ((to - from) * (k - prev)) / (next - prev)
      i = next - 1
      prev = next
    } else prev = i
  }
  let last = -Infinity
  const stops = raw.map((s) => {
    const position = Math.min(1, Math.max(0, Math.max(last, s.position as number)))
    last = position
    return { color: s.color, position }
  })
  return { angleDeg, stops }
}

/** CSS gradient line for a w x h box: start and end points (box coordinates). 0deg points up, angles run clockwise. */
export function gradientLine(angleDeg: number, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const rad = (angleDeg * Math.PI) / 180
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad)
  const length = Math.abs(w * dx) + Math.abs(h * dy)
  const cx = w / 2
  const cy = h / 2
  return { x0: cx - (dx * length) / 2, y0: cy - (dy * length) / 2, x1: cx + (dx * length) / 2, y1: cy + (dy * length) / 2 }
}

export interface ShadowSpec {
  color: string
  offsetX: number
  offsetY: number
  blur: number
}

/** First shadow of a computed `text-shadow` ("rgba(0, 0, 0, 0.3) 0px 6px 30px"); null when none. */
export function parseFirstTextShadow(value: string): ShadowSpec | null {
  if (!value || value === 'none') return null
  const first = splitTopLevel(value)[0]
  const color = /(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(first)?.[1]
  if (!color) return null
  const nums = first.replace(color, ' ').match(/-?\d*\.?\d+px|-?\d*\.?\d+(?=\s|$)/g)?.map((n) => parseFloat(n)) ?? []
  if (nums.length < 2) return null
  return { color, offsetX: nums[0], offsetY: nums[1], blur: nums[2] ?? 0 }
}

export interface FragmentTransformInput {
  x0: number
  y0: number
  w: number
  h: number
  offsetX: number
  offsetY: number
  rotationDeg: number
}

/** Axis-aligned bounds of a fragment window after `translate(offset) rotate(r)` about its centre. */
export function fragmentBounds(f: FragmentTransformInput): { left: number; top: number; right: number; bottom: number } {
  const rad = (f.rotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = f.x0 + f.w / 2
  const cy = f.y0 + f.h / 2
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const [px, py] of [[f.x0, f.y0], [f.x0 + f.w, f.y0], [f.x0, f.y0 + f.h], [f.x0 + f.w, f.y0 + f.h]]) {
    const rx = px - cx
    const ry = py - cy
    const x = cx + f.offsetX + rx * cos - ry * sin
    const y = cy + f.offsetY + rx * sin + ry * cos
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return { left, top, right, bottom }
}
