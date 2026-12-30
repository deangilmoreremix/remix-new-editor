/**
 * Export-only (slice final37): CSS `text-shadow` on text that is not fully opaque.
 *
 * The web renderer (`@remotion/web-renderer`, `drawText`) paints text with a canvas: for every `text-shadow` it sets `shadowColor / shadowBlur / shadowOffset*` and calls
 * `fillText(token)`, then clears the shadow and calls `fillText(token)` once more for the fill. A canvas shadow is cast by the SHAPE THAT IS DRAWN, with its alpha
 * multiplied by the shape's alpha, and that call also paints the glyph itself. Chromium's own text painting differs in both ways (measured on rve-matrix-rain, whose
 * drop colour is `rgba(255,255,255, 0.4 .. 1)` with a white glow shadow):
 *   1. the shadow is painted at the shadow colour's own alpha, whatever the alpha of the text colour (the renderer: shadow alpha x text alpha);
 *   2. the glyph is painted once, over the shadows (the renderer: once per shadow plus once, so a translucent glyph stacks to `1 - (1 - a)^(n + 1)`).
 *
 * This module changes what the renderer's `fillText` does while a render is running (`installTextShadowAlphaFix`, called around `renderMediaOnWeb` /
 * `renderStillOnWeb`): a `fillText` with a visible canvas shadow and a plain colour fill is drawn as the shadow ONLY (the glyph in the colour with alpha 1, shifted far
 * outside the bitmap, its shadow offset shifted back by the same amount in device pixels, so the canvas casts the shadow at the shadow colour's own alpha and the body is
 * not painted); the renderer's own closing `fillText` of the same token paints the body once, at its alpha. `globalAlpha` (an element `opacity`) still applies to the
 * shadow draw, so an element fade keeps fading its shadow.
 *
 * Own canvas code that draws text with a shadow in ONE call (the masonry card canvas) runs inside `withRawCanvasText`, which leaves its calls alone.
 */

type TextCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

interface Pending {
  ctx: TextCtx
  text: string
  x: number
  y: number
  maxWidth: number | undefined
}

let rawDepth = 0
let enabled = true

/** Harness/test hook: false = the renderer's own behaviour (before), for before / after in one build. */
export function setTextShadowAlphaFixEnabled(value: boolean): void {
  enabled = value
}

/** Runs `draw` with the fix bypassed (a canvas that paints its own shadow and body in a single `fillText`). */
export function withRawCanvasText<T>(draw: () => T): T {
  rawDepth++
  try {
    return draw()
  } finally {
    rawDepth--
  }
}

/** Alpha of a canvas colour string as read back from `ctx.shadowColor` / `ctx.fillStyle` (`#rrggbb`, `rgba(r, g, b, a)`, `rgb(...)`); null for anything else. */
export function canvasColorAlpha(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/.test(v)) return 1
  const hex8 = /^#([0-9a-f]{8})$/.exec(v)
  if (hex8) return parseInt(hex8[1].slice(6), 16) / 255
  const fn = /^rgba?\(([^)]*)\)$/.exec(v)
  if (!fn) return null
  const p = fn[1].split(/[\s,/]+/).filter(Boolean)
  if (p.length < 3) return null
  if (p.length === 3) return 1
  const a = p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3])
  return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : null
}

/** The same colour with alpha 1 (`rgba(r, g, b, a)` -> `rgb(r, g, b)`, `#rrggbbaa` -> `#rrggbb`); null for anything it cannot read. */
export function opaqueCanvasColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/.test(v)) return v
  const hex8 = /^#([0-9a-f]{6})[0-9a-f]{2}$/.exec(v)
  if (hex8) return `#${hex8[1]}`
  const fn = /^rgba?\(([^)]*)\)$/.exec(v)
  if (!fn) return null
  const p = fn[1].split(/[\s,/]+/).filter(Boolean)
  return p.length >= 3 ? `rgb(${p[0]}, ${p[1]}, ${p[2]})` : null
}

/**
 * Whether a `fillText` call with this state is the renderer's "shadow pass": a visible shadow (alpha above 0 and an offset or a blur) cast by a plain colour fill.
 * Pure on its inputs so it can be unit tested without a canvas.
 */
export function isShadowPass(state: { shadowColor: unknown; shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number; fillStyle: unknown }): boolean {
  const sa = canvasColorAlpha(state.shadowColor)
  if (sa === null || sa <= 0) return false
  // A zero-blur, zero-offset shadow (CSS `0 0 0 colour`) is NOT drawn by a canvas, but Chromium's DOM text paints it as a same-shape glyph under the text (it darkens the
  // anti-aliased edge). It is still a shadow pass here: the shifted-back offset below makes the canvas cast it.
  return canvasColorAlpha(state.fillStyle) !== null
}

/** Distance (user px) the shadow-only glyph is moved outside the bitmap; larger than the bitmap plus any blur. */
export function shadowOnlyShift(canvas: { width: number; height: number }, shadowBlur: number, shadowOffset: { x: number; y: number }): number {
  return Math.ceil(2 * Math.max(canvas.width, canvas.height) + 4 * shadowBlur + Math.abs(shadowOffset.x) + Math.abs(shadowOffset.y) + 1000)
}

let pending: Pending | null = null

function flushPending(draw: (this: TextCtx, text: string, x: number, y: number, maxWidth?: number) => void): void {
  const p = pending
  pending = null
  if (!p) return
  // a shadow pass whose closing fill never came (not the renderer's pattern): paint the glyph so the text is never lost
  const c = p.ctx
  c.save()
  c.shadowColor = 'transparent'
  c.shadowBlur = 0
  c.shadowOffsetX = 0
  c.shadowOffsetY = 0
  if (p.maxWidth === undefined) draw.call(c, p.text, p.x, p.y)
  else draw.call(c, p.text, p.x, p.y, p.maxWidth)
  c.restore()
}

export type Proto = { fillText: (this: TextCtx, text: string, x: number, y: number, maxWidth?: number) => void }

export function patchFillText(proto: Proto): () => void {
  const original = proto.fillText
  proto.fillText = function patchedFillText(this: TextCtx, text: string, x: number, y: number, maxWidth?: number): void {
    if (!enabled || rawDepth > 0) {
      original.call(this, text, x, y, maxWidth as number)
      return
    }
    const shadow = isShadowPass({ shadowColor: this.shadowColor, shadowBlur: this.shadowBlur, shadowOffsetX: this.shadowOffsetX, shadowOffsetY: this.shadowOffsetY, fillStyle: this.fillStyle })
    const prev = pending
    if (prev && !(prev.ctx === this && prev.text === text && prev.x === x && prev.y === y)) flushPending(original)
    if (!shadow) {
      if (pending && pending.ctx === this && pending.text === text && pending.x === x && pending.y === y) pending = null
      if (maxWidth === undefined) original.call(this, text, x, y)
      else original.call(this, text, x, y, maxWidth)
      return
    }
    const opaque = opaqueCanvasColor(this.fillStyle)
    const canvas = this.canvas as { width: number; height: number }
    const m = this.getTransform()
    const shift = shadowOnlyShift(canvas, this.shadowBlur, { x: this.shadowOffsetX, y: this.shadowOffsetY })
    this.save()
    if (opaque) this.fillStyle = opaque
    // the glyph moves `-shift` user px along x; the shadow offset (device px, not transformed) moves back by the same device distance
    this.shadowOffsetX += m.a * shift
    this.shadowOffsetY += m.b * shift
    if (maxWidth === undefined) original.call(this, text, x - shift, y)
    else original.call(this, text, x - shift, y, maxWidth)
    this.restore()
    pending = { ctx: this, text, x, y, maxWidth }
  }
  return () => {
    flushPending(original)
    proto.fillText = original
  }
}

let installCount = 0
let restoreAll: Array<() => void> = []

/**
 * Installs the patch on both 2D context prototypes for the duration of a render and returns the function that removes it. Calls nest (the last remover restores).
 * Not available (a no-op) where there are no canvas contexts (jsdom).
 */
export function installTextShadowAlphaFix(): () => void {
  if (installCount === 0) {
    const protos: Proto[] = []
    if (typeof CanvasRenderingContext2D !== 'undefined') protos.push(CanvasRenderingContext2D.prototype as unknown as Proto)
    if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') protos.push(OffscreenCanvasRenderingContext2D.prototype as unknown as Proto)
    restoreAll = protos.map(patchFillText)
  }
  installCount++
  let done = false
  return () => {
    if (done) return
    done = true
    installCount--
    if (installCount === 0) {
      for (const r of restoreAll) r()
      restoreAll = []
    }
  }
}

/** Runs an async render with the fix installed. */
export async function withTextShadowAlphaFix<T>(render: () => Promise<T>): Promise<T> {
  const remove = installTextShadowAlphaFix()
  try {
    return await render()
  } finally {
    remove()
  }
}
