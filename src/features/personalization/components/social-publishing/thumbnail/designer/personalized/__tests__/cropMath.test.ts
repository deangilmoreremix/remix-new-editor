import { describe, expect, it } from 'vitest'
import { ASPECTS, cropRect, dragView, outputSize } from '../../cropMath'

const inside = (r: { sx: number; sy: number; sw: number; sh: number }, w: number, h: number) => r.sx >= -1e-6 && r.sy >= -1e-6 && r.sx + r.sw <= w + 1e-6 && r.sy + r.sh <= h + 1e-6
const view = (o = {}) => ({ aspect: null as number | null, zoom: 1, cx: 0.5, cy: 0.5, ...o })

describe('crop and reposition', () => {
  it('keeps the whole picture at zoom 1 in its own shape', () => {
    expect(cropRect(800, 600, view())).toEqual({ sx: 0, sy: 0, sw: 800, sh: 600 })
  })
  it('makes the largest rectangle of the wanted shape that fits', () => {
    const sq = cropRect(800, 600, view({ aspect: 1 }))
    expect(sq.sw).toBeCloseTo(600); expect(sq.sh).toBeCloseTo(600)
    const wide = cropRect(800, 600, view({ aspect: 16 / 9 }))
    expect(wide.sw / wide.sh).toBeCloseTo(16 / 9); expect(wide.sw).toBeCloseTo(800)
  })
  it('zooms in on the middle and stays inside the picture at every corner', () => {
    for (const aspect of [null, 1, 16 / 9, 3 / 4]) for (const zoom of [1, 2.5, 5]) for (const [cx, cy] of [[0, 0], [1, 1], [0, 1], [1, 0], [0.5, 0.5]]) {
      const r = cropRect(1000, 700, view({ aspect, zoom, cx, cy }))
      expect(inside(r, 1000, 700)).toBe(true)
      if (aspect) expect(r.sw / r.sh).toBeCloseTo(aspect, 5)
    }
    expect(cropRect(1000, 1000, view({ zoom: 2 }))).toEqual({ sx: 250, sy: 250, sw: 500, sh: 500 })
  })
  it('treats a bad zoom or position as the default instead of throwing', () => {
    expect(inside(cropRect(500, 500, view({ zoom: Number.NaN, cx: Number.NaN })), 500, 500)).toBe(true)
    expect(cropRect(500, 500, view({ zoom: 99 })).sw).toBeCloseTo(100)
  })
  it('moves the picture with the drag and never past its edge', () => {
    const v = view({ zoom: 2 })
    const right = dragView(1000, 1000, v, 60, 0, 240, 240) // drag the picture right: show more of its left side
    expect(right.cx).toBeLessThan(0.5)
    const far = dragView(1000, 1000, v, 10000, 10000, 240, 240)
    expect(inside(cropRect(1000, 1000, far), 1000, 1000)).toBe(true)
    expect(far.cx).toBeCloseTo(0.25); expect(far.cy).toBeCloseTo(0.25)
  })
  it('limits the result to 1600 pixels on the long side and never makes it bigger', () => {
    expect(outputSize({ sx: 0, sy: 0, sw: 4000, sh: 2000 })).toEqual({ w: 1600, h: 800 })
    expect(outputSize({ sx: 0, sy: 0, sw: 300, sh: 200 })).toEqual({ w: 300, h: 200 })
  })
  it('offers a keep-the-shape choice first', () => { expect(ASPECTS[0].value).toBeNull() })
})
