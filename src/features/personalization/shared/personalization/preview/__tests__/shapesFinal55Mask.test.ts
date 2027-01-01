import { describe, expect, it } from 'vitest'
import { defaultShape, MASK_MAIN_TARGET, normalizeShapes, type ShapeLayer } from '../shapes'
import { maskClipPathFor, maskPathAt, shapeSweepBox } from '../shapeExtras'
import { listOverlayItems, itemRect } from '../overlayItems'
import { buildPlacementInput } from '../placement/buildInput'
import { createDefaultPreviewSettings } from '../presets'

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

describe('selection box and collision use the real geometry', () => {
  const W = 1920, H = 1080
  const rect = (over: Partial<ShapeLayer> = {}) => defaultShape('rect', 'shape-rect-1', { x: 0.5, y: 0.5, width: 0.2, height: 0.1, animation: 'none', ...over })
  it('a keyframed shape sweeps the box it covers (move + scale + tilt)', () => {
    const s = rect({ keyframes: [{ frame: 0, easing: 'linear', dx: 0, scale: 1 }, { frame: 30, easing: 'linear', dx: 0.3, scale: 2 }] })
    const box = shapeSweepBox(s, 0.2 * W, 0.1 * H, W, H)!
    expect(box.left).toBeCloseTo(0.5 * W - 0.1 * W, 0)
    expect(box.right).toBeCloseTo(0.8 * W + 0.2 * W, 0)
    expect(box.bottom - box.top).toBeCloseTo(0.1 * H * 2, 0)
  })
  it('opacity-only keyframes do not widen the box', () => {
    expect(shapeSweepBox(rect({ keyframes: [{ frame: 0, easing: 'linear', opacity: 0 }, { frame: 20, easing: 'linear', opacity: 1 }] }), 100, 50, W, H)).toBeNull()
  })
  it('motion path + keyframes are swept together and still cover the whole trip', () => {
    const s = rect({ motionPath: { preset: 'arc', dx: 0.3, dy: 0, delay: 0, duration: 30 }, keyframes: [{ frame: 0, easing: 'linear', dy: 0 }, { frame: 30, easing: 'linear', dy: 0.2 }] })
    const box = shapeSweepBox(s, 0.2 * W, 0.1 * H, W, H)!
    expect(box.right).toBeGreaterThan(0.8 * W)
    expect(box.bottom).toBeGreaterThan(0.5 * H + 0.2 * H)
  })
  it('without keyframes the sweep is exactly what it was', () => {
    const s = rect({ motionPath: { preset: 'arc', dx: 0.3, dy: 0, delay: 0, duration: 30 } })
    expect(shapeSweepBox(s, 0.2 * W, 0.1 * H, W, H)).toEqual(shapeSweepBox({ ...s, keyframes: [{ frame: 0, easing: 'linear', opacity: 1 }] }, 0.2 * W, 0.1 * H, W, H))
  })
  it('the overlay item of a keyframed shape carries the sweep; a mask shape is flagged and is no obstacle for text placement', () => {
    const settings = { ...createDefaultPreviewSettings(), shapes: [rect({ keyframes: [{ frame: 0, easing: 'linear', dx: 0 }, { frame: 30, easing: 'linear', dx: 0.3 }] }), star()] }
    const items = listOverlayItems(settings)
    expect(items.find((i) => i.id === 'shape-rect-1')!.sweep).toBeTruthy()
    expect(items.find((i) => i.id === 'shape-star-1')!.mask).toBe(true)
    const input = buildPlacementInput({ settings, brand: settings.brandColors } as never)
    expect(input.fixedBoxes?.map((b) => b.id)).toEqual(['shape-rect-1'])
    const r = itemRect(items.find((i) => i.id === 'shape-rect-1')!, settings.width, settings.height)
    expect(r.width).toBeGreaterThan(0.2 * settings.width + 0.29 * settings.width)
  })
})
