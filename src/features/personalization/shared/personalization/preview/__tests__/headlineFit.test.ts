import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../textLayout'
import { createLayer, layerTextLayout } from '../presets'
import { evaluateLayoutQuality } from '../placement/quality'
import type { PlacementInput } from '../placement/types'

/**
 * Pins the numbers measured in real Chromium + a real export (docs/remotion-upgrade/HEADLINE_FIT_CHECK.md, evidence/hl61): a three-paragraph headline
 * low in a 1920x1080 frame is fitted to the room below its top. Paragraph spacing makes the block taller, so the font shrinks further (down to the
 * 55% floor). The gap is counted once, weight 900 and italic only widen the text, and moving the layer up gives the size back.
 */
const TEXT = 'Fast, friendly repairs\nCall us today\nBook this week'
// Letters 0.5 em, spaces 0.25 em; +1.7% for weight 900 and +0.8% for italic (the widening measured in Chromium on the bundled face).
const measurer: TextMeasurer = (text, font, size) => {
  let em = 0
  for (const ch of text) em += ch === ' ' ? 0.25 : 0.5
  return em * size * (font.weight >= 900 ? 1.017 : 1) * (font.style === 'italic' ? 1.008 : 1)
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(measurer) })
afterEach(() => { setTextMeasurer(previous) })

const headline = (y: number, typography: Record<string, unknown> = {}) => ({ ...createLayer('headline'), y, text: TEXT, typography })
const fit = (y: number, typography?: Record<string, unknown>) => layerTextLayout(headline(y, typography) as never, 1920, 1080, TEXT)
const TYPO = { fontWeight: 900, italic: true, paragraphSpacing: 0.8 }

describe('headline fit to the room below the layer (measured numbers)', () => {
  it('baseline: 49 px requested, 3 lines fitted to the 12%-of-frame minimum room (129.6 px) = 40 px', () => {
    const r = fit(0.89)
    expect(r.requestedFontSizePx).toBe(49)
    expect(r.fontSizePx).toBe(40)
    expect(r.lineCount).toBe(3)
    expect(r.heightPx).toBeCloseTo(129.6, 1)
    expect(r.warnings).toContain('font-size-reduced-to-fit')
  })
  it('weight 900 + italic + paragraph spacing 80%: the block is 4.84 em tall instead of 3.24 em, so the size drops to the 55% floor (26.95 px) and still overflows by under 1 px', () => {
    const r = fit(0.89, TYPO)
    expect(r.fontSizePx).toBeCloseTo(26.95, 2)
    expect(r.fontSizePx / 40).toBeCloseTo(0.674, 3)
    expect(r.lineCount).toBe(3)
    expect(r.paragraphStarts).toEqual([1, 2])
    expect(r.paragraphGapPx).toBeCloseTo(0.8 * 26.95, 2)
    expect(r.heightPx).toBeCloseTo(3 * 1.08 * 26.95 + 2 * 0.8 * 26.95, 1)
    expect(r.overflow).toBe(true)
    expect(r.warnings).toContain('text-exceeds-line-or-height-limit')
  })
  it('counts the paragraph gap once and gets the size from the block height, not from the weight or the italic', () => {
    const heavy = fit(0.89, { fontWeight: 900, italic: true })
    expect(heavy.fontSizePx).toBe(40) // widening alone does not change a height-limited size
    const gap = fit(0.89, { paragraphSpacing: 0.8 })
    const exact = 129.6 / (3 * 1.08 + 2 * 0.8) // 26.78: what the room alone would give; the 55% floor (26.95) is above it
    expect(exact).toBeLessThan(26.95)
    expect(gap.fontSizePx).toBeCloseTo(26.95, 2)
  })
  it('the first line is about 31% narrower with the typography than without (measured 391 px vs 269 px in the exported frame)', () => {
    const a = fit(0.89).lineWidthsPx[0]
    const b = fit(0.89, TYPO).lineWidthsPx[0]
    expect(b / a).toBeGreaterThan(0.66)
    expect(b / a).toBeLessThan(0.72)
  })
  it('the size follows the room: a layer higher in the frame keeps the requested 49 px with the same typography', () => {
    expect(fit(0.7, TYPO).fontSizePx).toBe(49)
    expect(fit(0.7, TYPO).overflow).toBe(false)
  })
})

describe('layout gate wording for a layer that is inside the frame but inside the safe margin', () => {
  const input = (y: number): PlacementInput => ({
    width: 1920, height: 1080, fps: 30, durationInFrames: 150, zones: [], samples: [], textColor: '#ffffff',
    layers: [{ layer: { ...createLayer('headline'), id: 'h', y, text: TEXT } as never, role: 'text', text: TEXT }],
  } as never)
  it('reports a box 2 px beyond the 2% margin as closer to the edge, not as past the edge', () => {
    const issues = evaluateLayoutQuality(input(0.89)).issues.filter((i) => i.code === 'off-frame')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toMatch(/closer to the edge of the video than the safe margin/)
  })
  it('still says "runs past the edge" when the box really leaves the frame', () => {
    const issues = evaluateLayoutQuality(input(1)).issues.filter((i) => i.code === 'off-frame')
    expect(issues[0]?.message).toMatch(/runs past the edge of the video/)
  })
})
