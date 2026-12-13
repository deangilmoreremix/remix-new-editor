import { describe, expect, it } from 'vitest'
import { EMBEDDED_FACES } from '../templates/fontFaces'
import { FONT_WIDTH_FACTORS, fontWidthFactor } from '../templates/fontWidth'
import { layerWidthFactor } from '../templates/brandFont'
import { createLayer, toBox, TEXT_CHAR_WIDTH_RATIO } from '../preview/presets'
import { estimateTextLineCount, layerBoxMetrics } from '../guided/overlayGeometry'
import { boxOf } from '../preview/placement/engine'

describe('font width factors', () => {
  it('only name embedded fonts, and only fonts wider than the box headroom', () => {
    for (const [name, factor] of Object.entries(FONT_WIDTH_FACTORS)) {
      expect(EMBEDDED_FACES[name], name).toBeDefined()
      expect(factor, name).toBeGreaterThanOrEqual(1.03)
    }
  })

  it('is 1 for the bundled face, narrower fonts, unknown names and blanks; matches any letter case', () => {
    for (const name of ['Inter', 'Oswald', 'Bebas Neue', 'Not A Font', '', undefined, null]) expect(fontWidthFactor(name)).toBe(1)
    expect(fontWidthFactor('cinzel')).toBe(1.13)
    expect(fontWidthFactor('  Archivo Black ')).toBe(1.12)
  })

  it('resolves a layer’s font the way it is drawn: own font, else heading for titles, body for the tagline', () => {
    const fonts = { heading: 'brand:Cinzel', body: 'brand:Orbitron' }
    expect(layerWidthFactor({ kind: 'headline' }, fonts)).toBe(1.13)
    expect(layerWidthFactor({ kind: 'cta' }, fonts)).toBe(1.13)
    expect(layerWidthFactor({ kind: 'tagline' }, fonts)).toBe(1.14)
    expect(layerWidthFactor({ kind: 'headline', fontFamily: 'brand:Syne' }, fonts)).toBe(1.59)
    expect(layerWidthFactor({ kind: 'headline', fontFamily: 'brand:Inter' }, fonts)).toBe(1)
    expect(layerWidthFactor({ kind: 'headline' }, undefined)).toBe(1)
    expect(layerWidthFactor({ kind: 'logo' }, fonts)).toBe(1)
  })
})

describe('toBox with a wide brand font', () => {
  const layer = createLayer('headline', { x: 0.5, y: 0.5, scale: 0.05, text: 'Reserve your table today' })
  const base = toBox(layer, 1920, 1080)

  it('is exactly what it was without a brand font, or with a font inside the headroom', () => {
    expect(toBox(layer, 1920, 1080, undefined, undefined)).toEqual(base)
    expect(toBox(layer, 1920, 1080, undefined, { heading: 'brand:Inter' })).toEqual(base)
    expect(toBox(layer, 1920, 1080, undefined, { heading: 'brand:Oswald' })).toEqual(base)
  })

  it('widens the box by the font’s factor, keeping the same size and anchor', () => {
    const wide = toBox(layer, 1920, 1080, undefined, { heading: 'brand:Cinzel' })
    expect(wide.fontSizePx).toBe(base.fontSizePx)
    expect(wide.topPx).toBe(base.topPx)
    expect(wide.widthPx).toBe(Math.round(base.fontSizePx * layer.text!.length * TEXT_CHAR_WIDTH_RATIO * 1.13))
    expect(wide.widthPx / base.widthPx).toBeCloseTo(1.13, 1)
    // still centered on the same point
    expect(wide.leftPx + wide.widthPx / 2).toBeCloseTo(base.leftPx + base.widthPx / 2, 0)
  })

  it('never grows past 90% of the frame, like before', () => {
    const long = createLayer('headline', { x: 0.5, y: 0.5, scale: 0.08, text: 'x'.repeat(80) })
    expect(toBox(long, 1920, 1080, undefined, { heading: 'brand:Syne' }).widthPx).toBe(Math.round(1920 * 0.9))
  })

  it('leaves image layers alone', () => {
    const logo = createLayer('logo', { x: 0.5, y: 0.5 })
    expect(toBox(logo, 1920, 1080, undefined, { heading: 'brand:Syne' })).toEqual(toBox(logo, 1920, 1080))
  })
})

describe('the wrap estimate and every box check use the same widened box', () => {
  const text = 'Authentic Italian dining'
  const layer = createLayer('headline', { x: 0.5, y: 0.5, scale: 0.06, text })
  const fonts = { heading: 'brand:Cinzel' }

  it('keeps one line where the bundled face keeps one line (the bug: one extra wrapped line)', () => {
    // Without the factor, the estimate counted the same characters per line for any font, so a wide font silently wrapped in the real render.
    const bundled = layerBoxMetrics(layer, 1920, 1080, text)
    const wide = layerBoxMetrics(layer, 1920, 1080, text, fonts)
    expect(bundled.heightPx).toBe(wide.heightPx)
    expect(wide.widthPx).toBeGreaterThan(bundled.widthPx)
  })

  it('counts a wide font’s lines by its own character width when the box is capped', () => {
    const size = 80
    const box = 1500
    const charsOnBundled = Math.floor(box / (size * TEXT_CHAR_WIDTH_RATIO))
    const sentence = 'x'.repeat(charsOnBundled)
    expect(estimateTextLineCount(sentence, size, box)).toBe(1)
    expect(estimateTextLineCount(sentence, size, box, 1.13)).toBe(2)
  })

  it('placement boxes match the drawn box', () => {
    const bundled = boxOf(layer, text, layer.x, layer.y, 1920, 1080)
    const wide = boxOf(layer, text, layer.x, layer.y, 1920, 1080, undefined, fonts)
    expect(wide.width).toBeGreaterThan(bundled.width)
    expect(boxOf(layer, text, layer.x, layer.y, 1920, 1080, undefined, undefined)).toEqual(bundled)
  })
})
