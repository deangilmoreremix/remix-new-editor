import { describe, it, expect } from 'vitest'
import { fadeToSelf, irisHoleClipPath, mixTowardsHex, offCenterRadial, outsideCircleStyle, perspectiveTransform, rotateYForWebRenderer, silhouetteOfFace, sizedRadial, sizedRadialPercent, stripeRects } from '../designs/webExportCompat/compat'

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

describe('sizedRadial / sizedRadialPercent (explicit-radius radial-gradient as a centred gradient in a moved box)', () => {
  it('puts the box at twice the radii around the centre and rescales the stops by 1/sqrt(2)', () => {
    const g = sizedRadial({ radiusX: 100, radiusY: 50, cx: 20, cy: 0, stops: [{ color: 'red', at: 0 }, { color: 'blue', at: 1 }] })
    expect([g.left, g.top, g.width, g.height]).toEqual([-80, -50, 200, 100])
    expect(g.background).toBe('radial-gradient(ellipse, red 0%, blue 70.711%)')
  })
  it('is a circle when the radii are equal, and the percent form needs no pixel size', () => {
    expect(sizedRadial({ radiusX: 40, radiusY: 40, cx: 0, cy: 0, stops: [{ color: 'red', at: 0 }] }).background).toMatch(/^radial-gradient\(circle,/)
    const p = sizedRadialPercent({ rx: 0.78, ry: 0.72, cx: 0.5, cy: 0.48, stops: [{ color: 'rgba(0,0,0,0)', at: 0.52 }, { color: 'rgba(0,0,0,0.7)', at: 1 }] })
    expect(p).toMatchObject({ left: '-28%', top: '-24%', width: '156%', height: '144%' })
    expect(p.background).toBe('radial-gradient(ellipse, rgba(0,0,0,0) 36.77%, rgba(0,0,0,0.7) 70.711%)')
  })
})

describe('stripeRects (a repeating-linear-gradient as rects)', () => {
  it('starts the stripes at the bottom edge for "up" like 0deg, one per period', () => {
    const r = stripeRects({ width: 100, height: 20, direction: 'up', period: 5, stripes: [{ offset: 0, size: 2, color: 'k' }] })
    expect(r).toHaveLength(4)
    expect(r[0]).toEqual({ x: 0, y: 18, width: 100, height: 2, fill: 'k' })
    expect(r[3].y).toBe(3)
  })
  it('clips the last stripe at the edge and supports "right"', () => {
    const r = stripeRects({ width: 7, height: 4, direction: 'right', period: 3, stripes: [{ offset: 0, size: 1, color: 'r' }, { offset: 1, size: 1, color: 'g' }, { offset: 2, size: 1, color: 'b' }] })
    expect(r.map((x) => x.x)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(r[0]).toMatchObject({ y: 0, width: 1, height: 4 })
  })
})

describe('outsideCircleStyle / mixTowardsHex', () => {
  it('is a solid fill with a circular hole, and a plain fill at radius 0', () => {
    const c = outsideCircleStyle({ width: 200, height: 100, radius: 30, color: '#123456' })
    expect(c.background).toBe('#123456')
    expect(c.clipPath).toContain('evenodd')
    expect(outsideCircleStyle({ width: 200, height: 100, radius: 0, color: '#123456' }).clipPath).toBeUndefined()
  })
  it('mixes six-digit hex colours and leaves anything else alone', () => {
    expect(mixTowardsHex('#ffffff', '#000000', 0.5)).toBe('#808080')
    expect(mixTowardsHex('#ffffff', '#28c98b', 0)).toBe('#ffffff')
    expect(mixTowardsHex('white', '#000000', 0.5)).toBe('white')
  })
})

describe('silhouetteOfFace / rotateYForWebRenderer approximate (nearly edge-on faces)', () => {
  const frame = { width: 1920, height: 1080 }
  const turned = (angle: number) => rotateYForWebRenderer({ angle, perspective: 2200, frame, transformOrigin: { x: 960, y: 540 }, approximate: true })
  it('leaves drawable angles as a real 3D transform', () => {
    const r = turned(40)
    expect(r.strips).toBeUndefined()
    expect(r.transform).toBe('perspective(2200px) rotateY(40deg)')
  })
  it('draws a face the renderer cannot project as strips that follow the true projection (width, height, keystone)', () => {
    const r = turned(80)
    expect(r.strips).toBeDefined()
    expect(r.strips!.length).toBe(48)
    expect(r.hidden).toBe(false)
    const mats = r.strips!.map((st) => /matrix\(([^)]+)\)/.exec(st.transform)![1].split(',').map(Number))
    // x scale is the same sign everywhere and the strips tile continuously: strip k ends where strip k+1 starts (screen x).
    const W = 1920
    for (let k = 0; k < mats.length - 1; k++) {
      const [a, , , , e] = mats[k]
      const [a2, , , , e2] = mats[k + 1]
      expect(a * ((W * (k + 1)) / 48) + e).toBeCloseTo(a2 * ((W * (k + 1)) / 48) + e2, 1)
    }
    // keystone: the half turned towards the viewer is taller than the far half (height scale d decreases from the near edge to the far edge, or the reverse, monotonically).
    const heights = mats.map((m) => m[3])
    const increasing = heights.every((h, i) => i === 0 || h >= heights[i - 1] - 1e-9)
    const decreasing = heights.every((h, i) => i === 0 || h <= heights[i - 1] + 1e-9)
    expect(increasing || decreasing).toBe(true)
    expect(Math.abs(heights[0] - heights[heights.length - 1])).toBeGreaterThan(0.05)
    // the whole silhouette is a narrow sliver at 80 degrees (cos 80 is about 0.17)
    const widthOnScreen = mats.reduce((sum, m) => sum + m[0] * (W / 48), 0)
    expect(widthOnScreen).toBeGreaterThan(0)
    expect(widthOnScreen).toBeLessThan(W * 0.5)
  })
  it('marks a face turned away from the viewer as hidden', () => {
    const r = turned(80 + 180)
    expect(r.strips).toBeDefined()
    expect(r.hidden).toBe(true)
  })
  it('without approximate it still weakens the perspective (unchanged behaviour)', () => {
    const r = rotateYForWebRenderer({ angle: 80, perspective: 2200, frame, transformOrigin: { x: 960, y: 540 } })
    expect(r.strips).toBeUndefined()
    expect(r.flattened).toBe(true)
  })
  it('silhouetteOfFace returns null when a corner is behind the camera', () => {
    // perspective(100px) rotateY(60deg) in a 1920 wide frame puts the near corners behind the camera plane
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / 100, 0, 0, 0, 1]
    const rot = (deg: number) => { const r = (deg * Math.PI) / 180; return [Math.cos(r), 0, -Math.sin(r), 0, 0, 1, 0, 0, Math.sin(r), 0, Math.cos(r), 0, 0, 0, 0, 1] }
    const mul = (a: number[], b: number[]) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r2 = 0; r2 < 4; r2++) for (let k = 0; k < 4; k++) o[c * 4 + r2] += a[k * 4 + r2] * b[c * 4 + k]; return o }
    expect(silhouetteOfFace(mul(m, rot(-60)), { width: 1920, height: 1080 })).toBeNull()
  })
})
