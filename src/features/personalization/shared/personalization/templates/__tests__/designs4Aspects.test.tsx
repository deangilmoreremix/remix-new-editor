/**
 * Slice designs4: pure helpers and registry facts added for the aspect-ratio completion and the export-only parity fixes.
 */
import { describe, it, expect } from 'vitest'
import { BATCH_3B_TEMPLATES } from '../designs/batch3b/entries'
import { BATCH_3D_TEMPLATES } from '../designs/batch3d/entries'
import { tallCanvasHeight } from '../_upstream/pixel-kit/render'
import { labelFontSizeFor } from '../designs/batch3b/InkSpreadTransitionDesign'
import { slatHeightRatio } from '../designs/webExportCompat/BlindsTransitionExport'
import { compensateSvgOpacity, SVG_OPACITY_APPLIED_ATTRIBUTE } from '../designs/webExportCompat/ExportOpacityGroups'
import { applySvgAttributes } from '../designs/webExportCompat/ExportSvgAttributes'

const NINE = [
  'four-tone-mono-titler',
  'pixel-typewriter-quote',
  'pixel-mosaic-transition',
  'pourover-drip-fill-gauge',
  'pixel-candlestick-ohlc',
  'slide-wipe',
  'ink-spread-transition',
  'brito-line-chart',
  'brito-promo',
]

describe('designs4 aspect support', () => {
  it('lists every shape for the nine designs that used to exclude some', () => {
    const all = [...BATCH_3B_TEMPLATES, ...BATCH_3D_TEMPLATES]
    for (const id of NINE) {
      const entry = all.find((t) => t.id === id)
      expect(entry, id).toBeDefined()
      expect([...(entry!.aspectRatios ?? [])].sort(), id).toEqual(['16:9', '1:1', '4:5', '9:16'])
    }
  })

  it('tallCanvasHeight keeps 16:9 and gives taller frames more rows', () => {
    expect(tallCanvasHeight(480, 270, 1920, 1080)).toBe(270)
    expect(tallCanvasHeight(480, 270, 2560, 1080)).toBe(270)
    expect(tallCanvasHeight(480, 270, 1080, 1920)).toBe(853)
    expect(tallCanvasHeight(480, 270, 1080, 1080)).toBe(480)
    expect(tallCanvasHeight(480, 270, 0, 0)).toBe(270)
  })

  it('ink-spread label size is the upstream 220 on wide frames and shrinks on narrow ones', () => {
    expect(labelFontSizeFor(1920, 1080)).toBe(220)
    expect(labelFontSizeFor(1080, 1920)).toBeLessThan(220)
    expect(labelFontSizeFor(1080, 1080)).toBeLessThan(220)
  })
})

describe('designs4 export helpers', () => {
  it('slatHeightRatio is 1 at a flat angle and follows the perspective ratio otherwise', () => {
    expect(slatHeightRatio(0, 100, 1000, 500)).toBe(1)
    expect(slatHeightRatio(60, 100, 1000, 1000)).toBe(1)
    // a stronger flattening perspective than the design (smaller number) makes the slat shorter, a weaker one taller
    expect(slatHeightRatio(60, 100, 1000, 400)).toBeLessThan(1)
    expect(slatHeightRatio(60, 100, 1000, 1e9)).toBeGreaterThan(1)
  })

  it('compensateSvgOpacity writes sqrt(opacity) once and recompensates a changed value', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.style.opacity = '0.25'
    expect(compensateSvgOpacity(svg)).toBe(true)
    expect(parseFloat(svg.style.opacity)).toBeCloseTo(0.5, 5)
    expect(svg.getAttribute(SVG_OPACITY_APPLIED_ATTRIBUTE)).toBe(svg.style.opacity)
    expect(compensateSvgOpacity(svg)).toBe(false)
    svg.style.opacity = '0.64' // React wrote a new design value
    expect(compensateSvgOpacity(svg)).toBe(true)
    expect(parseFloat(svg.style.opacity)).toBeCloseTo(0.8, 5)
  })

  it('compensateSvgOpacity ignores opaque, invisible and non-svg elements', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.style.opacity = '1'
    expect(compensateSvgOpacity(svg)).toBe(false)
    svg.style.opacity = '0'
    expect(compensateSvgOpacity(svg)).toBe(false)
    const div = document.createElement('div')
    div.style.opacity = '0.5'
    expect(compensateSvgOpacity(div)).toBe(false)
    expect(div.style.opacity).toBe('0.5')
  })

  it('applySvgAttributes sets attributes on matching descendants and reports the count', () => {
    const root = document.createElement('div')
    root.innerHTML = '<svg><text>a</text><text>b</text></svg>'
    expect(applySvgAttributes(root, 'svg text', { 'font-size': 40, 'letter-spacing': 6 })).toBe(2)
    expect(root.querySelector('text')!.getAttribute('font-size')).toBe('40')
    expect(applySvgAttributes(root, 'svg rect', { x: 1 })).toBe(0)
  })
})
