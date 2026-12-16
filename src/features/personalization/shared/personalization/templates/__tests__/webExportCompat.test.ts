import { describe, it, expect } from 'vitest'
import { fadeToSelf, irisHoleClipPath, offCenterRadial, perspectiveTransform, rotateYForWebRenderer } from '../designs/webExportCompat/compat'

describe('perspectiveTransform (a parent `perspective` property as a transform function)', () => {
  it('is a bare perspective() when the vanishing point is the transform origin', () => {
    expect(perspectiveTransform({ perspective: 2200 })).toBe('perspective(2200px)')
    expect(perspectiveTransform({ perspective: 1600, vanishingPoint: { x: 960, y: 540 }, transformOrigin: { x: 960, y: 540 } })).toBe('perspective(1600px)')
  })
  it('moves the vanishing point to the parent centre for a child pivoting about its left edge', () => {
    expect(perspectiveTransform({ perspective: 1600, vanishingPoint: { x: 960, y: 540 }, transformOrigin: { x: 0, y: 540 } })).toBe(
      'translate(960px, 0px) perspective(1600px) translate(-960px, 0px)',
    )
  })
  it('never lets the perspective distance reach zero', () => {
    expect(perspectiveTransform({ perspective: 0 })).toBe('perspective(1px)')
  })
})

describe('rotateYForWebRenderer (3D turn the web renderer can actually draw)', () => {
  const probe = (angle: number) => rotateYForWebRenderer({ angle, perspective: 900, frame: { width: 640, height: 360 }, transformOrigin: { x: 320, y: 180 } })
  it('writes perspective() + rotateY() at the design perspective while the renderer can project the face', () => {
    expect(probe(50)).toEqual({ transform: 'perspective(900px) rotateY(50deg)', flattened: false, perspective: 900 })
  })
  it('matches the angle the real renderer stopped drawing at (reproduced in Chromium: draws 70 degrees, nothing from 72)', () => {
    expect(probe(70).flattened).toBe(false)
    expect(probe(72).flattened).toBe(true)
  })
  it('weakens the perspective just enough on the frames it cannot draw, more the closer to edge-on', () => {
    const a = probe(72).perspective
    const b = probe(80).perspective
    const c = probe(88).perspective
    expect(a).toBeGreaterThan(900)
    expect(b).toBeGreaterThan(a)
    expect(c).toBeGreaterThan(b)
    // the weakened perspective is itself drawable (the renderer needs 320 / tan(angle) >= half frame... at least d > w/2 * tan)
    expect(a).toBeLessThan(900 * 4)
    expect(probe(88).transform).toBe(`perspective(${c}px) rotateY(88deg)`)
  })
  it('is symmetric for a turn to the other side and for the back face (angle + 180)', () => {
    expect(probe(-70).flattened).toBe(false)
    expect(probe(-72).flattened).toBe(true)
    expect(probe(335).flattened).toBe(false)
    expect(probe(335 - 360).flattened).toBe(false)
  })
  it('a far perspective keeps more angles drawable than a near one', () => {
    const at = (perspective: number, angle: number) => rotateYForWebRenderer({ angle, perspective, frame: { width: 1920, height: 1080 }, transformOrigin: { x: 960, y: 540 } }).flattened
    expect(at(2200, 60)).toBe(false)
    expect(at(2200, 70)).toBe(true)
    expect(at(8000, 70)).toBe(false)
  })
  it('draws an exactly edge-on turn without perspective', () => {
    expect(probe(90)).toEqual({ transform: 'rotateY(90deg)', flattened: true, perspective: 0 })
  })
  it('keeps the vanishing point at the stage centre for a page pivoting about its left edge', () => {
    const r = rotateYForWebRenderer({ angle: 40, perspective: 1600, frame: { width: 1920, height: 1080 }, vanishingPoint: { x: 960, y: 540 }, transformOrigin: { x: 0, y: 540 } })
    expect(r.transform).toBe('translate(960px, 0px) perspective(1600px) translate(-960px, 0px) rotateY(40deg)')
    expect(r.flattened).toBe(false)
  })
})

describe('offCenterRadial (radial-gradient at X% Y% as a centred gradient in a moved box)', () => {
  it('uses the farthest-corner radius of the original gradient', () => {
    const g = offCenterRadial({ shape: 'circle', width: 100, height: 50, cx: 30, cy: 20, stops: [{ color: 'red', at: 0 }, { color: 'blue', at: 1 }] })
    const radius = Math.hypot(70, 30)
    expect(g.radiusX).toBeCloseTo(radius, 6)
    expect(g.width).toBeCloseTo(radius * 2, 6)
    expect(g.left).toBeCloseTo(30 - radius, 6)
    expect(g.top).toBeCloseTo(20 - radius, 6)
  })
  it('rescales stops by 1/sqrt(2) because the renderer measures to the corner of the box', () => {
    const g = offCenterRadial({ width: 100, height: 100, cx: 50, cy: 50, stops: [{ color: 'red', at: 0 }, { color: 'blue', at: 0.6 }] })
    expect(g.background).toBe(`radial-gradient(circle, red 0%, blue ${Math.round(0.6 * 100 * Math.SQRT1_2 * 1000) / 1000}%)`)
  })
  it('keeps the farthest-side ratio for an ellipse', () => {
    const g = offCenterRadial({ shape: 'ellipse', width: 200, height: 100, cx: 100, cy: 45, stops: [{ color: 'red', at: 0 }, { color: 'blue', at: 1 }] })
    expect(g.radiusX).toBeCloseTo(100 * Math.SQRT2, 6)
    expect(g.radiusY).toBeCloseTo(55 * Math.SQRT2, 6)
    expect(g.background.startsWith('radial-gradient(ellipse, ')).toBe(true)
  })
  it('clamps stop positions to 0..1', () => {
    const g = offCenterRadial({ width: 10, height: 10, cx: 5, cy: 5, stops: [{ color: 'red', at: -1 }, { color: 'blue', at: 4 }] })
    expect(g.background).toContain('red 0%')
    expect(g.background).toContain(`blue ${Math.round(100 * Math.SQRT1_2 * 1000) / 1000}%`)
  })
})

describe('irisHoleClipPath (a punched hole as clip-path: path(evenodd))', () => {
  it('draws the frame rectangle plus the circle with the even-odd rule', () => {
    const d = irisHoleClipPath({ width: 1920, height: 1080, cx: 960, cy: 540, radius: 300 })!
    expect(d.startsWith('path(evenodd, "M0 0H1920V1080H0Z')).toBe(true)
    expect(d).toContain('M660 540a300 300 0 1 0 600 0a300 300 0 1 0 -600 0Z')
  })
  it('is undefined while there is no hole yet', () => {
    expect(irisHoleClipPath({ width: 10, height: 10, cx: 5, cy: 5, radius: 0 })).toBeUndefined()
  })
})

describe('fadeToSelf', () => {
  it('keeps the colour and drops only alpha', () => {
    expect(fadeToSelf('249, 115, 22', 0)).toBe('rgba(249, 115, 22, 0)')
    expect(fadeToSelf('249, 115, 22', 2)).toBe('rgba(249, 115, 22, 1)')
  })
})

describe('rotateYForWebRenderer, axis x (window blinds)', () => {
  const frame = { width: 1920, height: 1080 }
  it('writes rotateX() with the perspective while the slat is drawable, and keeps drawing slats far from the frame origin', () => {
    const low = rotateYForWebRenderer({ axis: 'x', angle: 30, perspective: 806, frame, transformOrigin: { x: 960, y: 945 } })
    expect(low).toEqual({ transform: 'perspective(806px) rotateX(30deg)', flattened: false, perspective: 806 })
  })
  it('weakens the perspective for a slat turned too far (the renderer would draw nothing) instead of dropping it', () => {
    const r = rotateYForWebRenderer({ axis: 'x', angle: 80, perspective: 806, frame, transformOrigin: { x: 960, y: 945 } })
    expect(r.transform).toContain('rotateX(80deg)')
    expect(r.perspective === 0 || r.perspective >= 806).toBe(true)
  })
})
