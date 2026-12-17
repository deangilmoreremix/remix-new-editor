import { describe, it, expect } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../presets'
import { buildPlacementInput, evaluateLayoutQuality, measureWrappedText, MAX_SINGLE_LINE_SHARE, type PlacementInput } from '..'
import type { PreviewInputProps } from '../../types'
import { layerBoxMetrics } from '../../../guided/overlayGeometry'
import { isSingleLineBox } from '../../textStyle'

/** A fake "font": every character is 10 px wide, a space too. Stands in for Layout Utils' measureText, which needs a browser. */
const tenPx = (s: string): number => s.length * 10

describe('measureWrappedText', () => {
  it('counts the lines a text takes in a box, wrapping at words', () => {
    // "aaaa bbbb cccc dddd" = 4 words of 40 px + spaces of 10 px: 2 words fit in 90 px.
    expect(measureWrappedText('aaaa bbbb cccc dddd', 90, tenPx)).toEqual({ lines: 2, naturalWidthPx: 190 })
    expect(measureWrappedText('aaaa bbbb cccc dddd', 50, tenPx)!.lines).toBe(4)
    expect(measureWrappedText('aaaa bbbb cccc dddd', 400, tenPx)!.lines).toBe(1)
  })
  it('breaks a word that is wider than the box over more lines, like overflow-wrap: break-word', () => {
    expect(measureWrappedText('supercalifragilistic', 50, tenPx)!.lines).toBe(4) // 200 px of word into 50 px lines
  })
  it('honours explicit line breaks and reports the widest line as the natural width', () => {
    const r = measureWrappedText('ab\nabcdef\nabc', 1000, tenPx)!
    expect(r.lines).toBe(3)
    expect(r.naturalWidthPx).toBe(60)
  })
  it('a single-line layer never wraps: one line per explicit break, however wide', () => {
    expect(measureWrappedText('aaaa bbbb cccc dddd', 20, tenPx, false)).toEqual({ lines: 1, naturalWidthPx: 190 })
  })
  it('returns null for empty text (nothing to measure)', () => {
    expect(measureWrappedText('  \n ', 100, tenPx)).toBeNull()
    expect(measureWrappedText('', 100, tenPx)).toBeNull()
  })
})

const BRAND: PreviewInputProps['brand'] = { businessName: 'Cedar & Co', headline: 'Handmade furniture built to last', offer: '', cta: 'Visit', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }
function input(): PlacementInput {
  const s = { ...applyLayoutPreset({ ...createDefaultPreviewSettings(), showEndCard: false }, 'product-showcase'), width: 1920, height: 1080 }
  return buildPlacementInput({ settings: s, brand: BRAND, imageAspects: {} })
}
/** A text layer drawn as a single line (a short business name or call to action), which is where the off-the-edge check applies. */
const singleLine = (i: PlacementInput) => i.layers.find((l) => l.text && ['headline', 'businessName', 'cta', 'offer', 'tagline'].includes(l.layer.kind) && isSingleLineBox(layerBoxMetrics(l.layer, i.width, i.height, l.text, i.brandFonts).widthPx, i.width))!
const textOverflow = (i: PlacementInput) => evaluateLayoutQuality(i).issues.filter((x) => x.code === 'text-overflow')

describe('layout quality with measured text', () => {
  it('without measurements behaves as before (the estimate decides)', () => {
    expect(textOverflow(input())).toEqual([])
  })

  it('a headline that the real font wraps onto five lines is reported with "(measured)", which the estimate did not see', () => {
    const i = input()
    const headline = i.layers.find((l) => l.layer.kind === 'headline' && l.text)!
    const issues = textOverflow({ ...i, measuredText: { [headline.layer.id]: { lines: 5, naturalWidthPx: 400 } } })
    expect(issues).toHaveLength(1)
    expect(issues[0].layerId).toBe(headline.layer.id)
    expect(issues[0].message).toMatch(/5 lines \(measured\)/)
  })

  it('a measurement that agrees with the estimate adds no issue', () => {
    const i = input()
    const headline = i.layers.find((l) => l.layer.kind === 'headline' && l.text)!
    expect(textOverflow({ ...i, measuredText: { [headline.layer.id]: { lines: 2, naturalWidthPx: 500 } } })).toEqual([])
  })

  it('a single-line layer whose real text is wider than the video is reported as running off the edge', () => {
    const i = input()
    const cta = singleLine(i)
    expect(cta).toBeDefined()
    const issues = textOverflow({ ...i, measuredText: { [cta.layer.id]: { lines: 1, naturalWidthPx: 1920 * MAX_SINGLE_LINE_SHARE + 50 } } })
    expect(issues.some((x) => x.layerId === cta.layer.id && /wider than the video/.test(x.message))).toBe(true)
  })

  it('a single-line layer that fits the video is not reported', () => {
    const i = input()
    const cta = singleLine(i)
    expect(textOverflow({ ...i, measuredText: { [cta.layer.id]: { lines: 1, naturalWidthPx: 300 } } })).toEqual([])
  })
})
