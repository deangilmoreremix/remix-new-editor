/**
 * Export only (slice final25): reproduces how a browser pixel-snaps the VERTICAL position of text inside a scaled (transformed) stage, which the web
 * renderer does not do (it draws every glyph at the exact fractional position).
 *
 * Measured (docs/remotion-upgrade/slice-final25.md): Chromium rounds the top of a text block to a whole pixel of the LOCAL space of the nearest
 * ancestor whose transform is not the identity (half up), the horizontal position is not rounded. In a stage scaled by 1.776 that is up to 0.9
 * device px, which outlines every glyph in the difference image. final23 looked for the transformed ancestor with `transform !== 'none'`, which
 * picks a `matrix(1, 0, 0, 1, 0, 0)` wrapper (the CTA card of social-reel) whose own offset is fractional; the real space is the scaled stage
 * above it. With that ancestor the rule predicts the measured shifts of the four CTA-card texts (0.92 / 1.00 / 0.54 / 1.00 px measured, 0.89 / 0.89
 * / 0.89 / n.a. predicted) and the avatar letter (0.75 measured, 0.89 predicted).
 *
 * `snapDeltaY` is the pure rule; `applyExportLocalSnap` measures the live layout and moves each text block with a relative offset.
 */

/**
 * Distance (in the local space) the text block has to move to sit where the browser paints it: `round(top) - top`. The browser works in LayoutUnits
 * (1/64 px) and rounds half up, while a measured rect carries float noise (517.4999 for 517.5): the position is put on the 1/64 grid first.
 */
export function snapDeltaY(localTop: number): number {
  const q = Math.round(localTop * 64) / 64
  return Math.round(q) - localTop
}

/** True for `none` and for a matrix that does nothing (translate 0, scale 1): such an element does not start a new snapping space. */
export function isIdentityTransform(value: string | null | undefined): boolean {
  if (!value || value === 'none') return true
  const m = /^matrix\(([^)]*)\)$/.exec(value.trim())
  if (!m) return false
  const n = m[1].split(',').map((v) => parseFloat(v))
  if (n.length !== 6 || n.some((v) => Number.isNaN(v))) return false
  const [a, b, c, d, e, f] = n
  const eps = 1e-6
  return Math.abs(a - 1) < eps && Math.abs(d - 1) < eps && Math.abs(b) < eps && Math.abs(c) < eps && Math.abs(e) < eps && Math.abs(f) < eps
}

/**
 * True for a matrix that only translates (scale 1, no rotation): measured in slice final28 (social-reel info card, FadeIn `translateY`): a browser
 * does NOT start a new snapping space at such a node, it rounds the layout position in the space above and adds the translation afterwards.
 */
export function isTranslateOnly(value: string | null | undefined): boolean {
  if (!value || value === 'none') return true
  const m = /^matrix\(([^)]*)\)$/.exec(value.trim())
  if (!m) return false
  const n = m[1].split(',').map((v) => parseFloat(v))
  if (n.length !== 6 || n.some((v) => Number.isNaN(v))) return false
  const eps = 1e-6
  return Math.abs(n[0] - 1) < eps && Math.abs(n[3] - 1) < eps && Math.abs(n[1]) < eps && Math.abs(n[2]) < eps
}

const ATTR = 'data-export-local-snap'

interface Saved {
  position: string
  top: string
  left: string
  appliedPosition: string
  appliedTop: string
  appliedLeft: string
}

function restoreAll(root: Element): void {
  root.querySelectorAll<HTMLElement>(`[${ATTR}]`).forEach((el) => {
    try {
      const s = JSON.parse(el.getAttribute(ATTR) ?? 'null') as Saved | null
      if (s) {
        // only undo what is still OUR value: if React wrote a newer inline value in between it stays
        if (el.style.top === s.appliedTop) el.style.top = s.top
        if (el.style.left === s.appliedLeft) el.style.left = s.left
        if (el.style.position === s.appliedPosition) el.style.position = s.position
      }
    } catch { /* attribute written by someone else */ }
    el.removeAttribute(ATTR)
  })
}

/** The nearest element (`el` itself included, `stop` excluded) whose transform scales / rotates (a pure translation is not a snapping space), else null. */
function snapSpace(el: HTMLElement, stop: Element | null): HTMLElement | null {
  for (let p: HTMLElement | null = el; p && p !== stop; p = p.parentElement) {
    if (!isTranslateOnly(getComputedStyle(p).transform)) return p
  }
  return null
}

/** Runs `fn` with the transform of every translate-only element between `el` (included) and `space` (excluded) switched off: their translation is added after the browser's rounding. */
function withoutTranslations<T>(el: HTMLElement, space: HTMLElement, fn: () => T): T {
  const kept: Array<[HTMLElement, string]> = []
  for (let p: HTMLElement | null = el; p && p !== space; p = p.parentElement) {
    if (p.style.transform && getComputedStyle(p).transform !== 'none') { kept.push([p, p.style.transform]); p.style.transform = 'none' }
  }
  try { return fn() } finally { for (const [p, t] of kept) p.style.transform = t }
}

/** Product of the x scale of every transformed ancestor above `node` (pure scale/translate chains; anything else gives null = leave alone). */
function ancestorScale(node: HTMLElement): number | null {
  let k = 1
  for (let p = node.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const t = getComputedStyle(p).transform
    if (!t || t === 'none') continue
    const m = new DOMMatrix(t)
    if (m.b !== 0 || m.c !== 0 || !(m.a > 0) || Math.abs(m.a - m.d) > 1e-6) return null
    k *= m.a
  }
  return k
}

/** The first non-blank text node the element owns (not inside `style` / `script`). */
function firstOwnText(el: Element): Text | null {
  if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') return null
  for (const n of Array.from(el.childNodes)) if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '') return n as Text
  return null
}

let enabled = true
let boxesEnabled = true

/** Harness/test hook: switch only the box snapping on or off (text snapping stays as set). */
export function setExportLocalBoxSnapEnabled(value: boolean): void {
  boxesEnabled = value
}

const BOX_ATTR = 'data-export-local-snap-box'
const BOX_PROPS = ['position', 'left', 'top', 'width', 'height', 'marginRight', 'marginBottom', 'flexShrink', 'boxSizing'] as const

/** Snapped box edges in the local space: origin rounded, far edge `round(origin + size)` (Chromium's pixel snapping), all on the 1/64 grid first. */
export function snapEdge(origin: number, size: number): { origin: number; size: number } {
  const q = (v: number) => Math.round(v * 64) / 64
  const o = Math.round(q(origin))
  return { origin: o, size: Math.round(q(origin + size)) - o }
}

function restoreBoxes(root: Element): void {
  root.querySelectorAll<HTMLElement>(`[${BOX_ATTR}]`).forEach((el) => {
    try {
      const o = JSON.parse(el.getAttribute(BOX_ATTR) ?? 'null') as Record<string, string> | null
      if (o) for (const k of BOX_PROPS) el.style[k] = o[k] ?? ''
    } catch { /* attribute written by someone else */ }
    el.removeAttribute(BOX_ATTR)
  })
}

/** Does the element paint a box of its own (a background colour or gradient, a border, a picture)? */
function paintsBox(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  if (el.tagName === 'IMG' || el.tagName === 'CANVAS') return true
  const bg = cs.backgroundColor
  if (bg && bg !== 'transparent' && !/^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)$/.test(bg)) return true
  if (cs.backgroundImage && cs.backgroundImage !== 'none') return true
  return parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0
}

const px = (v: number) => `${+v.toFixed(4)}px`

/**
 * Gives every painted box under `root` (not the snapping spaces themselves) the box a browser paints for it: snapped in the local space of the nearest
 * non-identity transformed ancestor. Elements are handled top-down on the live layout, so a box moved by its parent is measured where it now is.
 * Position by a relative offset, size by explicit px (border-box) with `flex-shrink: 0` and negative margins so siblings keep their places.
 */
function applyBoxes(root: HTMLElement, stop: Element | null): number {
  let n = 0
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || !paintsBox(el, cs)) continue
    const own = !isIdentityTransform(cs.transform)
    const parent = el.parentElement
    if (!parent) continue
    const space = snapSpace(parent, stop)
    if (!space) continue
    const kp = ancestorScale(space)
    if (kp === null) continue
    const keepSpace = space.style.transform
    const keepOwn = el.style.transform
    space.style.transform = 'none'
    if (own) el.style.transform = 'none'
    const { sr, er } = withoutTranslations(parent, space, () => ({ sr: space.getBoundingClientRect(), er: el.getBoundingClientRect() }))
    space.style.transform = keepSpace
    if (own) el.style.transform = keepOwn
    const left = (er.left - sr.left) / kp
    const top = (er.top - sr.top) / kp
    const w = er.width / kp
    const h = er.height / kp
    if (!(w > 0) || !(h > 0)) continue
    const sx = snapEdge(left, w)
    const sy = snapEdge(top, h)
    const dx = sx.origin - left, dy = sy.origin - top, dw = sx.size - w, dh = sy.size - h
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(dw) < 0.01 && Math.abs(dh) < 0.01) continue
    const saved: Record<string, string> = {}
    for (const k of BOX_PROPS) saved[k] = el.style[k]
    el.setAttribute(BOX_ATTR, JSON.stringify(saved))
    if (cs.position === 'static') el.style.position = 'relative'
    const baseLeft = parseFloat(cs.left)
    const baseTop = parseFloat(cs.top)
    if (cs.position !== 'static' && cs.position !== 'relative' && (Number.isNaN(baseLeft) || Number.isNaN(baseTop))) { restoreOne(el, saved); continue }
    el.style.left = px((Number.isNaN(baseLeft) ? 0 : baseLeft) + dx)
    el.style.top = px((Number.isNaN(baseTop) ? 0 : baseTop) + dy)
    if ((Math.abs(dw) >= 0.01 || Math.abs(dh) >= 0.01)) {
      el.style.boxSizing = 'border-box'
      el.style.width = px(w + dw)
      el.style.height = px(h + dh)
      el.style.flexShrink = '0'
      el.style.marginRight = px((parseFloat(cs.marginRight) || 0) - dw)
      el.style.marginBottom = px((parseFloat(cs.marginBottom) || 0) - dh)
    }
    n++
  }
  return n
}

function restoreOne(el: HTMLElement, saved: Record<string, string>): void {
  for (const k of BOX_PROPS) el.style[k] = saved[k] ?? ''
  el.removeAttribute(BOX_ATTR)
}

/** Harness/test hook: switch the correction off to compare before / after in the same build. */
export function setExportLocalSnapEnabled(value: boolean): void {
  enabled = value
}

/**
 * Moves every text block under `root` to where the browser paints it (see the header). Safe to call every frame (the previous result is undone
 * first). Returns the number of blocks moved. Blocks with no transformed ancestor (nothing is snapped in a plain layout) or whose ancestors are
 * rotated / skewed / scaled unevenly are left alone.
 */
export function applyExportLocalSnap(root: HTMLElement): number {
  restoreAll(root)
  restoreBoxes(root)
  if (!enabled || typeof DOMMatrix === 'undefined' || typeof root.getBoundingClientRect !== 'function') return 0
  const stop = root.parentElement
  /** Top of the text's first line in the local space of its snapping space, in that space's px; null when it has none. */
  const measure = (el: HTMLElement, text: Text): { node: HTMLElement; top: number; left: number } | null => {
    const node = snapSpace(el, stop)
    if (!node) return null
    const kp = ancestorScale(node)
    if (kp === null) return null
    const keep = node.style.transform
    node.style.transform = 'none'
    const { nr, er } = withoutTranslations(el, node, () => {
      const nr = node.getBoundingClientRect()
      // the text's own box (first line): its top is the line box top plus a whole half-leading, so rounding it is rounding the line box
      const range = document.createRange()
      range.selectNodeContents(text)
      const rects = range.getClientRects()
      return { nr, er: rects.length > 0 ? rects[0] : range.getBoundingClientRect() }
    })
    node.style.transform = keep
    return { node, top: (er.top - nr.top) / kp, left: (er.left - nr.left) / kp }
  }
  const texts: Array<{ el: HTMLElement; text: Text; before: number; beforeLeft: number }> = []
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    const text = firstOwnText(el)
    if (!text) continue
    const m = measure(el, text)
    if (m) texts.push({ el, text, before: m.top, beforeLeft: m.left })
  }
  // Boxes first; the text rounds the position it had in the browser's layout (before the box sizes were changed), measured again where it sits now.
  if (boxesEnabled) applyBoxes(root, stop)
  const planned: Array<{ el: HTMLElement; delta: number; deltaX: number }> = []
  for (const { el, text, before, beforeLeft } of texts) {
    const now = measure(el, text)
    if (!now) continue
    const delta = snapDeltaY(before) + (before - now.top)
    // the horizontal position is not rounded: a box resized above it must not move it
    const deltaX = beforeLeft - now.left
    if (Math.abs(delta) >= 0.01 || Math.abs(deltaX) >= 0.01) planned.push({ el, delta, deltaX })
  }
  // a moved ancestor carries its descendants along: each block only needs the difference to what it already inherited
  const applied = new Map<HTMLElement, { x: number; y: number }>()
  let moved = 0
  for (const { el, delta, deltaX } of planned) {
    let ix = 0
    let iy = 0
    for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
      const a = applied.get(p)
      if (a) { ix += a.x; iy += a.y }
    }
    const extraY = delta - iy
    const extraX = deltaX - ix
    applied.set(el, { x: extraX, y: extraY })
    if (Math.abs(extraY) < 0.005 && Math.abs(extraX) < 0.005) continue
    const cs = getComputedStyle(el)
    const baseTop = parseFloat(cs.top)
    const baseLeft = parseFloat(cs.left)
    if (cs.position !== 'static' && cs.position !== 'relative' && (Number.isNaN(baseTop) || Number.isNaN(baseLeft))) continue
    const saved: Saved = { position: el.style.position, top: el.style.top, left: el.style.left, appliedPosition: cs.position === 'static' ? 'relative' : el.style.position, appliedTop: '', appliedLeft: '' }
    if (cs.position === 'static') el.style.position = 'relative'
    saved.appliedTop = `${+((Number.isNaN(baseTop) ? 0 : baseTop) + extraY).toFixed(4)}px`
    saved.appliedLeft = `${+((Number.isNaN(baseLeft) ? 0 : baseLeft) + extraX).toFixed(4)}px`
    el.style.top = saved.appliedTop
    el.style.left = saved.appliedLeft
    el.setAttribute(ATTR, JSON.stringify(saved))
    moved++
  }
  return moved
}
