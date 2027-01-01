import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import {
  PROBE_IMAGE_MAX,
  PROBE_PICTURE_MAX_CHARS,
  cardProbe,
  clearCardEdgeProbeCache,
  edgeFactorAlpha,
  embeddableDataUrl,
  embedSize,
  pictureDataUrl,
  PROBE_PICTURE_MAX_PIXELS,
  PROBE_PICTURE_HARD_CHARS,
  stageScaled,
  probeChildCss,
  type ProbeChild,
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

  it('sizes a big picture to at most PROBE_PICTURE_MAX_PIXELS with the same aspect, and keeps a small one', () => {
    expect(embedSize(480, 360)).toEqual({ w: 480, h: 360 })
    const big = embedSize(3200, 2400)
    expect(big.w * big.h).toBeLessThanOrEqual(PROBE_PICTURE_MAX_PIXELS * 1.002)
    expect(big.w * big.h).toBeGreaterThan(PROBE_PICTURE_MAX_PIXELS * 0.99)
    expect(Math.abs(big.w / big.h - 3200 / 2400)).toBeLessThan(0.005)
    expect(embedSize(1, 20_000_000)).toEqual({ w: 1, h: expect.any(Number) })
  })

  it('writes a scaled stage as a wrapper around the card, with the card numbers kept in css px', () => {
    const scaled: ProbeCard = { ...card, stageScale: 2 }
    expect(stageScaled(card)).toBe(false)
    expect(stageScaled({ ...card, stageScale: 1 })).toBe(false)
    expect(stageScaled(scaled)).toBe(true)
    expect(probeCardCss(scaled, '#fff')).toContain('left:392.921875px')
    const svg = probeSvg(scaled, '#fff')
    expect(svg).toContain('transform:translate(-387px,-592px) scale(2)')
    expect(probeKey(scaled)).not.toBe(probeKey(card))
  })
})

describe('card edge probe: pictures and browsers that taint the canvas', () => {
  type Fake = { width: number; height: number; getContext: () => unknown; toDataURL: (type?: string) => string }
  const realCreate = document.createElement.bind(document)
  const realImage = globalThis.Image
  let canvases: Fake[]
  let drawn: unknown[][]
  let taintOnToDataUrl = false
  let taintOnRead = false

  beforeEach(() => {
    clearCardEdgeProbeCache()
    setCardEdgeProbeEnabled(true)
    canvases = []
    drawn = []
    taintOnToDataUrl = false
    taintOnRead = false
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return realCreate(tag)
      const c: Fake = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: (...a: unknown[]) => { drawn.push(a) },
          fillRect: () => {},
          fillStyle: '',
          getImageData: () => {
            if (taintOnRead) throw new DOMException('The canvas has been tainted by cross-origin data.', 'SecurityError')
            return { data: new Uint8ClampedArray(4) }
          },
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'low',
        }),
        toDataURL: (type?: string) => {
          if (taintOnToDataUrl) throw new DOMException('Tainted canvases may not be exported.', 'SecurityError')
          return type === 'image/jpeg' ? 'data:image/jpeg;base64,JJJJ' : 'data:image/png;base64,PPPP'
        },
      }
      canvases.push(c)
      return c as unknown as HTMLCanvasElement
    }) as typeof document.createElement)
    // an Image that is already decoded (an SVG image in a real browser)
    ;(globalThis as { Image: unknown }).Image = class { complete = true; naturalWidth = 10; naturalHeight = 10; src = '' }
  })
  afterEach(() => {
    vi.restoreAllMocks()
    ;(globalThis as { Image: unknown }).Image = realImage
  })

  const picture = (w: number, h: number) => ({ naturalWidth: w, naturalHeight: h }) as HTMLImageElement

  it('down-scales a picture over the pixel limit before embedding it (a big data URL or an http picture)', () => {
    const out = pictureDataUrl('https://example.com/big.jpg', picture(3200, 2400))
    expect(out).toBe('data:image/png;base64,PPPP')
    expect(canvases[0].width * canvases[0].height).toBeLessThanOrEqual(PROBE_PICTURE_MAX_PIXELS * 1.002)
    expect(drawn[0]).toHaveLength(5) // drawImage(img, 0, 0, w, h): resampled by the canvas, not copied 1:1
    // a data URL over the character limit is re-encoded the same way instead of being given up
    const bigData = 'data:image/jpeg;base64,' + 'A'.repeat(PROBE_PICTURE_MAX_CHARS + 10)
    expect(pictureDataUrl(bigData, picture(2000, 1500))).toBe('data:image/png;base64,PPPP')
  })

  it('uses JPEG when the PNG of the picture is over the hard character limit', () => {
    const makeLong = (): string => 'data:image/png;base64,' + 'P'.repeat(PROBE_PICTURE_HARD_CHARS)
    // the first canvas of the call answers a PNG that is too long
    const create = vi.mocked(document.createElement)
    create.mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return realCreate(tag)
      const c: Fake = { width: 0, height: 0, getContext: () => ({ drawImage: () => {}, imageSmoothingEnabled: true, imageSmoothingQuality: 'low' }), toDataURL: (t?: string) => (t === 'image/jpeg' ? 'data:image/jpeg;base64,JJJJ' : makeLong()) }
      return c as unknown as HTMLCanvasElement
    }) as typeof document.createElement)
    expect(pictureDataUrl('https://example.com/noisy.jpg', picture(1000, 1000))).toBe('data:image/jpeg;base64,JJJJ')
  })

  it('gives null, without an error, for a picture whose pixels cannot be read (tainted canvas) and remembers it', () => {
    taintOnToDataUrl = true
    expect(() => pictureDataUrl('https://other.example/x.png', picture(800, 600))).not.toThrow()
    expect(pictureDataUrl('https://other.example/x.png', picture(800, 600))).toBeNull()
    expect(canvases).toHaveLength(1) // the second answer came from the cache
  })

  it('falls back (null, no error, marked failed) when the foreignObject probe taints the canvas, as Safari does', () => {
    taintOnRead = true
    const pending: HTMLImageElement[] = []
    // picture mode: the read-back of one pixel is what exposes the taint
    expect(() => cardProbe(card, 'data:image/png;base64,AAAA', pending)).not.toThrow()
    expect(cardProbe(card, 'data:image/png;base64,AAAA', pending)).toBeNull()
    // stand-in mode (no embeddable picture): the same read-back inside the edge factor
    expect(() => cardProbe({ ...card, left: 101 }, null, pending)).not.toThrow()
    expect(cardProbe({ ...card, left: 101 }, null, pending)).toBeNull()
    expect(pending).toHaveLength(0)
  })

  it('returns the probe canvas as the card picture when the browser keeps the canvas readable', () => {
    const r = cardProbe(card, 'data:image/png;base64,AAAA', [])
    expect(r?.picture).not.toBeNull()
    expect(r?.factor).toBeNull()
  })
})

describe('card edge probe: decorated child boxes (slice masonry2)', () => {
  const child: ProbeChild = {
    left: 35.296875, top: 46.640625, width: 135.296875, height: 138.171875,
    boxSizing: 'border-box', backgroundColor: 'rgba(255, 255, 255, 0.15)',
    backgroundImage: 'url(data:image/png;base64,AAAA)', backgroundSize: 'contain', backgroundPosition: '20% 80%', backgroundRepeat: 'no-repeat',
    backgroundOrigin: 'padding-box', backgroundClip: 'border-box',
    borders: ['5px dotted rgb(251, 191, 36)', '5px dotted rgb(251, 191, 36)', '5px dotted rgb(251, 191, 36)', '5px dotted rgb(251, 191, 36)'],
    radii: ['10px', '10px', '10px', '10px 4px'],
  }

  beforeEach(() => {
    clearCardEdgeProbeCache()
    setCardEdgeProbeEnabled(true)
  })

  it('writes a child box with its exact layout numbers, borders, radii and background layers', () => {
    const css = probeChildCss(child)
    expect(css).toContain('position:absolute')
    expect(css).toContain('left:35.296875px')
    expect(css).toContain('width:135.296875px')
    expect(css).toContain('height:138.171875px')
    expect(css).toContain('border-top:5px dotted rgb(251, 191, 36)')
    expect(css).toContain('border-bottom-left-radius:10px 4px')
    expect(css).toContain('background-image:url(data:image/png;base64,AAAA)')
    expect(css).toContain('background-size:contain')
    expect(css).toContain('background-position:20% 80%')
  })

  it('puts the children inside the card of the probe, after the card background, in paint order', () => {
    const second: ProbeChild = { ...child, left: 5, backgroundColor: 'rgb(1, 2, 3)' }
    const svg = probeSvg({ ...card, bare: true, children: [child, second] }, 'none')
    expect(svg).toContain('background:none')
    const first = svg.indexOf('left:35.296875px')
    const next = svg.indexOf('left:5px')
    expect(first).toBeGreaterThan(0)
    expect(next).toBeGreaterThan(first)
    // the children sit inside the card div, not beside it
    expect(svg.indexOf('transform:scale(1.0189069891904385)')).toBeLessThan(first)
  })

  it('keys the cache on the children', () => {
    const a = probeKey({ ...card, bare: true, children: [child] })
    expect(probeKey({ ...card, bare: true, children: [{ ...child, left: 36 }] })).not.toBe(a)
    expect(probeKey({ ...card, bare: true, children: [child] })).toBe(a)
    expect(probeKey(card)).not.toBe(a)
  })
})
