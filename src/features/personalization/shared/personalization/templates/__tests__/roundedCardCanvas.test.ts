import { describe, it, expect } from 'vitest'
import { cardPlacement, clampRadius, layerBounds, objectFitRect, paintableStyle, paintedRect, parseObjectPosition, parseRadius, snapBox, unpaintableProp } from '../designs/webExportCompat/roundedCardCanvas'

describe('snapBox (Chromium pixel snapping of a transformed box)', () => {
  it('rounds the origin and the far edge (measured: 181.27 + 134.73 became 181 .. 316)', () => {
    expect(snapBox({ left: 40.4, top: 181.27, width: 300.2, height: 134.73 })).toEqual({ left: 40, top: 181, width: 301, height: 135 })
  })
  it('keeps whole boxes', () => {
    expect(snapBox({ left: 10, top: 20, width: 30, height: 40 })).toEqual({ left: 10, top: 20, width: 30, height: 40 })
  })
  it('size is round(origin + size) - round(origin), not round(size)', () => {
    expect(snapBox({ left: 0.6, top: 0, width: 10.5, height: 1 })).toEqual({ left: 1, top: 0, width: 10, height: 1 })
  })
})

describe('cardPlacement / paintedRect', () => {
  it('scales about the centre of the SNAPPED box (browser top edge 189.76 measured, unsnapped box 190.03)', () => {
    const p = cardPlacement({ left: 0, top: 181.27, width: 100, height: 134.73 }, 0.87)
    expect(p.box.top).toBe(181)
    expect(p.box.height).toBe(135)
    const r = paintedRect(p)
    expect(r.top).toBeCloseTo(189.775, 2)
    expect(r.top + r.height).toBeCloseTo(307.225, 2)
  })
})

describe('layerBounds', () => {
  const p = cardPlacement({ left: 100.2, top: 50.7, width: 200, height: 100 }, 0.8)
  it('covers the painted rectangle plus the margin on whole pixels', () => {
    const b = layerBounds(p, 3, { width: 1920, height: 1080 })!
    const r = paintedRect(p)
    expect(b.x).toBeLessThanOrEqual(Math.floor(r.left) - 3)
    expect(b.x + b.w).toBeGreaterThanOrEqual(Math.ceil(r.left + r.width) + 3)
    expect(Number.isInteger(b.x) && Number.isInteger(b.y) && Number.isInteger(b.w) && Number.isInteger(b.h)).toBe(true)
  })
  it('clips to the canvas and returns null when nothing is visible', () => {
    expect(layerBounds(p, 3, { width: 150, height: 1080 })!.x + layerBounds(p, 3, { width: 150, height: 1080 })!.w).toBe(150)
    expect(layerBounds(p, 3, { width: 50, height: 50 })).toBeNull()
  })
})

describe('radius helpers', () => {
  it('reads the computed border-radius', () => {
    expect(parseRadius('14px')).toBe(14)
    expect(parseRadius('10px 20px')).toBe(20)
    expect(parseRadius('')).toBe(0)
    expect(parseRadius('50%')).toBe(0)
  })
  it('never exceeds half the shorter side', () => {
    expect(clampRadius(999, 100, 40)).toBe(20)
    expect(clampRadius(14, 100, 40)).toBe(14)
    expect(clampRadius(-3, 100, 40)).toBe(0)
  })
})

describe('objectFitRect', () => {
  it('cover crops the longer side, centred', () => {
    const r = objectFitRect('cover', 600, 400, 200, 200)!
    expect(r.dw).toBe(200)
    expect(r.sh).toBe(400)
    expect(r.sw).toBeCloseTo(400)
    expect(r.sx).toBeCloseTo(100)
  })
  it('contain letterboxes, centred', () => {
    const r = objectFitRect('contain', 600, 200, 300, 300)!
    expect(r.dw).toBe(300)
    expect(r.dh).toBe(100)
    expect(r.dy).toBe(100)
    expect(r.sw).toBe(600)
  })
  it('fill stretches; unknown fits and empty boxes are not drawn', () => {
    expect(objectFitRect('fill', 10, 20, 30, 40)).toMatchObject({ dw: 30, dh: 40, sw: 10, sh: 20 })
    expect(objectFitRect('round', 10, 20, 30, 40)).toBeNull()
    expect(objectFitRect('cover', 0, 20, 30, 40)).toBeNull()
  })
})

describe('paintableStyle', () => {
  const base = { filter: 'none', transform: 'none', boxShadow: 'none', clipPath: 'none', backgroundImage: 'none', borderTopWidth: '0px', mixBlendMode: 'normal', textDecorationLine: 'none' }
  it('accepts plain content and linear gradients', () => {
    expect(paintableStyle(base)).toBe(true)
    expect(paintableStyle({ ...base, backgroundImage: 'linear-gradient(135deg, red, blue)' })).toBe(true)
  })
  it.each([
    { filter: 'grayscale(1)' },
    { transform: 'matrix(1, 0, 0, 1, 0, 0)' },
    { boxShadow: '0 0 4px red' },
    { clipPath: 'circle(50%)' },
    { backgroundImage: 'url(a.png)' },
    { borderTopWidth: '2px' },
    { mixBlendMode: 'multiply' },
    { textDecorationLine: 'underline' },
  ])('keeps the DOM path for %o', (patch) => {
    expect(paintableStyle({ ...base, ...patch })).toBe(false)
  })
})

describe('objectFitRect none / scale-down / object-position (slice final28)', () => {
  it('none draws the natural size, centred by default', () => {
    const r = objectFitRect('none', 100, 50, 80, 80)!
    expect(r).toMatchObject({ dw: 100, dh: 50, dx: -10, dy: 15 })
  })
  it('scale-down is the smaller of none and contain', () => {
    expect(objectFitRect('scale-down', 100, 50, 200, 200)).toMatchObject({ dw: 100, dh: 50 })
    expect(objectFitRect('scale-down', 400, 200, 200, 200)).toMatchObject({ dw: 200, dh: 100 })
  })
  it('places a contained picture by a percent or px object-position', () => {
    const pos = parseObjectPosition('0% 100%')!
    expect(objectFitRect('contain', 100, 50, 200, 200, pos)).toMatchObject({ dx: 0, dy: 100, dw: 200, dh: 100 })
    const px = parseObjectPosition('10px 20px')!
    expect(objectFitRect('contain', 100, 50, 200, 200, px)).toMatchObject({ dx: 10, dy: 20 })
  })
  it('positions the crop window of a cover picture by percent and refuses px', () => {
    const r = objectFitRect('cover', 200, 100, 100, 100, parseObjectPosition('0% 50%')!)!
    expect(r.sx).toBe(0)
    expect(objectFitRect('cover', 200, 100, 100, 100, parseObjectPosition('5px 50%')!)).toBeNull()
  })
  it('parseObjectPosition reads the computed form and rejects keywords', () => {
    expect(parseObjectPosition('50% 50%')).toEqual({ x: { value: 50, unit: '%' }, y: { value: 50, unit: '%' } })
    expect(parseObjectPosition('left top')).toBeNull()
    expect(parseObjectPosition('')).toEqual({ x: { value: 50, unit: '%' }, y: { value: 50, unit: '%' } })
  })
})

describe('unpaintableProp names the first unsupported property', () => {
  const base = { filter: 'none', transform: 'none', boxShadow: 'none', clipPath: 'none', backgroundImage: 'none', borderTopWidth: '0px', mixBlendMode: 'normal', textDecorationLine: 'none' }
  it('is none for a paintable style and names the culprit otherwise', () => {
    expect(unpaintableProp(base)).toBe('none')
    expect(unpaintableProp({ ...base, filter: 'blur(4px)' })).toContain('filter')
    expect(unpaintableProp({ ...base, boxShadow: '0 0 4px red' })).toBe('box-shadow')
    expect(unpaintableProp({ ...base, backgroundImage: 'url(a.png)' })).toContain('background-image')
  })
})

describe('slice final50: LayoutUnit-quantised snapping', () => {
  it('takes a half-pixel tie up even when the measured value carries float noise', async () => {
    const { snapBox, snapChildInCard, q64 } = await import('../designs/webExportCompat/roundedCardCanvas')
    expect(q64(389.49997)).toBe(389.5)
    expect(snapBox({ left: 10, top: 389.49997, width: 20, height: 100 }).top).toBe(390)
    expect(snapChildInCard({ left: 14.49997, top: 14.49997, width: 20, height: 20 }, { left: 10, top: 10 }).left).toBe(15)
  })
})
