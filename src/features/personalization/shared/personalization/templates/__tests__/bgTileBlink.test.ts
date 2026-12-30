import { describe, it, expect } from 'vitest'
import { backgroundTile, blinkSingleTile, positionFractions } from '../designs/webExportCompat/richCardCanvas'

describe('positionFractions', () => {
  it('reads percentages', () => {
    expect(positionFractions('20% 80%')).toEqual([0.2, 0.8])
    expect(positionFractions('50% 50%')).toEqual([0.5, 0.5])
  })
  it('rejects px offsets and malformed values', () => {
    expect(positionFractions('10px 20%')).toBeNull()
    expect(positionFractions('')).toBeNull()
    expect(positionFractions('20%')).toBeNull()
  })
})

describe('blinkSingleTile (measured in Chromium: standalone page, 480x360 checker, 0 differing pixels)', () => {
  const snap = (_a: 0 | 1, v: number) => Math.round(v)
  it('box 20,20 240x100 contain 20% 80%: a 133 x 100 tile at x 41', () => {
    const tile = backgroundTile('contain', '20% 80%', 'no-repeat', 240, 100, 480, 360)!
    expect(tile.w).toBeCloseTo(133.33, 1)
    const t = blinkSingleTile(tile, [0.2, 0.8], { left: 20, top: 20, width: 240, height: 100 }, snap)
    expect(t).toEqual({ x: 41, y: 20, w: 133, h: 100 })
  })
  it('free space comes from the unsnapped area: 240 x 180.5 box, snapped height 181 (tile 240 x 180)', () => {
    const tile = backgroundTile('contain', '20% 80%', 'no-repeat', 240, 181, 480, 360)!
    const t = blinkSingleTile(tile, [0.2, 0.8], { left: 20, top: 20, width: 240, height: 180.5 }, snap)
    expect(t).toEqual({ x: 20, y: 20, w: 240, h: 180 })
  })
  it('uses the supplied snapping space (card relative)', () => {
    const tile = backgroundTile('contain', '50% 50%', 'no-repeat', 100, 100, 100, 100)!
    const t = blinkSingleTile(tile, [0.5, 0.5], { left: 10.4, top: 10.4, width: 100, height: 100 }, (_a, v) => Math.round(v) + 1)
    expect(t).toEqual({ x: 11, y: 11, w: 100, h: 100 })
  })
})
