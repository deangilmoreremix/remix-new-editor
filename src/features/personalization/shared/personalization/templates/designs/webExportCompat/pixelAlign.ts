/**
 * Export only (slice final25): puts the box of a `background-clip: text` block on whole device pixels.
 *
 * Measured (probe `harness/q25-calls.mjs`, scene-gradient-text-sweep 9:16, a 253 px headline in a 1088 x 1518 block at (-3.64, 59.5)): the web renderer
 * draws the glyphs of a clipped-text block into an offscreen layer and composites that layer with `drawImage(layer, 3.36, 3.5)`. A fractional
 * destination makes the canvas resample the whole layer (the glyph edges go soft), while a browser paints the text sharp, with the top of the block
 * rounded to a whole pixel (y) and the glyphs at their exact x. With the block on whole pixels the layer is composited 1:1.
 *
 * Vertical: the block moves by `round(top) - top` (what the browser does anyway). Horizontal: the box moves to the whole pixel on its left and the
 * glyphs stay where they were, by growing its left padding by the same amount (`px` below solves the two linear equations from two measurements).
 */

export function snapShift(value: number): number {
  const q = Math.round(value * 64) / 64
  return Math.round(q) - value
}

const ATTR = 'data-export-pixel-align'
const PROPS = ['position', 'left', 'top', 'paddingLeft'] as const

function restore(el: HTMLElement): void {
  const saved = el.getAttribute(ATTR)
  if (saved === null) return
  try {
    const o = JSON.parse(saved) as Record<string, string>
    for (const k of PROPS) el.style[k] = o[k] ?? ''
  } catch { /* written by someone else */ }
  el.removeAttribute(ATTR)
}

let enabled = true

/** Harness/test hook. */
export function setPixelAlignEnabled(value: boolean): void {
  enabled = value
}

function identityChain(el: HTMLElement): boolean {
  for (let p: HTMLElement | null = el; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (!t || t === 'none') continue
    const m = new DOMMatrix(t)
    // a settling spring is within a few thousandths of the identity for several frames before it ends
    if (!(m.is2D && Math.abs(m.a - 1) < 0.002 && Math.abs(m.d - 1) < 0.002 && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6 && Math.abs(m.e) < 0.05 && Math.abs(m.f) < 0.05)) return false
  }
  return true
}

function firstGlyphLeft(el: HTMLElement): number | null {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!(n.textContent ?? '').trim()) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const r = range.getClientRects()
    if (r.length) return r[0].left
  }
  return null
}

/**
 * Moves `el` (a clipped-text block) onto whole pixels. Safe to call after every render (the previous result is undone first). Returns true when it
 * moved the block. Skips blocks inside a transformed ancestor (the layer is then composited through that transform anyway).
 */
export function alignClipTextBox(el: HTMLElement): boolean {
  restore(el)
  if (!enabled || typeof DOMMatrix === 'undefined' || typeof el.getBoundingClientRect !== 'function' || !identityChain(el)) return false
  const cs = getComputedStyle(el)
  const r0 = el.getBoundingClientRect()
  const dy = snapShift(r0.top)
  const saved: Record<string, string> = {}
  for (const k of PROPS) saved[k] = el.style[k]
  el.setAttribute(ATTR, JSON.stringify(saved))
  if (cs.position === 'static') el.style.position = 'relative'
  const baseTop = parseFloat(cs.top)
  const baseLeft = parseFloat(cs.left)
  const bt = Number.isNaN(baseTop) ? 0 : baseTop
  const bl = Number.isNaN(baseLeft) ? 0 : baseLeft
  el.style.top = `${+(bt + dy).toFixed(4)}px`
  // horizontal: box to the whole pixel on its left (floor), glyphs unchanged
  const g0 = firstGlyphLeft(el)
  const dx = Math.floor(r0.left + 1e-6) - r0.left
  if (g0 !== null && Math.abs(dx) > 0.005) {
    const pad0 = parseFloat(cs.paddingLeft) || 0
    const b0 = r0.left
    el.style.paddingLeft = `${pad0 + 1}px`
    const b1 = el.getBoundingClientRect().left
    const g1 = firstGlyphLeft(el)
    if (g1 !== null) {
      // b(p) - g(p) is linear in the padding p: solve b - g = target - g0 for p, then shift the whole block so the glyphs are back at g0
      const m = b1 - g1 - (b0 - g0)
      const target = r0.left + dx
      const p = Math.abs(m) > 1e-6 ? (target - b0) / m : 0
      if (Number.isFinite(p) && p >= 0 && p <= 64) {
        el.style.paddingLeft = `${+(pad0 + p).toFixed(4)}px`
        const g2 = firstGlyphLeft(el) ?? g0
        el.style.left = `${+(bl + (g0 - g2)).toFixed(4)}px`
      } else el.style.paddingLeft = saved.paddingLeft
    } else el.style.paddingLeft = saved.paddingLeft
  }
  return true
}
