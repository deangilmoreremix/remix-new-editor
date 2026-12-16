import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blockTop, isRtlText, layoutText, resolvePhysicalAlign, setTextMeasurer, type TextFont, type TextMeasurer } from '../textLayout'
import { layerTextLayout, toBox, createLayer } from '../presets'
import { layerBoxMetrics } from '../../guided/overlayGeometry'
import { fitEndCardText } from '../endCardFit'
import { textAlignFor } from '../textStyle'

const FONT: TextFont = { family: 'Test', weight: 800, letterSpacingEm: 0 }

/** A deterministic "real" font: letters 0.5em, capitals 0.7em, spaces 0.25em, CJK 1em. Not the 0.55 estimate, so tests prove measurement is used. */
const fixed: TextMeasurer = (text, _font, size) => {
  let em = 0
  for (const ch of text) em += ch === ' ' ? 0.25 : /[぀-鿿가-힯]/.test(ch) ? 1 : /[A-Z]/.test(ch) ? 0.7 : 0.5
  return em * size
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

const base = { fontSizePx: 100, font: FONT, lineHeight: 1.1 }

describe('layoutText', () => {
  it('measures with the real font, not the 0.55 estimate', () => {
    const r = layoutText({ ...base, text: 'abcd', maxWidthPx: 1000 })
    expect(r.source).toBe('measured')
    expect(r.widthPx).toBeCloseTo(200)
    expect(r.lineCount).toBe(1)
    expect(r.heightPx).toBeCloseTo(110)
  })
  it('wraps greedily at word boundaries and keeps explicit line breaks', () => {
    const r = layoutText({ ...base, text: 'aaaa bbbb cccc', maxWidthPx: 450, autoFit: false })
    expect(r.lines).toEqual(['aaaa bbbb', 'cccc'])
    expect(layoutText({ ...base, text: 'one\ntwo', maxWidthPx: 1000 }).lines).toEqual(['one', 'two'])
  })
  it('reduces the font so an unbreakable URL fits, down to the floor, instead of breaking mid-word', () => {
    const url = 'www.averyveryverylongcompanyname.com'
    const r = layoutText({ ...base, text: url, maxWidthPx: 1000 })
    expect(r.shrunk).toBe(true)
    expect(r.lineCount).toBe(1)
    expect(r.widthPx).toBeLessThanOrEqual(1000.01)
    expect(r.fontSizePx).toBeGreaterThanOrEqual(55)
  })
  it('reports overflow and splits by grapheme when even the minimum size cannot fit', () => {
    const r = layoutText({ ...base, text: 'x'.repeat(80), maxWidthPx: 300 })
    expect(r.overflow).toBe(true)
    expect(r.fontSizePx).toBe(55)
    expect(r.lineCount).toBeGreaterThan(1)
    expect(r.warnings).toContain('unbreakable-text-wider-than-box')
  })
  it('honors maxLines by shrinking', () => {
    const r = layoutText({ ...base, text: 'aaaa bbbb cccc dddd', maxWidthPx: 450, maxLines: 2 })
    expect(r.lineCount).toBeLessThanOrEqual(2)
  })
  it('honors maxHeight by shrinking', () => {
    const r = layoutText({ ...base, text: 'aaaa bbbb cccc dddd', maxWidthPx: 450, maxHeightPx: 160 })
    expect(r.heightPx).toBeLessThanOrEqual(160.01)
  })
  it('wraps CJK at word boundaries and never splits an emoji or a combined character', () => {
    const cjk = layoutText({ ...base, text: '東京都千代田区丸の内一丁目', maxWidthPx: 500, autoFit: false })
    expect(cjk.lineCount).toBeGreaterThan(1)
    const emoji = layoutText({ ...base, fontSizePx: 100, text: '👨‍👩‍👧‍👦'.repeat(6), maxWidthPx: 250, autoFit: false })
    for (const line of emoji.lines) expect(line).toMatch(/^(?:👨‍👩‍👧‍👦)+$/u)
  })
  it('is cached and invalidated by a new measurer', () => {
    const a = layoutText({ ...base, text: 'abcd', maxWidthPx: 1000 })
    expect(layoutText({ ...base, text: 'abcd', maxWidthPx: 1000 })).toBe(a)
    setTextMeasurer((t, _f, s) => t.length * s)
    expect(layoutText({ ...base, text: 'abcd', maxWidthPx: 1000 }).widthPx).toBeCloseTo(400)
  })
  it('falls back to the estimate, without shrinking, when nothing can be measured', () => {
    setTextMeasurer(() => null)
    const r = layoutText({ ...base, text: 'x'.repeat(40), maxWidthPx: 500 })
    expect(r.source).toBe('estimated')
    expect(r.shrunk).toBe(false)
    expect(r.fontSizePx).toBe(100)
  })
})

describe('alignment helpers', () => {
  it('detects direction and resolves start/end', () => {
    expect(isRtlText('שלום עולם')).toBe(true)
    expect(isRtlText('مرحبا')).toBe(true)
    expect(isRtlText('Hello שלום')).toBe(false)
    expect(isRtlText('123 שלום')).toBe(true)
    expect(resolvePhysicalAlign('start', true)).toBe('right')
    expect(resolvePhysicalAlign('end', true)).toBe('left')
    expect(resolvePhysicalAlign('start', false)).toBe('left')
  })
  it('anchors a text block at its top, middle or bottom', () => {
    expect(blockTop(500, 200, 20, undefined)).toBe(480)
    expect(blockTop(500, 200, 20, 'middle')).toBe(400)
    expect(blockTop(500, 200, 20, 'bottom')).toBe(300)
    expect(blockTop(50, 200, 20, 'bottom')).toBe(0)
  })
  it('an explicit alignment overrides the automatic one; absent keeps the old behavior', () => {
    const box = { leftPx: 10, widthPx: 500 }
    expect(textAlignFor({ x: 0.5, textAlign: 'right' }, box, 1920)).toBe('right')
    expect(textAlignFor({ x: 0.5, textAlign: 'start' }, box, 1920, 'שלום')).toBe('right')
    expect(textAlignFor({ x: 0.5 }, box, 1920)).toBe('center')
  })
})

describe('layer geometry uses the measured layout', () => {
  const headline = { ...createLayer('headline'), text: 'Smith & Sons Plumbing', scale: 0.08 }
  it('toBox, layerBoxMetrics and layerTextLayout agree', () => {
    const lay = layerTextLayout(headline, 1920, 1080)
    const box = toBox(headline, 1920, 1080, undefined)
    const metrics = layerBoxMetrics(headline, 1920, 1080)
    expect(lay.source).toBe('measured')
    expect(box.fontSizePx).toBe(lay.fontSizePx)
    expect(box.heightPx).toBe(Math.round(lay.heightPx))
    expect(metrics.heightPx).toBe(box.heightPx)
    expect(metrics.widthPx).toBe(box.widthPx)
    // One line, and the box keeps its historical width (never narrower than the text), so saved projects place and align as before.
    expect(lay.lineCount).toBe(1)
    expect(box.widthPx).toBeGreaterThanOrEqual(Math.ceil(lay.widthPx))
  })
  it('uses each role\'s own line height for the selection box', () => {
    const tag = { ...createLayer('tagline'), text: 'one\ntwo', scale: 0.05 }
    const m = layerBoxMetrics(tag, 1920, 1080)
    expect(m.heightPx).toBe(Math.round(m.fontSizePx * 1.25 * 2))
  })
  it('vertical anchor moves the block, top keeps the old placement', () => {
    const l = { ...headline, y: 0.5, text: 'aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj kkkk llll', scale: 0.1 }
    const top = toBox(l, 1920, 1080)
    const mid = toBox({ ...l, verticalAlign: 'middle' }, 1920, 1080)
    expect(top.topPx).toBe(Math.round(540 - top.fontSizePx / 2))
    expect(Math.abs(mid.topPx - (540 - (mid.heightPx as number) / 2))).toBeLessThanOrEqual(1)
  })
  it('a long business name shrinks to fit the end card, a short one keeps the design size', () => {
    const short = fitEndCardText('name', 'Acme', 1920, 1080)
    expect(short.fontSizePx).toBe(Math.round(1080 * 0.055))
    const long = fitEndCardText('name', 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors Incorporated', 1920, 1080)
    expect(long.lineCount).toBeLessThanOrEqual(3)
    expect(long.overflow).toBe(false)
  })
})

describe('empty and whitespace text', () => {
  it('is never reported as measured, so a text layer without text keeps its historical box', () => {
    expect(layoutText({ ...base, text: '', maxWidthPx: 1000 }).source).toBe('estimated')
    expect(layoutText({ ...base, text: '   ', maxWidthPx: 1000 }).source).toBe('estimated')
    const empty = { ...createLayer('headline'), text: '' }
    expect(toBox(empty, 1920, 1080).widthPx).toBeGreaterThan(100)
  })
})

describe('call-to-action pill geometry', () => {
  const cta = (over: object = {}) => ({ ...createLayer('cta'), x: 0.5, y: 0.78, scale: 0.07, ...over })
  it('the box is the pill: text plus its side padding and top/bottom padding', () => {
    const box = toBox(cta(), 1920, 1080, 'Book now')
    const lay = layerTextLayout(cta(), 1920, 1080, 'Book now')
    expect(box.widthPx).toBeGreaterThanOrEqual(Math.ceil(lay.widthPx + lay.fontSizePx * 2.2))
    expect(box.heightPx).toBeCloseTo(lay.heightPx + lay.fontSizePx * 0.8, 0)
  })
  it('a long label wraps/shrinks so the pill stays inside the frame', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      const box = toBox(cta({ scale: 0.05 }), w, h, 'Request your free in-home estimate today and save')
      expect(box.leftPx).toBeGreaterThanOrEqual(0)
      expect(box.leftPx + box.widthPx).toBeLessThanOrEqual(w)
      expect(box.lineCount).toBeLessThanOrEqual(2)
    }
  })
  it('layerBoxMetrics reports the same pill box the composition draws', () => {
    const m = layerBoxMetrics(cta(), 1080, 1920, 'Request your free in-home estimate today')
    const b = toBox(cta(), 1080, 1920, 'Request your free in-home estimate today')
    expect([m.widthPx, m.heightPx]).toEqual([b.widthPx, b.heightPx])
  })
})

describe('ink extent (where the glyphs are, inside the layout box)', () => {
  it('a short centred headline occupies only its text width, centred in the wider layout box', () => {
    const l = { ...createLayer('headline'), x: 0.5, y: 0.5, scale: 0.05 }
    const m = layerBoxMetrics(l, 1920, 1080, 'Hello')
    expect(m.inkWidthPx).toBeDefined()
    expect(m.inkWidthPx!).toBeLessThan(m.widthPx)
    expect(m.inkLeftPx! + m.inkWidthPx! / 2).toBeCloseTo(m.leftPx + m.widthPx / 2, 0)
  })
  it('follows the text alignment', () => {
    const base = { ...createLayer('headline'), x: 0.5, y: 0.5, scale: 0.05 }
    const left = layerBoxMetrics({ ...base, textAlign: 'left' }, 1920, 1080, 'Hello')
    const right = layerBoxMetrics({ ...base, textAlign: 'right' }, 1920, 1080, 'Hello')
    expect(left.inkLeftPx).toBe(left.leftPx)
    expect(right.inkLeftPx! + right.inkWidthPx!).toBeCloseTo(right.leftPx + right.widthPx, 0)
  })
  it('the CTA ink is the whole pill', () => {
    const m = layerBoxMetrics({ ...createLayer('cta'), x: 0.5, y: 0.8, scale: 0.05 }, 1920, 1080, 'Book now')
    expect([m.inkLeftPx, m.inkWidthPx]).toEqual([m.leftPx, m.widthPx])
  })
})
