import { describe, it, expect, vi, afterEach } from 'vitest'
import { isIdentityTransform, isTranslateOnly, snapDeltaY, snapEdge } from '../designs/webExportCompat/localSnap'
import { snapShift, snapStageTransforms, setPixelAlignEnabled, setRotatedStageSnapMode, setSpaceSnapEnabled, underRigidSpace } from '../designs/webExportCompat/pixelAlign'
import { parseCssColor, premultipliedGradient } from '../designs/webExportCompat/compat'

describe('snapDeltaY (text top rounded in the local space, half up)', () => {
  it('moves .51 up to the next whole pixel (measured: CTA card of social-reel, 464.51 -> 465)', () => {
    expect(snapDeltaY(464.51)).toBeCloseTo(0.49, 6)
  })
  it('moves .49 down', () => {
    expect(snapDeltaY(100.49)).toBeCloseTo(-0.49, 6)
  })
  it('leaves whole pixels', () => {
    expect(snapDeltaY(33)).toBe(0)
  })
  it('puts float noise on the 1/64 grid first: 517.4999 is 517.5 and rounds up', () => {
    expect(517.4999 + snapDeltaY(517.4999)).toBe(518)
    expect(460.49999999 + snapDeltaY(460.49999999)).toBe(461)
  })
})

describe('snapEdge (origin rounded, far edge round(origin + size))', () => {
  it('gives the measured card box 181.27 + 134.73 -> 181 .. 316', () => {
    expect(snapEdge(181.27, 134.73)).toEqual({ origin: 181, size: 135 })
  })
  it('is not round(size)', () => {
    expect(snapEdge(0.6, 10.5)).toEqual({ origin: 1, size: 10 })
  })
})

describe('isIdentityTransform', () => {
  it('treats none, empty and a unit matrix as identity (they start no snapping space)', () => {
    expect(isIdentityTransform('none')).toBe(true)
    expect(isIdentityTransform('')).toBe(true)
    expect(isIdentityTransform('matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
  })
  it('does not for a scale or a translate', () => {
    expect(isIdentityTransform('matrix(1.77632, 0, 0, 1.77632, 0, 0)')).toBe(false)
    expect(isIdentityTransform('matrix(1, 0, 0, 1, 0, 12)')).toBe(false)
    expect(isIdentityTransform('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBe(false)
  })
})

describe('snapShift (pixelAlign)', () => {
  it('is round(v) - v on the 1/64 grid', () => {
    expect(59.5 + snapShift(59.5)).toBe(60)
    expect(-3.64 + snapShift(-3.64)).toBe(-4)
    expect(12 + snapShift(12)).toBe(12)
  })
})

describe('parseCssColor', () => {
  it('reads hex in all lengths and rgb()/rgba()', () => {
    expect(parseCssColor('#fff')).toEqual([255, 255, 255, 1])
    expect(parseCssColor('#ffffff22')?.[3]).toBeCloseTo(34 / 255, 6)
    expect(parseCssColor('#22c55e')).toEqual([34, 197, 94, 1])
    expect(parseCssColor('rgba(34, 197, 94, 0.5)')).toEqual([34, 197, 94, 0.5])
    expect(parseCssColor('rgb(1 2 3)')).toEqual([1, 2, 3, 1])
  })
  it('returns null for what it cannot read', () => {
    expect(parseCssColor('red')).toBeNull()
    expect(parseCssColor('var(--x)')).toBeNull()
  })
})

describe('premultipliedGradient (CSS interpolates premultiplied, a canvas gradient does not)', () => {
  it('leaves opaque gradients and unparseable ones alone', () => {
    const opaque = 'linear-gradient(135deg, #22c55e, #ffffff)'
    expect(premultipliedGradient(opaque)).toBe(opaque)
    expect(premultipliedGradient('radial-gradient(red, blue)')).toBe('radial-gradient(red, blue)')
    expect(premultipliedGradient('linear-gradient(135deg, red, #ffffff22)')).toBe('linear-gradient(135deg, red, #ffffff22)')
  })
  it('expands a fade to a translucent white into stops whose colour stays the opaque end colour until the alpha is gone', () => {
    const out = premultipliedGradient('linear-gradient(135deg, #22c55e, #ffffff22)', 4)
    const stops = [...out.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\) ([\d.]+)%/g)].map((m) => ({ c: [+m[1], +m[2], +m[3]], a: +m[4], at: +m[5] }))
    expect(stops).toHaveLength(5)
    expect(stops[0]).toMatchObject({ c: [34, 197, 94], a: 1, at: 0 })
    expect(stops[4].a).toBeCloseTo(34 / 255, 3)
    // straight interpolation (what a canvas does) would give red 34 + (255 - 34) / 2 = 144 at the midpoint; premultiplied keeps it close to the green
    const mid = stops[2]
    expect(mid.c[0]).toBeLessThan(80)
    expect(mid.a).toBeCloseTo((1 + 34 / 255) / 2, 3)
  })
})

describe('isTranslateOnly (a translation does not start a snapping space, slice final28)', () => {
  it('is true for none, the identity and any pure translation', () => {
    expect(isTranslateOnly('none')).toBe(true)
    expect(isTranslateOnly(undefined)).toBe(true)
    expect(isTranslateOnly('matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
    expect(isTranslateOnly('matrix(1, 0, 0, 1, 0, 4.68492)')).toBe(true)
  })
  it('is false for a scale, a rotation or anything it cannot parse', () => {
    expect(isTranslateOnly('matrix(1.77632, 0, 0, 1.77632, 0, 0)')).toBe(false)
    expect(isTranslateOnly('matrix(0.99, 0, 0, 0.99, 0, 3)')).toBe(false)
    expect(isTranslateOnly('matrix(0.7, 0.7, -0.7, 0.7, 0, 0)')).toBe(false)
    expect(isTranslateOnly('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBe(false)
  })
})

describe('snapStageTransforms (a browser rounds the paint offset of a scaled stage)', () => {
  class Matrix {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; is2D = true
    constructor(t?: string) {
      const m = t ? /^matrix\(([^)]*)\)$/.exec(t) : null
      if (m) [this.a, this.b, this.c, this.d, this.e, this.f] = m[1].split(',').map(Number)
    }
  }
  const realMatrix = (globalThis as { DOMMatrix?: unknown }).DOMMatrix
  afterEach(() => { vi.restoreAllMocks(); (globalThis as { DOMMatrix?: unknown }).DOMMatrix = realMatrix; setPixelAlignEnabled(true); setRotatedStageSnapMode('all') })

  function setup(transform: string, rect: { left: number; top: number; width: number; height: number }) {
    (globalThis as { DOMMatrix?: unknown }).DOMMatrix = Matrix
    const root = document.createElement('div')
    const stage = document.createElement('div')
    stage.style.position = 'absolute'; stage.style.transform = transform
    root.appendChild(stage); document.body.appendChild(root)
    const parentRect = { left: 0, top: 0, width: 1920, height: 1080, right: 1920, bottom: 1080, x: 0, y: 0, toJSON: () => ({}) }
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(parentRect as DOMRect)
    vi.spyOn(stage, 'getBoundingClientRect').mockImplementation(() => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => (el === stage ? { transform, position: 'absolute', left: '656.25px', top: '0px', transformOrigin: '0px 0px' } : { transform: 'none', position: 'static', left: 'auto', top: 'auto', transformOrigin: '0 0' }) as unknown as CSSStyleDeclaration)
    return { root, stage }
  }

  it('moves a scale(1.6875) stage centred at left 656.25 to the whole pixel 656 (the PixelStage of the pixel designs)', () => {
    const { root, stage } = setup('matrix(1.6875, 0, 0, 1.6875, 0, 0)', { left: 656.25, top: 0, width: 360, height: 640 })
    expect(snapStageTransforms(root)).toBe(1)
    expect(parseFloat(stage.style.left)).toBeCloseTo(656, 4)
    expect(parseFloat(stage.style.top)).toBeCloseTo(0, 4)
  })
  it('gives the position back when the next render has no transform (the write is undone first)', () => {
    const { root, stage } = setup('matrix(1.6875, 0, 0, 1.6875, 0, 0)', { left: 656.25, top: 0, width: 360, height: 640 })
    snapStageTransforms(root)
    expect(stage.getAttribute('data-export-stage-snap')).not.toBeNull()
    vi.mocked(window.getComputedStyle).mockImplementation(() => ({ transform: 'none', position: 'static', left: 'auto', top: 'auto', transformOrigin: '0 0' }) as unknown as CSSStyleDeclaration)
    expect(snapStageTransforms(root)).toBe(0)
    expect(stage.getAttribute('data-export-stage-snap')).toBeNull()
  })
  it('leaves identity matrices and a mirrored rotation alone', () => {
    const identity = setup('matrix(1, 0, 0, 1, 0, 0)', { left: 10.4, top: 3.3, width: 100, height: 100 })
    expect(snapStageTransforms(identity.root)).toBe(0)
    const mirrored = setup('matrix(0.94, 0.33, 0.33, -0.94, 0, 0)', { left: 79.9, top: 79.9, width: 100, height: 100 })
    expect(snapStageTransforms(mirrored.root)).toBe(0)
  })
  it('slice final35: a rotated element is moved to the whole pixel like a scaled one (rve-polaroid-frame, rotate(-2.9deg) at y 229.5)', () => {
    const { root, stage } = setup('matrix(0.998699, -0.0509995, 0.0509995, 0.998699, 0, 0)', { left: 712, top: 229.5, width: 496, height: 621 })
    expect(snapStageTransforms(root)).toBe(1)
    expect(parseFloat(stage.style.top)).toBeCloseTo(0.5, 3) // 229.5 -> 230
    expect(stage.getAttribute('data-export-stage-snap')).not.toBeNull()
  })
  it('rotated mode off leaves it alone (the final31 rule); wide only moves an element that spans most of the design', () => {
    setRotatedStageSnapMode('off')
    const off = setup('matrix(0.94, 0.33, -0.33, 0.94, 0, 0)', { left: 79.9, top: 79.9, width: 100, height: 100 })
    expect(snapStageTransforms(off.root)).toBe(0)
    setRotatedStageSnapMode('wide')
    const small = setup('matrix(0.94, 0.33, -0.33, 0.94, 0, 0)', { left: 79.9, top: 79.9, width: 100, height: 100 })
    expect(snapStageTransforms(small.root)).toBe(0)
    const big = setup('matrix(0.94, 0.33, -0.33, 0.94, 0, 0)', { left: 79.9, top: 79.9, width: 1600, height: 100 })
    expect(snapStageTransforms(big.root)).toBe(1)
  })
  it('does not move a small card riding a spring around scale 1 (measured worse: rve-gallery-grid 9:16 0.83 -> 0.93 %)', () => {
    const { root, stage } = setup('matrix(0.999704, 0, 0, 0.999704, 0, 0)', { left: 124.797, top: 133.594, width: 449.2, height: 484.3 })
    expect(snapStageTransforms(root)).toBe(0)
    expect(stage.style.left).toBe('')
  })
  it('moves an element that spans most of the design even when its scale is close to 1 (scene-kinetic-word-stack, scale 0.9989 across the frame width)', () => {
    const { root, stage } = setup('matrix(0.998851, 0, 0, 0.998851, 0, 0)', { left: 0, top: 623.5, width: 1920, height: 300 })
    expect(snapStageTransforms(root)).toBe(1)
    expect(parseFloat(stage.style.top)).toBeCloseTo(0.5, 3) // 623.5 -> 624: a relative offset of +0.5 on the mocked base top 0
  })
  it('does nothing when the correction is switched off', () => {
    setPixelAlignEnabled(false)
    const { root, stage } = setup('matrix(1.6875, 0, 0, 1.6875, 0, 0)', { left: 656.25, top: 0, width: 360, height: 640 })
    expect(snapStageTransforms(root)).toBe(0)
    expect(stage.style.left).toBe('')
  })
})

describe('slice final50: a scaled box under a rotated (shake) layer is snapped in that layer\'s space', () => {
  class Matrix {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; is2D = true
    constructor(t?: string) {
      const m = t ? /^matrix\(([^)]*)\)$/.exec(t) : null
      if (m) [this.a, this.b, this.c, this.d, this.e, this.f] = m[1].split(',').map(Number)
    }
  }
  const realMatrix = (globalThis as { DOMMatrix?: unknown }).DOMMatrix
  afterEach(() => { vi.restoreAllMocks(); (globalThis as { DOMMatrix?: unknown }).DOMMatrix = realMatrix; setSpaceSnapEnabled(true) })
  const SHAKE = 'matrix(0.999996, -0.00266803, 0.00266803, 0.999996, 6.12733, -1.57223)'
  const SCALE = 'matrix(1.045, 0, 0, 1.045, 0, 0)'

  function setup() {
    (globalThis as { DOMMatrix?: unknown }).DOMMatrix = Matrix
    const root = document.createElement('div')
    const shake = document.createElement('div')
    const box = document.createElement('div')
    shake.appendChild(box); root.appendChild(shake); document.body.appendChild(root)
    const rect = (r: { left: number; top: number; width: number; height: number }) => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(rect({ left: 0, top: 0, width: 2520, height: 1080 }))
    vi.spyOn(shake, 'getBoundingClientRect').mockReturnValue(rect({ left: 0, top: 0, width: 2520, height: 1080 }))
    // the headline box of camera-shake at 21:9 with every transform undone: 1/64 px layout units
    vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(rect({ left: 123.953125, top: 390.703125, width: 2272.09375, height: 218.59375 }))
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => (el === box
      ? { transform: SCALE, position: 'static', left: 'auto', top: 'auto', transformOrigin: '1136.05px 109.297px' }
      : el === shake ? { transform: SHAKE, position: 'absolute', left: '0px', top: '0px', transformOrigin: '1260px 540px' }
      : { transform: 'none', position: 'static', left: 'auto', top: 'auto', transformOrigin: '0 0' }) as unknown as CSSStyleDeclaration)
    return { root, shake, box }
  }

  it('classifies the ancestors: none, a rotation plus translation (rigid), anything else (blocked)', () => {
    const { box } = setup()
    expect(underRigidSpace(box)).toBe('rigid')
    expect(underRigidSpace(document.createElement('div'))).toBe('none')
    vi.mocked(window.getComputedStyle).mockImplementation((el: Element) => ({ transform: el === box ? SCALE : 'matrix(0.9, 0, 0, 0.9, 0, 0)' }) as unknown as CSSStyleDeclaration)
    expect(underRigidSpace(box)).toBe('blocked')
  })
  it('rounds the box origin and its far edges in the shake layer\'s space (123.953 -> 124, 390.703 -> 391, 2272.094 -> 2272, 218.594 -> 219)', () => {
    const { root, box } = setup()
    expect(snapStageTransforms(root)).toBeGreaterThanOrEqual(1)
    expect(parseFloat(box.style.left)).toBeCloseTo(124 - 123.953125, 4)
    expect(parseFloat(box.style.top)).toBeCloseTo(391 - 390.703125, 4)
    expect(parseFloat(box.style.transformOrigin)).toBeCloseTo(2272 / 2, 3)
  })
  it('is off with the switch', () => {
    setSpaceSnapEnabled(false)
    const { root, box } = setup()
    snapStageTransforms(root)
    expect(box.style.left).toBe('')
  })
})
