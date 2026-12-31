import { describe, expect, it, beforeEach } from 'vitest'
import {
  PROBE_IMAGE_MAX,
  PROBE_PICTURE_MAX_CHARS,
  cardProbe,
  clearCardEdgeProbeCache,
  edgeFactorAlpha,
  embeddableDataUrl,
  probeCardCss,
  probeImageBackground,
  probeImageSize,
  probeKey,
  probeSvg,
  setCardEdgeProbeEnabled,
  type ProbeCard,
} from '../designs/webExportCompat/cardEdgeProbe'

const card: ProbeCard = {
  left: 392.921875, top: 599.171875, width: 294.140625, height: 345.4375, scale: 1.0189069891904385,
  borderRadius: '14px', overflow: 'hidden', size: 'cover', position: '50% 50%', repeat: 'no-repeat',
  imageWidth: 480, imageHeight: 360, boundsX: 387, boundsY: 592, boundsW: 306, boundsH: 360,
}

describe('card edge probe (slice urlbg)', () => {
  beforeEach(() => {
    clearCardEdgeProbeCache()
    setCardEdgeProbeEnabled(true)
  })

  it('lays the probe card out with the exact numbers of the live card (no rounding, shifted by the whole-pixel bounds origin)', () => {
    const css = probeCardCss(card, '#fff')
    // the pseudo-random single/squared edge decision flipped when 392.921875 was written as 392.9219 or the scale rounded to 4 digits
    expect(css).toContain('left:5.921875px') // 392.921875 - 387
    expect(css).toContain('top:7.171875px') // 599.171875 - 592
    expect(css).toContain('width:294.140625px')
    expect(css).toContain('height:345.4375px')
    expect(css).toContain('transform:scale(1.0189069891904385)')
    expect(css).toContain('transform-origin:50% 50%')
    expect(css).toContain('border-radius:14px')
    expect(css).toContain('overflow:hidden')
  })

  it('builds an SVG image of the layer bounds, on a transparent or black stage', () => {
    const svg = probeSvg(card, probeImageBackground(card, 'data:image/png;base64,AAAA'), 'transparent')
    expect(svg).toContain('width="306"')
    expect(svg).toContain('height="360"')
    expect(svg).toContain('<foreignObject')
    expect(svg).toContain('background:transparent')
    expect(svg).toContain('url(data:image/png;base64,AAAA) 50% 50% / cover no-repeat')
    expect(probeSvg(card, '#fff')).toContain('background:#000')
  })

  it('keys the cache on the full geometry, scale and picture settings', () => {
    expect(probeKey(card)).toBe(probeKey({ ...card }))
    expect(probeKey(card)).not.toBe(probeKey({ ...card, scale: 1.018907 }))
    expect(probeKey(card)).not.toBe(probeKey({ ...card, left: 392.9375 }))
    expect(probeKey(card)).not.toBe(probeKey({ ...card, size: 'contain' }))
    expect(probeKey(card)).not.toBe(probeKey({ ...card, imageWidth: 481 }))
  })

  it('sizes the white stand-in picture with the same aspect, at most PROBE_IMAGE_MAX', () => {
    expect(probeImageSize(480, 360)).toEqual({ w: 480, h: 360 })
    const big = probeImageSize(8000, 4000)
    expect(Math.max(big.w, big.h)).toBe(PROBE_IMAGE_MAX)
    expect(big.w / big.h).toBeCloseTo(2, 2)
    expect(probeImageSize(1, 5000).w).toBeGreaterThanOrEqual(1)
  })

  it('derives the picture edge factor as plain-over-picture coverage, 1 where the plain card shows nothing', () => {
    // pixels: full, an edge pixel where the picture shows .75 of the plain .875, a pixel only the plain card covers a little, empty
    const picture = [255, 0, 0, 255, 191, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]
    const plain = [255, 0, 0, 255, 223, 0, 0, 255, 100, 0, 0, 255, 0, 0, 0, 255]
    const f = edgeFactorAlpha(picture, plain, 4, 1)
    expect(f[0]).toBe(255)
    expect(f[1]).toBe(Math.round((191 / 223) * 255))
    expect(f[2]).toBe(0)
    expect(f[3]).toBe(255) // below the noise floor: nothing to correct
    // never above 1
    expect(edgeFactorAlpha([255, 0, 0, 255], [200, 0, 0, 255], 1, 1)[0]).toBe(255)
  })

  it('embeds only bounded image data URLs in a probe', () => {
    expect(embeddableDataUrl('data:image/png;base64,AAAA')).toBe(true)
    expect(embeddableDataUrl('https://example.com/a.png')).toBe(false)
    expect(embeddableDataUrl('blob:abc')).toBe(false)
    expect(embeddableDataUrl('data:image/png;base64,' + 'A'.repeat(PROBE_PICTURE_MAX_CHARS))).toBe(false)
  })

  it('returns nothing (the picture is then drawn as before) when disabled or when no browser raster is available', () => {
    const pending: HTMLImageElement[] = []
    setCardEdgeProbeEnabled(false)
    expect(cardProbe(card, 'data:image/png;base64,AAAA', pending)).toBeNull()
    expect(pending).toHaveLength(0)
    setCardEdgeProbeEnabled(true)
    // jsdom decodes no images: the probe never becomes usable, and asking again does not throw or grow the cache without bound
    for (let i = 0; i < 60; i++) {
      expect(() => cardProbe({ ...card, left: 100 + i }, 'data:image/png;base64,AAAA', [])).not.toThrow()
    }
  })
})
