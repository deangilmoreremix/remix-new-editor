import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../textLayout'
import { createLayer, layerTextLayout } from '../presets'
import { evaluateLayoutQuality } from '../placement/quality'
import type { PlacementInput } from '../placement/types'
import { fitLayerIntoSafeArea, paddingBoxWidth, renderedLayerGeometry, toStageBox } from '../../guided/overlayGeometry'
import { toBox } from '../presets'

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

describe('editor stage and export draw one layout (all aspect ratios)', () => {
  const SIZES: Array<[string, number, number]> = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080]]
  for (const [name, w, h] of SIZES) {
    for (const y of [0.3, 0.7, 0.89, 0.97]) {
      it(`${name} y=${y}: the stage box equals the composition box (font size, position, size) within 0.01 px`, () => {
        const layer = headline(y, TYPO) as never
        const comp = toBox(layer, w, h, TEXT)
        const stage = toStageBox(layer, w, h, w, TEXT)
        expect(stage.fontSize).toBeCloseTo(comp.fontSizePx, 2)
        expect(stage.left).toBeCloseTo(comp.leftPx, 2)
        expect(stage.top).toBeCloseTo(comp.topPx, 2)
        expect(stage.width).toBeCloseTo(comp.widthPx, 2)
      })
    }
  }
  it('the stage no longer clamps the layer before drawing it', () => {
    const layer = headline(0.89, TYPO) as never
    expect(renderedLayerGeometry(layer, 1920, 1080)).toBe(layer)
    const stage = toStageBox(layer, 1920, 1080, 1920, TEXT)
    expect(stage.fontSize).toBeCloseTo(26.95, 2) // what the export draws, not the 29.6 the clamped stage drew
  })
})

describe('fitLayerIntoSafeArea ("Apply all safe corrections" for a layer past the safe margin)', () => {
  const SIZES: Array<[string, number, number]> = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080]]
  for (const [name, w, h] of SIZES) {
    it(`${name}: moves the 3-line weight 900 italic headline up until its measured box is inside the 2% margin`, () => {
      const layer = headline(0.97, TYPO) as never
      const patch = fitLayerIntoSafeArea(layer, w, h, TEXT)
      expect(patch).not.toBeNull()
      expect(patch!.y).toBeLessThan(0.97)
      const moved = { ...(layer as object), ...patch } as never
      const box = toBox(moved, w, h, TEXT)
      expect(box.topPx).toBeGreaterThanOrEqual(Math.round(h * 0.02) - 1)
      expect((box.topPx) + (box.heightPx ?? 0)).toBeLessThanOrEqual(h - Math.round(h * 0.02) + 1)
    })
  }
  it('returns null for a layer that already fits', () => {
    expect(fitLayerIntoSafeArea(headline(0.3, TYPO) as never, 1920, 1080, TEXT)).toBeNull()
  })
  it('clears the off-frame issue in the layout gate after the fix', () => {
    const layer = { ...createLayer('headline'), id: 'h', y: 0.89, text: TEXT, typography: TYPO, placementSource: 'manual' } as never
    const patch = fitLayerIntoSafeArea(layer, 1920, 1080, TEXT)!
    const mk = (l: unknown): PlacementInput => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 150, zones: [], samples: [], textColor: '#ffffff', layers: [{ layer: l as never, role: 'text', text: TEXT }] } as never)
    expect(evaluateLayoutQuality(mk(layer)).issues.some((i) => i.code === 'off-frame')).toBe(true)
    expect(evaluateLayoutQuality(mk({ ...(layer as object), ...patch })).issues.some((i) => i.code === 'off-frame')).toBe(false)
  })
})

describe('fitLayerIntoSafeArea for every text layer kind and video shape (slice stage2)', () => {
  const SHAPES: Array<[string, number, number]> = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['4:3', 1440, 1080], ['21:9', 2520, 1080]]
  const KINDS = ['headline', 'cta', 'tagline', 'offer'] as const
  for (const [name, w, h] of SHAPES) {
    for (const kind of KINDS) {
      for (const y of [0.97, 0.03]) {
        it(`${name} ${kind} at y=${y}: reported as off-frame, moved by the fix, and the gate is clean afterwards`, () => {
          const text = kind === 'cta' ? 'Book now Call today Get a quote' : TEXT
          const layer = { ...createLayer(kind), id: 'l', y, text, typography: kind === 'tagline' ? {} : TYPO, placementSource: 'manual' } as never
          const mk = (l: unknown): PlacementInput => ({ width: w, height: h, fps: 30, durationInFrames: 150, zones: [], samples: [], textColor: '#ffffff', layers: [{ layer: l as never, role: 'text', text }] } as never)
          expect(evaluateLayoutQuality(mk(layer)).issues.some((i) => i.code === 'off-frame')).toBe(true)
          const patch = fitLayerIntoSafeArea(layer, w, h, text)
          expect(patch).not.toBeNull()
          expect(evaluateLayoutQuality(mk({ ...(layer as object), ...patch })).issues.some((i) => i.code === 'off-frame')).toBe(false)
          // aims a little inside the margin, so the glyphs (a few px beyond the layout box in Chromium) are inside it too
          const box = toBox({ ...(layer as object), ...patch } as never, w, h, text)
          const my = h * 0.02
          const edge = y > 0.5 ? h - my - (box.topPx + (box.heightPx ?? 0)) : box.topPx - my
          expect(edge).toBeGreaterThanOrEqual(Math.round(h * 0.0015) - 1)
        })
      }
    }
  }
})

describe('the editor stage width keeps the fraction (slice stage2)', () => {
  it('a border-box stage with a 1px border: the padding box is the computed width minus the border, not the rounded clientWidth', () => {
    expect(paddingBoxWidth(913.328125, 'border-box', 2, 0)).toBeCloseTo(911.328125, 6)
    expect(paddingBoxWidth(911.33, 'content-box', 2, 0)).toBeCloseTo(911.33, 6)
    expect(paddingBoxWidth(900, 'content-box', 0, 20)).toBe(920)
  })
  it('returns 0 when there is no computed width (jsdom, detached element)', () => {
    expect(paddingBoxWidth(Number.NaN, 'border-box', 2, 0)).toBe(0)
    expect(paddingBoxWidth(0, 'border-box', 2, 0)).toBe(0)
  })
  it('the text on a 911.33 px stage is 26.95 x 911.33/1920 px, the same scale the live preview applies (0.37% bigger than the rounded 911)', () => {
    const exact = toStageBox(headline(0.5, TYPO) as never, 1920, 1080, 911.328125, TEXT).fontSize
    const rounded = toStageBox(headline(0.5, TYPO) as never, 1920, 1080, 911, TEXT).fontSize
    expect(exact / rounded).toBeCloseTo(911.328125 / 911, 5)
  })
})
