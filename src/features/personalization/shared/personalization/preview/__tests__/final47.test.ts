import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTextMeasurer, layoutText, paragraphGapBefore, paragraphOffsetPx, type TextMeasurer } from '../textLayout'
import { createLayer, layerTextLayout, normalizePreviewSettings, createDefaultPreviewSettings, toBox } from '../presets'
import { normalizeTypography, patchTypography, textBackgroundShape } from '../textTypography'
import { effectiveLayerTypography } from '../../templates/brandFont'
import { layerBoxMetrics } from '../../guided/overlayGeometry'
import { matchLayerWidths, type ArrangeContext } from '../../guided/editor/arrange'
import { describeLayerChanges } from '../../guided/layoutChangeReview'
import { syntheticItalic, obliqueTransform, SYNTHETIC_OBLIQUE_SKEW_DEG } from '../OutlineStrokeUnderlay'
import type { PreviewLayer } from '../types'

const fixed: TextMeasurer = (text, font, size) => {
  let em = 0
  for (const ch of text) em += (ch === ' ' ? 0.25 : /[A-Z]/.test(ch) ? 0.7 : 0.5) + font.letterSpacingEm
  return em * size
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

const W = 1920
const H = 1080
const head = (extra: Partial<PreviewLayer> = {}): PreviewLayer => createLayer('headline', { x: 0.5, y: 0.4, scale: 0.08, ...extra })

describe('final47 typography fields: schema and back-compat', () => {
  it('reads weight, italic and paragraph spacing defensively', () => {
    expect(normalizeTypography({ fontWeight: 650, italic: true, paragraphSpacing: 0.5 })).toEqual({ fontWeight: 700, italic: true, paragraphSpacing: 0.5 })
    expect(normalizeTypography({ fontWeight: 5000 })).toEqual({ fontWeight: 900 })
    expect(normalizeTypography({ fontWeight: 'bold', italic: 'yes', paragraphSpacing: 0 })).toBeUndefined()
    expect(normalizeTypography({ paragraphSpacing: -3 })).toBeUndefined()
  })
  it('a saved project without the new fields loads unchanged (no typography appears)', () => {
    const settings = createDefaultPreviewSettings()
    const saved = JSON.parse(JSON.stringify(settings))
    const loaded = normalizePreviewSettings(saved)
    expect(loaded.layers.map((l) => l.typography)).toEqual(settings.layers.map((l) => l.typography))
    expect(JSON.stringify(normalizePreviewSettings(JSON.parse(JSON.stringify(loaded))))).toBe(JSON.stringify(loaded))
  })
  it('a layer saved with the new fields keeps them through normalization', () => {
    const settings = createDefaultPreviewSettings()
    const saved = JSON.parse(JSON.stringify(settings))
    saved.layers[0].typography = { fontWeight: 300, italic: true, paragraphSpacing: 0.4 }
    const loaded = normalizePreviewSettings(saved)
    expect(loaded.layers[0].typography).toEqual({ fontWeight: 300, italic: true, paragraphSpacing: 0.4 })
  })
  it('patchTypography removes the new fields with null', () => {
    const t = patchTypography(undefined, { fontWeight: 700, italic: true, paragraphSpacing: 0.3 })
    expect(patchTypography(t, { fontWeight: null, italic: null, paragraphSpacing: null })).toBeUndefined()
  })
})

describe('final47 weight and italic reach the layout', () => {
  it('own weight / italic replace the role weight and brand style', () => {
    const l = head({ typography: { fontWeight: 300, italic: true } })
    expect(effectiveLayerTypography(l, undefined, 800)).toMatchObject({ fontWeight: 300, fontStyle: 'italic' })
    expect(effectiveLayerTypography(head(), undefined, 800)).toEqual({ fontFamily: undefined })
  })
  it('layerTextLayout measures with the layer weight (the measurer sees it)', () => {
    const seen: number[] = []
    setTextMeasurer((t, f, s) => { seen.push(f.weight); return fixed(t, f, s) })
    layerTextLayout(head({ typography: { fontWeight: 300 } }), W, H, 'Same day repairs')
    expect(seen.every((w) => w === 300)).toBe(true)
  })
})

describe('final47 paragraph spacing in the shared layout', () => {
  const base = { maxWidthPx: 900, fontSizePx: 40, font: { family: 'x', weight: 800, letterSpacingEm: 0 }, lineHeight: 1.1 }
  it('no gap: result is what it was (no starts, same height)', () => {
    const r = layoutText({ ...base, text: 'One\nTwo\nThree' })
    expect(r.paragraphStarts).toEqual([])
    expect(r.heightPx).toBeCloseTo(3 * 40 * 1.1, 6)
  })
  it('gap adds height and records the paragraph starts', () => {
    const plain = layoutText({ ...base, text: 'One\nTwo\nThree' })
    const r = layoutText({ ...base, text: 'One\nTwo\nThree', paragraphGapEm: 0.5 })
    expect(r.paragraphStarts).toEqual([1, 2])
    expect(r.paragraphGapPx).toBe(20)
    expect(r.heightPx).toBeCloseTo(plain.heightPx + 40, 6)
    expect(r.lines).toEqual(plain.lines)
  })
  it('a wrapped paragraph counts as ONE paragraph', () => {
    const r = layoutText({ ...base, maxWidthPx: 260, text: 'Alpha beta gamma delta epsilon\nZeta', paragraphGapEm: 0.5 })
    expect(r.paragraphStarts).toHaveLength(1)
    expect(r.paragraphStarts[0]).toBe(r.lineCount - 1)
  })
  it('row helpers: gap before a paragraph start and the running offset', () => {
    expect(paragraphGapBefore([2, 4], 10, 2)).toBe(10)
    expect(paragraphGapBefore([2, 4], 10, 3)).toBe(0)
    expect(paragraphOffsetPx([2, 4], 10, 3)).toBe(10)
    expect(paragraphOffsetPx([2, 4], 10, 4)).toBe(20)
    expect(paragraphOffsetPx(undefined, 10, 4)).toBe(0)
  })
  it('toBox, layerBoxMetrics and the layout agree on the block height; justified text takes the gap too (final49)', () => {
    const l = head({ typography: { paragraphSpacing: 0.5 } })
    const text = 'Same day repairs\nTrusted by neighbours'
    const lay = layerTextLayout(l, W, H, text)
    const box = toBox(l, W, H, text)
    const m = layerBoxMetrics(l, W, H, text)
    expect(box.paragraphStarts).toEqual(lay.paragraphStarts)
    expect(box.heightPx).toBe(Math.round(lay.heightPx))
    expect(m.heightPx).toBe(box.heightPx)
    expect(m.paragraphGapPx).toBe(box.paragraphGapPx)
    const plain = toBox(head(), W, H, text)
    expect(box.heightPx!).toBeGreaterThan(plain.heightPx!)
    const j = toBox({ ...l, textAlign: 'justify' }, W, H, text)
    expect(j.paragraphStarts).toEqual(box.paragraphStarts)
    expect(j.heightPx!).toBeGreaterThan(toBox({ ...head(), textAlign: 'justify' }, W, H, text).heightPx!)
  })
  it('the background box covers the gap between paragraphs', () => {
    const input = { background: { color: '#000', opacity: 1, padding: 0.3, radius: 0.2 }, lineWidthsPx: [200, 150], lineHeightPx: 44, fontSizePx: 40, blockTopPx: 100, inkLeftPx: 300, inkWidthPx: 200, align: 'left' as const }
    const a = textBackgroundShape(input)!
    const b = textBackgroundShape({ ...input, gapBeforePx: [0, 20] })!
    expect(b.heightPx - a.heightPx).toBeCloseTo(20, 4)
  })
})

describe('final47 match layer widths', () => {
  const ctx: ArrangeContext = { width: W, height: H, textOf: (l) => l.text ?? 'Same day repairs you can trust' }
  it('sizes a text layer so its widest line equals the reference width', () => {
    const ref = head({ id: 'ref', scale: 0.06, text: 'Same day repairs' })
    const other = head({ id: 'o', scale: 0.1, text: 'Trusted locally' })
    const patch = matchLayerWidths([ref, other], ref, ctx)
    expect(patch).toHaveLength(1)
    const after = { ...other, ...patch[0].patch } as PreviewLayer
    const w = (l: PreviewLayer) => { const m = layerBoxMetrics(l, W, H, l.text); return m.inkWidthPx ?? m.widthPx }
    expect(Math.abs(w(after) - w(ref))).toBeLessThan(w(ref) * 0.02)
  })
  it('matches a picture by scale and never touches locked layers or the reference', () => {
    const ref = createLayer('logo', { id: 'logo', scale: 0.2 })
    const pic = createLayer('productImage', { id: 'p', scale: 0.4 })
    const locked = createLayer('serviceImage', { id: 's', scale: 0.4, locked: true })
    const patch = matchLayerWidths([ref, pic, locked], ref, ctx)
    expect(patch.map((p) => p.id)).toEqual(['p'])
    expect(patch[0].patch.scale).toBeCloseTo(0.2, 2)
  })
})

describe('final47 review of automatic changes', () => {
  it('says what moved, resized and recoloured; unchanged layers are not listed', () => {
    const a = head({ id: 'h' })
    const b = { ...a, y: a.y - 0.05, scale: a.scale * 0.8, color: '#fff' }
    const c = createLayer('tagline', { id: 't' })
    const out = describeLayerChanges([a, c], [b, c])
    expect(out).toHaveLength(1)
    expect(out[0].label).toBe('Headline')
    expect(out[0].changes).toEqual(expect.arrayContaining(['moved up 5%', '20% smaller']))
    expect(out[0].changes.some((x) => x.startsWith('colour changed'))).toBe(true)
    expect(describeLayerChanges([a], [a])).toEqual([])
  })
})

describe('final47: synthetic italic outline + band review', () => {
  it('only the bundled variable font (no italic face) gets the explicit oblique transform', () => {
    expect(syntheticItalic({ fontStyle: 'italic', fontFamily: '"Personalization Sans", sans-serif' })).toBe(true)
    expect(syntheticItalic({ fontStyle: 'normal', fontFamily: 'Personalization Sans' })).toBe(false)
    expect(syntheticItalic({ fontStyle: 'italic', fontFamily: 'Georgia' })).toBe(false)
  })
  it('the oblique transform skews about the text centre by the browser synthetic angle', () => {
    expect(SYNTHETIC_OBLIQUE_SKEW_DEG).toBeCloseTo(-14.036, 3)
    expect(obliqueTransform(10, 20)).toBe('translate(10 20) skewX(-14.036) translate(-10 -20)')
  })
  it('a stronger soft band is described as such in the review', () => {
    const a = { id: 'h', kind: 'headline', x: 0.1, y: 0.1, scale: 0.05, opacity: 1, visible: true } as never
    const b = { ...(a as object), scrimStrength: 0.5 } as never
    expect(describeLayerChanges([a], [b])[0].changes.join(' ')).toMatch(/band behind the text made stronger/)
  })
})
