import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../../preview/textLayout'
import { clampBlockTop, clampOffsetToFrame, fitCaptionLine, nominalCaptionTop } from '../captionFit'
import { clearCaptions, plainCaptionBand } from '../captionReflow'
import { rectsOverlap } from '../studioClearance'
import { layerBlockers } from '../captionBlockers'
import { createLayer } from '../../preview/presets'
import { DEFAULT_CAPTION_STYLE, MIN_CAPTION_SIZE, normalizeCaptions, type CaptionSettings } from '../../preview/captions'

// A deterministic "real" font: every glyph is 0.5em wide.
const fixed: TextMeasurer = (text, _f, size) => text.length * size * 0.5
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

const style = (over: object = {}) => ({ ...DEFAULT_CAPTION_STYLE, uppercase: false, letterSpacing: 0, ...over })
const TEXT = 'We fix heating and cooling the same day you call us'

describe('fitCaptionLine', () => {
  it('draws at the size asked for when there is no line limit, however tall it wraps', () => {
    const fit = fitCaptionLine(TEXT, style({ size: 0.08 }), undefined, 1080, 1920)
    expect(fit.fontPx).toBe(fit.requestedPx)
    expect(fit.layout.lineCount).toBeGreaterThan(2)
  })
  it('shrinks to wrap into at most maxLines, using the shared layout engine', () => {
    const free = fitCaptionLine(TEXT, style({ size: 0.08 }), undefined, 1080, 1920)
    const two = fitCaptionLine(TEXT, style({ size: 0.08, maxLines: 2 }), undefined, 1080, 1920)
    expect(two.layout.lineCount).toBeLessThanOrEqual(2)
    expect(two.fontPx).toBeLessThan(free.fontPx)
    expect(two.fontPx).toBeGreaterThanOrEqual(Math.round(1920 * MIN_CAPTION_SIZE))
  })
  it('never goes below the readable floor, and then reports the overflow instead of shrinking forever', () => {
    const fit = fitCaptionLine(TEXT.repeat(6), style({ size: 0.08, maxLines: 1 }), undefined, 1080, 1920)
    expect(fit.fontPx).toBe(Math.round(1920 * MIN_CAPTION_SIZE))
    expect(fit.layout.overflow).toBe(true)
  })
  it('leaves a short line that already fits alone', () => {
    const fit = fitCaptionLine('Call us', style({ size: 0.06, maxLines: 1 }), undefined, 1080, 1920)
    expect(fit.fontPx).toBe(fit.requestedPx)
    expect(fit.layout.shrunk).toBe(false)
  })
  it('lays out right-to-left text and reports its direction', () => {
    const fit = fitCaptionLine('مرحبا بكم في خدمتنا الجديدة اليوم', style({ size: 0.06, maxLines: 2 }), 'ar', 1080, 1920)
    expect(fit.layout.rtl).toBe(true)
  })
  it('keeps maxLines through save and load and ignores nonsense', () => {
    expect(normalizeCaptions({ enabled: true, cues: [], style: { maxLines: 2.4 } })!.style.maxLines).toBe(2)
    expect(normalizeCaptions({ enabled: true, cues: [], style: { maxLines: 99 } })!.style.maxLines).toBe(6)
    expect(normalizeCaptions({ enabled: true, cues: [], style: { maxLines: 0 } })!.style.maxLines).toBeUndefined()
    expect(normalizeCaptions({ enabled: true, cues: [], style: {} })!.style.maxLines).toBeUndefined()
  })
})

describe('clearCaptions: no clear height at the size asked for', () => {
  const W = 1080, H = 1920
  const brand = { businessName: 'Acme', headline: 'Hello', offer: 'Save big', cta: 'Book online today', phone: '', website: '', logoUrl: '', productUrl: '', serviceUrl: '', tagline: '' } as never
  const block = (kind: Parameters<typeof createLayer>[0], y: number, scale = 0.05) => ({ ...createLayer(kind), x: 0.5, y, scale, visible: true, startFrame: 0, endFrame: 150 })
  // Blockers in the middle and lower part, leaving only a band at the top that a tall caption does not quite fit.
  const layers = [block('headline', 0.45), block('offer', 0.6), block('cta', 0.78, 0.045)]
  const geo = { width: W, height: H, fps: 30, layers }
  const caps = (over: object = {}): CaptionSettings => ({ enabled: true, cues: [{ id: 'c', start: 0, end: 5, text: TEXT }], style: style({ size: 0.075, position: 'bottom', ...over }) })
  const covered = (c: CaptionSettings, y?: number) => {
    const band = plainCaptionBand(c, W, H, y)!
    return layerBlockers(layers, brand, W, H, [{ startFrame: 0, endFrame: 150 }]).some((b) => rectsOverlap(band, b))
  }

  it('makes the captions smaller until a clear place exists, and the result is clear', () => {
    const c = caps()
    expect(covered(c)).toBe(true)
    const out = clearCaptions(c, brand, geo)!
    expect(out).not.toBe(c)
    expect(out.style.size).toBeLessThan(c.style.size)
    expect(out.style.size).toBeLessThanOrEqual(c.style.size)
    expect(out.style.size).toBeGreaterThanOrEqual(MIN_CAPTION_SIZE)
    expect(covered(out, out.style.positionY)).toBe(false)
  })
  it('leaves the captions exactly as they were when even the smallest size has no clear place', () => {
    const wall = Array.from({ length: 10 }, (_, i) => block('headline', 0.05 + i * 0.1, 0.2))
    const c = caps()
    expect(clearCaptions(c, brand, { ...geo, layers: wall })).toBe(c)
  })
  it('never shrinks captions the customer placed', () => {
    const pinned = caps({ positionY: 0.3 })
    expect(clearCaptions(pinned, brand, geo)).toBe(pinned)
    expect(clearCaptions(caps({ keepClear: false }), brand, geo)!.style.size).toBe(0.075)
  })
  it('does nothing when nothing is covered', () => {
    const c = caps()
    expect(clearCaptions(c, brand, { ...geo, layers: [block('cta', 0.1)] })).toBe(c)
  })
})

describe('caption offset stays on the frame', () => {
  it('limits an offset that would push the line off the bottom or the top, and leaves a small one alone', () => {
    const H = 1080
    const fit = fitCaptionLine('Hello there', style({ size: 0.055 }), undefined, 1920, H)
    const top = nominalCaptionTop({ position: 'bottom' }, fit, H)
    const h = fit.layout.heightPx + fit.padY
    expect(top + h).toBeCloseTo(H - Math.round(H * 0.07), 3)
    expect(clampOffsetToFrame(20, top, h, H)).toBe(20)
    expect(top + clampOffsetToFrame(500, top, h, H) + h).toBeCloseTo(H * 0.98, 3) // pushed down: stops at the safe area
    expect(top + clampOffsetToFrame(-5000, top, h, H)).toBeCloseTo(H * 0.02, 3) // pushed up: likewise
  })
  it('places a dragged height by its centre', () => {
    const fit = fitCaptionLine('Hello there', style({ size: 0.055 }), undefined, 1920, 1080)
    const h = fit.layout.heightPx + fit.padY
    expect(nominalCaptionTop({ position: 'bottom', positionY: 0.5 }, fit, 1080) + h / 2).toBeCloseTo(540, 3)
  })
})

describe('a dragged caption height keeps the block inside the 2% safe margin (slice stage2)', () => {
  const H = 1080
  it('clampBlockTop limits the block, not its centre', () => {
    expect(clampBlockTop(0.96 * H - 80, 160, H)).toBeCloseTo(H * 0.98 - 160, 6) // centre at the 96% limit with a 160 px block: pulled up
    expect(clampBlockTop(0.04 * H - 80, 160, H)).toBeCloseTo(H * 0.02, 6)
    expect(clampBlockTop(300, 160, H)).toBe(300) // already inside: untouched
    expect(clampBlockTop(10, 2000, H)).toBeCloseTo(H * 0.02, 6) // taller than the frame: starts at the margin
  })
  it('nominalCaptionTop applies it for positionY and leaves the top / middle / bottom places alone', () => {
    const fit = { fontPx: 60, layout: { heightPx: 216 }, padY: 0 } as never
    expect(nominalCaptionTop({ position: 'bottom', positionY: 0.96 }, fit, H) + 216).toBeCloseTo(H * 0.98, 6)
    expect(nominalCaptionTop({ position: 'bottom', positionY: 0.04 }, fit, H)).toBeCloseTo(H * 0.02, 6)
    expect(nominalCaptionTop({ position: 'bottom' }, fit, H)).toBe(H - Math.round(H * 0.07) - 216)
  })
})
