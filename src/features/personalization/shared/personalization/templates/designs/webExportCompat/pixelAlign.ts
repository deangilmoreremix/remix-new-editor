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
const PROPS = ['position', 'left', 'top', 'paddingLeft', 'paddingTop', 'marginBottom'] as const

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

/**
 * True when every transformed ancestor of `el` is a pure uniform scale plus translation (a settling spring is such a chain for its whole run; slice
 * final28 measured the layer resample on the entrance frames 14 to 30, where the group is scaled 0.86 to 1). Anything rotated / skewed / scaled unevenly
 * is left alone.
 */
function uniformScaleChain(el: HTMLElement): boolean {
  for (let p: HTMLElement | null = el; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (!t || t === 'none') continue
    const m = new DOMMatrix(t)
    if (!(m.is2D && m.a > 0 && Math.abs(m.a - m.d) < 1e-6 && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6)) return false
  }
  return true
}

function isIdentityMatrix(t: string): boolean {
  const m = new DOMMatrix(t)
  return Math.abs(m.a - 1) < 1e-6 && Math.abs(m.d - 1) < 1e-6 && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6 && Math.abs(m.e) < 1e-6 && Math.abs(m.f) < 1e-6
}

/** Product of the scales of the transformed ancestors (1 for a plain layout). */
function chainScale(el: HTMLElement): number {
  let k = 1
  for (let p: HTMLElement | null = el; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (!t || t === 'none') continue
    k *= new DOMMatrix(t).a
  }
  return k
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
  if (!enabled || typeof DOMMatrix === 'undefined' || typeof el.getBoundingClientRect !== 'function' || !uniformScaleChain(el)) return false
  const cs = getComputedStyle(el)
  const r0 = el.getBoundingClientRect()
  // the rect is in device px: a move of `d` device px is `d / k` px in the block's own (scaled) space
  const k = chainScale(el)
  // The browser rounds the block top in the space of the nearest transformed ancestor (the whole device space when there is none) and keeps its fractional
  // offsets under the scale, so the glyphs move by that rounding only (`glyphDy`, in that space). The BOX then goes to the whole device pixel above it
  // (floor) and its top padding grows by the same amount, so the layer the renderer draws for the clipped text is composited 1:1 without moving a glyph.
  let space: HTMLElement | null = null
  for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (t && t !== 'none' && !isIdentityMatrix(t)) { space = p; break }
  }
  let topLocal = r0.top
  if (space) {
    const keepT = space.style.transform
    space.style.transform = 'none'
    topLocal = el.getBoundingClientRect().top - space.getBoundingClientRect().top
    space.style.transform = keepT
  }
  const glyphDy = snapShift(topLocal)
  const boxTop = r0.top + glyphDy * k
  const boxDy = (Math.floor(boxTop + 1e-6) - boxTop) / k
  const dy = glyphDy + boxDy
  const saved: Record<string, string> = {}
  for (const key of PROPS) saved[key] = el.style[key]
  el.setAttribute(ATTR, JSON.stringify(saved))
  if (cs.position === 'static') el.style.position = 'relative'
  const baseTop = parseFloat(cs.top)
  const baseLeft = parseFloat(cs.left)
  const bt = Number.isNaN(baseTop) ? 0 : baseTop
  const bl = Number.isNaN(baseLeft) ? 0 : baseLeft
  el.style.top = `${+(bt + dy).toFixed(4)}px`
  if (Math.abs(boxDy) > 0.0005) {
    el.style.paddingTop = `${+((parseFloat(cs.paddingTop) || 0) - boxDy).toFixed(4)}px`
    el.style.marginBottom = `${+((parseFloat(cs.marginBottom) || 0) + boxDy).toFixed(4)}px`
  }
  // horizontal: box to the whole pixel on its left (floor), glyphs unchanged
  const g0 = firstGlyphLeft(el)
  const dx = (Math.floor(r0.left + 1e-6) - r0.left)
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
        el.style.left = `${+(bl + (g0 - g2) / k).toFixed(4)}px`
      } else el.style.paddingLeft = saved.paddingLeft
    } else el.style.paddingLeft = saved.paddingLeft
  }
  return true
}

const ORIGIN_ATTR = 'data-export-origin-snap'
const STAGE_ATTR = 'data-export-stage-snap'
const ORIGIN_PROPS = ['position', 'left', 'top', 'transformOrigin'] as const

function restoreOrigin(el: HTMLElement, attr = ORIGIN_ATTR): void {
  const saved = el.getAttribute(attr)
  if (saved === null) return
  try {
    const o = JSON.parse(saved) as Record<string, string>
    for (const k of ORIGIN_PROPS) el.style[k] = o[k] ?? ''
  } catch { /* written by someone else */ }
  el.removeAttribute(attr)
}

/**
 * Export only (slice final28): a browser snaps the layout box of a TRANSFORMED element to whole pixels in its parent's space (origin `round`, far edge
 * `round(origin + size)`) and resolves `transform-origin` against that snapped box; the content inside keeps its fractional offsets from the snapped
 * origin. The web renderer uses the exact box. With a 0.86 -> 1 entrance spring on a flex-centred group (scene-gradient-text-sweep) the exact and the
 * snapped box differ by up to half a pixel in both axes, which is a whole-pixel text shift on some frames (1.3 to 1.7 % of the frame instead of 0.5 %).
 *
 * Moves `el` by `round(origin) - origin` (relative offset) and pins `transform-origin` to the centre of the snapped box. Only for an element whose
 * ancestors up to `parent` are not transformed (their space is then the device space). Safe to call after every render. Returns true when it changed anything.
 */
export function snapTransformedOrigin(el: HTMLElement, mode: 'parent' | 'stage' | 'space' = 'parent'): boolean {
  const attr = mode === 'parent' ? ORIGIN_ATTR : STAGE_ATTR
  restoreOrigin(el, attr)
  const parent = el.parentElement
  if (!enabled || !parent || typeof DOMMatrix === 'undefined' || typeof el.getBoundingClientRect !== 'function') return false
  // 'space': the nearest transformed ancestor (a rigid shake layer) is the paint space; its transform and every higher one are undone while the boxes are measured
  const transformed: HTMLElement[] = []
  for (let p: HTMLElement | null = parent; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (t && t !== 'none') transformed.push(p)
  }
  if (transformed.length && mode !== 'space') return false
  if (mode === 'space' && !transformed.length) return false
  const cs = getComputedStyle(el)
  if (!cs.transform || cs.transform === 'none' || isIdentityMatrix(cs.transform)) return false
  const keep = el.style.transform
  const keepAnc = transformed.map((p) => p.style.transform)
  el.style.transform = 'none'
  transformed.forEach((p) => { p.style.transform = 'none' })
  const r = el.getBoundingClientRect()
  const pr = (mode === 'space' ? transformed.find((p) => { const m = new DOMMatrix(getComputedStyle(p).transform); return Math.abs(m.b) > 1e-6 }) ?? transformed[0] : parent).getBoundingClientRect()
  transformed.forEach((p, i) => { p.style.transform = keepAnc[i] })
  el.style.transform = keep
  const q = (v: number) => Math.round(v * 64) / 64
  // 'stage': the browser rounds the offset accumulated from the page origin (a stage centred at a fractional left inside a whole-pixel parent, or inside a
  // parent that is itself at a fractional offset), not the offset inside the parent.
  const left = mode === 'stage' ? r.left : r.left - pr.left
  const top = mode === 'stage' ? r.top : r.top - pr.top
  const l2 = Math.round(q(left))
  const t2 = Math.round(q(top))
  const w2 = Math.round(q(left + r.width)) - l2
  const h2 = Math.round(q(top + r.height)) - t2
  const dx = l2 - left
  const dy = t2 - top
  const saved: Record<string, string> = {}
  for (const k of ORIGIN_PROPS) saved[k] = el.style[k]
  el.setAttribute(attr, JSON.stringify(saved))
  if (cs.position === 'static') el.style.position = 'relative'
  const bl = parseFloat(cs.left)
  const bt = parseFloat(cs.top)
  el.style.left = `${+((Number.isNaN(bl) ? 0 : bl) + dx).toFixed(4)}px`
  el.style.top = `${+((Number.isNaN(bt) ? 0 : bt) + dy).toFixed(4)}px`
  // only the default `50% 50%` is re-pinned (to the centre of the snapped box); an explicit origin keeps its value
  const [ox, oy] = cs.transformOrigin.split(' ').map((v) => parseFloat(v))
  if (Math.abs(ox - r.width / 2) < 0.01 && Math.abs(oy - r.height / 2) < 0.01) el.style.transformOrigin = `${+(w2 / 2).toFixed(4)}px ${+(h2 / 2).toFixed(4)}px`
  return true
}

/**
 * Rotated stage transforms (slice final35): `off` = a rotated or skewed element is left alone (final31); `all` (default) = it is snapped like a scaled one (the
 * browser rounds the paint offset of any transformed box, rotation included; measured on rve-polaroid-frame 0.36 -> 0.18 %); `wide` = only when it spans most of the design.
 */
export type RotatedStageSnapMode = 'off' | 'all' | 'wide'
let rotatedStageSnapMode: RotatedStageSnapMode = 'all'

export function setRotatedStageSnapMode(mode: RotatedStageSnapMode): void {
  rotatedStageSnapMode = mode
}

export function rotatedStageSnapModeValue(): RotatedStageSnapMode {
  return rotatedStageSnapMode
}

/**
 * Where a scaled box sits: `none` = no transformed ancestor (the page is its space), `rigid` = every transformed ancestor is a rotation plus translation
 * (a camera shake layer; a browser then snaps the box in that layer's space, slice final50), `blocked` = any other ancestor transform (left alone).
 */
let spaceSnapEnabled = true
let spaceSnapMoves = 0
/** Harness/test hook: false = a scaled box under a rotated (shake) layer keeps the exact layout box (the behaviour before slice final50). */
export function setSpaceSnapEnabled(value: boolean): void { spaceSnapEnabled = value }
/** Harness hook: how many boxes were snapped in a rotated layer's space since the page loaded (a design with 0 is unaffected by the rule). */
export function spaceSnapMoveCount(): number { return spaceSnapMoves }

export function underRigidSpace(el: HTMLElement): 'none' | 'rigid' | 'blocked' {
  let any = false
  for (let p = el.parentElement; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (!t || t === 'none') continue
    const m = new DOMMatrix(t)
    if (!m.is2D || Math.abs(m.a - m.d) > 1e-3 || Math.abs(m.b + m.c) > 1e-3 || Math.abs(m.a * m.a + m.b * m.b - 1) > 1e-3) return 'blocked'
    if (Math.abs(m.b) > 1e-6) any = true
    else if (m.e !== 0 || m.f !== 0 || Math.abs(m.a - 1) > 1e-6) return 'blocked'
  }
  return any ? 'rigid' : 'none'
}

const STAGE_MIN_SCALE_DELTA = 0.05
const STAGE_MIN_SPAN = 0.8

/**
 * Export only (slice final31): the stage correction of final28 (a browser rounds the paint offset of a transformed element to whole pixels) applied to every
 * scaled stage / scaled block under `root`, wherever an adapter or a frozen upstream (`PixelStage`: a 360 x 640 scene at `scale(1.6875)` centred at
 * `left: 656.25`) puts a uniformly scaled element at a fractional position. Only elements whose transform is a scale (not 1) without rotation or skew and that have
 * no transformed ancestor are moved; everything it wrote is undone first, so an element that stops being scaled (a settled spring) is back where it was.
 * Returns how many elements were moved.
 */
export function snapStageTransforms(root: HTMLElement): number {
  if (!enabled || typeof DOMMatrix === 'undefined') return 0
  const all = Array.from(root.querySelectorAll<HTMLElement>('*'))
  for (const el of all) if (el.hasAttribute(STAGE_ATTR)) restoreOrigin(el, STAGE_ATTR)
  let moved = 0
  for (const el of all) {
    if (el.hasAttribute(ORIGIN_ATTR) || el instanceof SVGElement) continue
    const t = getComputedStyle(el).transform
    if (!t || t === 'none') continue
    const m = new DOMMatrix(t)
    const rotated = Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6
    if (!m.is2D || (rotated && rotatedStageSnapMode === 'off')) continue
    const space = underRigidSpace(el)
    if (space === 'blocked' || (space === 'rigid' && !spaceSnapEnabled)) continue
    if (!rotated && (m.a <= 0 || m.d <= 0 || (Math.abs(m.a - 1) < 1e-6 && Math.abs(m.d - 1) < 1e-6))) continue // a pure translation does not start a snapping space (final28)
    if (rotated && m.a * m.d - m.b * m.c <= 0) continue // a mirrored element: not handled
    if (rotated && rotatedStageSnapMode === 'wide') {
      const rr = root.getBoundingClientRect()
      const er = el.getBoundingClientRect()
      if (!(er.width >= STAGE_MIN_SPAN * rr.width || er.height >= STAGE_MIN_SPAN * rr.height)) continue
    }
    // A stage is scaled well away from 1, or spans most of the design: a small card riding a spring around 1 is NOT moved (measured on rve-gallery-grid 9:16 frame 30:
    // 0.83 % -> 0.93 %: only the origin moves, the card's own edges would also need the snapped size).
    if (!rotated && Math.abs(m.a - 1) < STAGE_MIN_SCALE_DELTA && Math.abs(m.d - 1) < STAGE_MIN_SCALE_DELTA) {
      const rr = root.getBoundingClientRect()
      const er = el.getBoundingClientRect()
      if (!(er.width >= STAGE_MIN_SPAN * rr.width || er.height >= STAGE_MIN_SPAN * rr.height)) continue
    }
    if (snapTransformedOrigin(el, space === 'rigid' ? 'space' : 'stage')) { moved++; if (space === 'rigid') spaceSnapMoves++ }
  }
  return moved
}
