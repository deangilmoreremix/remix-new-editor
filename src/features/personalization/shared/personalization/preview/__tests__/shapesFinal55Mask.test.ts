import { describe, expect, it } from 'vitest'
import { defaultShape, MASK_MAIN_TARGET, normalizeShapes, type ShapeLayer } from '../shapes'
import { maskClipPathFor, maskPathAt } from '../shapeExtras'

const star = (over: Partial<ShapeLayer> = {}) => defaultShape('star', 'shape-star-1', { x: 0.5, y: 0.5, width: 0.4, height: 0.4, maskTarget: MASK_MAIN_TARGET, animation: 'none', ...over })
/** Bounding box of the numbers in a mask path (all coordinates are absolute composition px). */
const bbox = (d: string) => {
  const n = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1)
  return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) }
}

describe('main picture as a mask target', () => {
  it('keeps the main target id through normalization; a shape without a mask gains no key', () => {
    const [s] = normalizeShapes([{ id: 'shape-star-1', kind: 'star', maskTarget: MASK_MAIN_TARGET }])!
    expect(s.maskTarget).toBe(MASK_MAIN_TARGET)
    const [old] = normalizeShapes([{ id: 'shape-rect-1', kind: 'rect' }])!
    expect(old).not.toHaveProperty('maskTarget')
  })
  it('gives a clip path for the main target only and not for a layer id', () => {
    const shapes = [star()]
    expect(maskClipPathFor(shapes, MASK_MAIN_TARGET, 5, 1920, 1080)).toMatch(/^path\('M/)
    expect(maskClipPathFor(shapes, 'vlayer-1', 5, 1920, 1080)).toBeUndefined()
  })
  it('is centred on the shape at 16:9, 9:16 and 1:1', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      const b = bbox(maskPathAt(star(), 0, w, h)!)
      expect((b.l + b.r) / 2).toBeCloseTo(w / 2, 0)
      expect((b.t + b.b) / 2).toBeGreaterThan(h / 2 - h * 0.05)
      expect(b.r - b.l).toBeLessThanOrEqual(0.4 * w + 1)
    }
  })
})

describe('mask keyframes', () => {
  const W = 1920, H = 1080
  const kfs = [
    { frame: 0, easing: 'linear' as const, dx: 0, dy: 0, scale: 1, rotation: 0 },
    { frame: 30, easing: 'linear' as const, dx: 0.2, dy: -0.1, scale: 0.5, rotation: 90 },
  ]
  it('without keyframes the path is unchanged', () => {
    const a = maskPathAt(star(), 12, W, H)
    const b = maskPathAt(star({ keyframes: undefined }), 12, W, H)
    expect(a).toBe(b)
  })
  it('moves with the keyframed offset (frame 30 = 0.2 W right, 0.1 H up)', () => {
    const s = star({ keyframes: kfs })
    const a = bbox(maskPathAt(s, 0, W, H)!), b = bbox(maskPathAt(s, 30, W, H)!)
    const cx = (x: { l: number; r: number }) => (x.l + x.r) / 2
    expect(cx(b) - cx(a)).toBeCloseTo(0.2 * W, 0)
  })
  it('scales about the shape centre: half the scale = half the size', () => {
    const s = star({ keyframes: [{ frame: 0, easing: 'linear', scale: 1 }, { frame: 30, easing: 'linear', scale: 0.5 }] })
    const a = bbox(maskPathAt(s, 0, W, H)!), b = bbox(maskPathAt(s, 30, W, H)!)
    expect((b.r - b.l) / (a.r - a.l)).toBeCloseTo(0.5, 2)
    expect((b.l + b.r) / 2).toBeCloseTo((a.l + a.r) / 2, 0)
  })
  it('rotates: a quarter turn of a wide rectangle swaps its extents', () => {
    const rect = (kf: ShapeLayer['keyframes']) => defaultShape('rect', 'shape-rect-1', { x: 0.5, y: 0.5, width: 0.4, height: 0.1, maskTarget: MASK_MAIN_TARGET, animation: 'none', keyframes: kf })
    const a = bbox(maskPathAt(rect(undefined), 0, W, H)!)
    const b = bbox(maskPathAt(rect([{ frame: 0, easing: 'linear', rotation: 90 }]), 0, W, H)!)
    expect(b.r - b.l).toBeCloseTo(a.b - a.t, 0)
    expect(b.b - b.t).toBeCloseTo(a.r - a.l, 0)
  })
  it('follows the motion path and the keyframes together', () => {
    const s = star({ motionPath: { preset: 'arc', dx: 0.3, dy: 0, delay: 0, duration: 30 }, keyframes: [{ frame: 0, easing: 'linear', dx: 0 }, { frame: 30, easing: 'linear', dx: 0.1 }] })
    const a = bbox(maskPathAt(s, 0, W, H)!), b = bbox(maskPathAt(s, 30, W, H)!)
    expect((b.l + b.r) / 2 - (a.l + a.r) / 2).toBeCloseTo(0.4 * W, 0)
  })
})
