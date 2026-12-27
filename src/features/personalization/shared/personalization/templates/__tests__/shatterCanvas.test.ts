import { describe, it, expect } from 'vitest'
import { fragmentBounds, gradientLine, parseFirstTextShadow, parseLinearGradient, snapFragmentWindow, splitLineRuns, splitTopLevel } from '../designs/webExportCompat/shatterCanvas'

describe('shatterCanvas helpers (export-only canvas path of shatter-reveal)', () => {
  it('splits at top-level commas only', () => {
    expect(splitTopLevel('135deg, rgba(0, 0, 0, .3) 0%, #fff 100%')).toEqual(['135deg', 'rgba(0, 0, 0, .3) 0%', '#fff 100%'])
  })

  it('parses the design gradients with angle and stops', () => {
    const g = parseLinearGradient('linear-gradient(135deg, #1d4ed8 0%, #7c3aed 50%, #db2777 100%)')!
    expect(g.angleDeg).toBe(135)
    expect(g.stops.map((s) => [s.color, s.position])).toEqual([['#1d4ed8', 0], ['#7c3aed', 0.5], ['#db2777', 1]])
  })

  it('fills missing stop positions and defaults the angle to 180deg', () => {
    const g = parseLinearGradient('linear-gradient(#000, #444, #fff)')!
    expect(g.angleDeg).toBe(180)
    expect(g.stops.map((s) => s.position)).toEqual([0, 0.5, 1])
  })

  it('refuses what it cannot draw so the DOM path stays', () => {
    expect(parseLinearGradient('linear-gradient(to right, #000, #fff)')).toBeNull()
    expect(parseLinearGradient('radial-gradient(#000, #fff)')).toBeNull()
    expect(parseLinearGradient('linear-gradient(90deg, calc(1px) 0%, #fff)')).toBeNull()
  })

  it('gradient line: 90deg runs left to right across the width, 135deg corner to corner', () => {
    expect(gradientLine(90, 200, 100)).toMatchObject({ x0: 0, x1: 200 })
    const d = gradientLine(135, 100, 100)
    expect(d.x0).toBeCloseTo(0)
    expect(d.y0).toBeCloseTo(0)
    expect(d.x1).toBeCloseTo(100)
    expect(d.y1).toBeCloseTo(100)
  })

  it('reads a computed text-shadow', () => {
    expect(parseFirstTextShadow('rgba(0, 0, 0, 0.3) 0px 6px 30px')).toEqual({ color: 'rgba(0, 0, 0, 0.3)', offsetX: 0, offsetY: 6, blur: 30 })
    expect(parseFirstTextShadow('none')).toBeNull()
  })

  it('fragment bounds: unrotated it is the offset window, rotated 90deg a square window keeps its size', () => {
    expect(fragmentBounds({ x0: 10, y0: 20, w: 100, h: 50, offsetX: 5, offsetY: -5, rotationDeg: 0 })).toEqual({ left: 15, top: 15, right: 115, bottom: 65 })
    const b = fragmentBounds({ x0: 0, y0: 0, w: 100, h: 100, offsetX: 0, offsetY: 0, rotationDeg: 90 })
    expect(b.left).toBeCloseTo(0)
    expect(b.right).toBeCloseTo(100)
  })

  it('snaps a window like Chromium: right = round(left) + round(width), not round(right)', () => {
    // scene-shatter-reveal 16:9, row 1 col 2: left 666.63, top 233.27, 293.36 x 153.36. round(right) would be 960 (same here) but round(bottom) is 387.
    const s = snapFragmentWindow(79.906 + 2 * 293.364, 79.906 + 153.364, 293.364, 153.364, 2, 1, 1760.19, 920.19)
    expect(s.clip).toEqual({ x: 667, y: 233, w: 293, h: 153 })
    expect(s.clip.x + s.clip.w).toBe(960)
    expect(s.clip.y + s.clip.h).toBe(386)
    expect(s.tile).toEqual({ x: 80, y: 80, w: 1760, h: 920 })
  })

  it('a settled single window is the whole tile, rounded', () => {
    expect(snapFragmentWindow(79.906, 79.906, 1760.19, 920.19, 0, 0, 1760.19, 920.19)).toEqual({ clip: { x: 80, y: 80, w: 1760, h: 920 }, tile: { x: 80, y: 80, w: 1760, h: 920 } })
  })

  it('splits text into runs at white space and where the line changes (a wrapped hyphenated word is two runs)', () => {
    const text = 'Same-day fix'
    const tops = [10, 10, 10, 10, 10, 50, 50, 50, 0, 90, 90, 90]
    const runs = splitLineRuns(text, tops)
    expect(runs.map((r) => text.slice(r.start, r.end))).toEqual(['Same-', 'day', 'fix'])
    expect(splitLineRuns('One line', [5, 5, 5, 0, 5, 5, 5, 5]).map((r) => [r.start, r.end])).toEqual([[0, 3], [4, 8]])
    expect(splitLineRuns('a  b', [1, 0, 0, 2.5]).length).toBe(2)
    expect(splitLineRuns('ab', [1, 1.9]).length).toBe(1)
  })
})
