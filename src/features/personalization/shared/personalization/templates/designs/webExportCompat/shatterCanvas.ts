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

/**
 * `linear-gradient(135deg, #111 0%, #222 50%, #333 100%)` -> angle and stops; null for anything else (`to right`, radial, repeating, calc). A stop position in `px`
 * needs the gradient line's length (`lineLength`, slice final38); without it the gradient is not parsed.
 */
export function parseLinearGradient(css: string, lineLength?: number): ParsedLinearGradient | null {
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
    const m = /^(.*?)(?:\s+(-?\d*\.?\d+)(%|px))?$/s.exec(part.trim())
    if (!m || !m[1] || /calc\(|var\(/.test(part)) return null
    let position: number | null = null
    if (m[2] !== undefined) {
      if (m[3] === 'px') {
        if (!(lineLength && lineLength > 0)) return null
        position = Number(m[2]) / lineLength
      } else position = Number(m[2]) / 100
    }
    raw.push({ color: m[1].trim(), position })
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

export interface LineRun {
  start: number
  /** Exclusive. */
  end: number
}

/**
 * Splits text into drawable runs: a run ends at white space or where the next character sits on another line (its top differs by more than
 * 1 px from the run's first character), so a word that wraps (at a hyphen, or in a narrow 9:16 tile) is drawn as two runs where the browser put them.
 * `tops[i]` is the measured top of character i (ignored for white space).
 */
export function splitLineRuns(text: string, tops: number[]): LineRun[] {
  const runs: LineRun[] = []
  let start = -1
  let lineTop = 0
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) {
      if (start >= 0) runs.push({ start, end: i })
      start = -1
      continue
    }
    if (start >= 0 && Math.abs(tops[i] - lineTop) > 1) {
      runs.push({ start, end: i })
      start = -1
    }
    if (start < 0) {
      start = i
      lineTop = tops[i]
    }
  }
  if (start >= 0) runs.push({ start, end: text.length })
  return runs
}

export interface SnappedWindow {
  clip: { x: number; y: number; w: number; h: number }
  /** The tile inside the window: position (page) and size. */
  tile: { x: number; y: number; w: number; h: number }
}

/**
 * Pixel snapping of a transformed fragment window, as measured in Chromium (36 windows, frame 48 of scene-shatter-reveal): the element's origin
 * is rounded, and its size is rounded by itself, so right = round(left) + round(width) (NOT round(left + width), which is 1 px wider in about a
 * third of the windows and hid the hairline gaps the browser shows between neighbours). The tile inside sits at (-col * w, -row * h) from the
 * window origin, snapped the same way.
 */
export function snapFragmentWindow(x0: number, y0: number, fw: number, fh: number, col: number, row: number, boxWidth: number, boxHeight: number): SnappedWindow {
  const cl = Math.round(x0)
  const ct = Math.round(y0)
  return {
    clip: { x: cl, y: ct, w: Math.round(fw), h: Math.round(fh) },
    tile: { x: cl + Math.round(-col * fw), y: ct + Math.round(-row * fh), w: Math.round(boxWidth), h: Math.round(boxHeight) },
  }
}
