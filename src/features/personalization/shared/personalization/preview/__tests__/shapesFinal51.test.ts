import { describe, expect, it } from 'vitest'
import { buildShapeGeometry, defaultShape, normalizeShapes, SHAPE_KINDS, type ShapeLayer } from '../shapes'
import { badgeLayout, chartColors, chartLayout, donutSegmentPath, fitOneLine, mapPathPoints, maskClipPathFor, maskPathAt, shapeFont, shapeSweepBox } from '../shapeExtras'
import { listOverlayItems, itemRect } from '../overlayItems'
import { buildPlacementInput } from '../placement/buildInput'
import { createDefaultPreviewSettings } from '../presets'

const font = shapeFont({ fontWeight: 600 })
const mk = (kind: ShapeLayer['kind'], over: Partial<ShapeLayer> = {}) => defaultShape(kind, `shape-${kind}-1`, over)

describe('badge', () => {
  it('is a shape kind with real geometry in every form and aspect', () => {
    expect(SHAPE_KINDS).toContain('badge')
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) for (const badgeStyle of ['pill', 'ribbon', 'seal'] as const) {
      const g = buildShapeGeometry(mk('badge', { badgeStyle, height: 0.12 }), w, h)
      expect(g.d, badgeStyle).not.toBe('')
      expect(g.length).toBeGreaterThan(0)
    }
  })
  it('fits its text with the shared layout engine: long text shrinks, stays inside the area, seal wraps', () => {
    const short = badgeLayout(mk('badge', { badgeText: 'NEW' }), 500, 120, font)
    const long = badgeLayout(mk('badge', { badgeText: 'LIMITED TIME OFFER ONLY THIS WEEK' }), 500, 120, font)
    expect(long.fontPx).toBeLessThan(short.fontPx)
    expect(long.lines).toHaveLength(1)
    const seal = badgeLayout(mk('badge', { badgeStyle: 'seal', badgeText: 'BEST SELLER 2025', width: 0.2, height: 0.2 }), 300, 300, font)
    expect(seal.lines.length).toBeGreaterThan(1)
    expect(seal.area.w).toBeLessThan(300)
  })
  it('normalizes: text, form, colour; bad values fall back; old shapes unchanged', () => {
    const [b] = normalizeShapes([{ id: 'shape-badge-1', kind: 'badge', badgeText: 'Sale\u0007!', badgeStyle: 'nope', textColor: 'url(x)' }])!
    expect(b.badgeText).toBe('Sale!')
    expect(b.badgeStyle).toBe('pill')
    expect(b.textColor).toBe('#111111')
    const [old] = normalizeShapes([{ id: 'shape-rect-1', kind: 'rect' }])!
    expect(old).not.toHaveProperty('maskTarget')
    expect(old).not.toHaveProperty('labels')
    expect(old).not.toHaveProperty('badgeText')
  })
})

describe('labelled charts', () => {
  it('lays out category labels inside their slots and measures value / axis labels', () => {
    const s = mk('bar-chart', { values: [40, 80, 60], labels: ['Mon', 'Tuesday afternoon sessions', 'Wed'], showValues: true, showAxis: true, suffix: '%', width: 0.3, height: 0.2 })
    const g = buildShapeGeometry(s, 1920, 1080)
    const lay = chartLayout(s, g.width, g.height, 1920, font)
    const slot = lay.plot.w / 3
    expect(lay.categories).toHaveLength(3)
    for (const c of lay.categories) expect(c.widthPx).toBeLessThanOrEqual(slot + 0.5)
    expect(lay.categories[1].text.length).toBeLessThanOrEqual('Tuesday afternoon sessions'.length)
    expect(lay.axis.map((a) => a.text)).toEqual(['0%', '50%', '100%'])
    expect(lay.plot.x).toBeGreaterThan(0)
    expect(lay.values.map((v) => v.text)).toEqual(['40%', '80%', '60%'])
    expect(lay.plot.y + lay.plot.h).toBeLessThan(g.height)
  })
  it('line chart builds a path through every point; donut slices sum to a ring', () => {
    const line = mk('line-chart', { values: [10, 50, 90], labels: ['a', 'b', 'c'] })
    const g = buildShapeGeometry(line, 1920, 1080)
    const lay = chartLayout(line, g.width, g.height, 1920, font)
    expect(lay.points).toHaveLength(3)
    expect(lay.linePath.startsWith('M')).toBe(true)
    expect(lay.points[2].y).toBeLessThan(lay.points[0].y)
    const d = mk('donut-chart', { values: [50, 30, 20], labels: ['A', 'B', 'C'], showValues: true })
    const gd = buildShapeGeometry(d, 1080, 1080)
    const ld = chartLayout(d, gd.width, gd.height, 1080, font)
    expect(ld.donut!.inner).toBeLessThan(ld.donut!.outer)
    expect(ld.values.map((v) => v.text)).toEqual(['50%', '30%', '20%'])
    expect(donutSegmentPath(100, 100, 50, 30, 0, 0.25)).toMatch(/^M .* A .* L .* A .* Z$/)
    expect(donutSegmentPath(100, 100, 50, 30, 0.2, 0.2)).toBe('')
  })
  it('labels are clamped on load; old bar charts load unchanged', () => {
    const [c] = normalizeShapes([{ id: 'shape-line-chart-1', kind: 'line-chart', values: [10, 20, 30], labels: ['x'.repeat(40), 5, 'b'], fontSize: 9, showValues: 'yes' }])!
    expect(c.labels![0]).toHaveLength(18)
    expect(c.labels![1]).toBe('')
    expect(c.fontSize).toBe(0.08)
    expect(c.showValues).toBeUndefined()
    const [bar] = normalizeShapes([{ id: 'shape-bar-chart-1', kind: 'bar-chart', values: [10, 90] }])!
    expect(bar.values).toEqual([10, 90])
    expect(bar.labels).toBeUndefined()
  })
  it('fitOneLine shortens with an ellipsis only when the smallest size still does not fit', () => {
    expect(fitOneLine('OK', 200, 20, font).shortened).toBe(false)
    const r = fitOneLine('An extremely long category name that cannot fit', 60, 20, font)
    expect(r.shortened).toBe(true)
    expect(r.text.endsWith('…')).toBe(true)
  })
})

describe('chart colours', () => {
  it('first slice uses the fill, the others differ from it and from each other', () => {
    const c = chartColors('#3b82f6', 5)
    expect(c[0]).toBe('#3b82f6')
    expect(new Set(c).size).toBe(5)
  })
})

describe('shape masks', () => {
  const mask = mk('circle', { id: 'shape-circle-1', x: 0.5, y: 0.5, width: 0.2, height: 0.2, maskTarget: 'vl-1', drawIn: 20, startFrame: 0, animationDelay: 0 })
  it('gives the target a clip path built from the shape geometry, growing with the draw-in', () => {
    const a = maskPathAt(mask, 2, 1920, 1080)!
    const b = maskPathAt(mask, 40, 1920, 1080)!
    const box = (d: string) => { const n = d.match(/-?\d+(\.\d+)?/g)!.map(Number); const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } }
    expect(box(a).w).toBeLessThan(box(b).w)
    expect(box(b).w).toBeGreaterThan(300)
    expect(box(b).w).toBeLessThan(400)
    expect(maskClipPathFor([mask], 'vl-1', 40, 1920, 1080)).toMatch(/^path\('M /)
    expect(maskClipPathFor([mask], 'other', 40, 1920, 1080)).toBeUndefined()
  })
  it('is inactive outside the shape time range and when hidden; several masks are united', () => {
    const timed = { ...mask, startFrame: 10, endFrame: 30 }
    expect(maskPathAt(timed, 5, 1920, 1080)).toBeNull()
    expect(maskPathAt(timed, 20, 1920, 1080)).not.toBeNull()
    expect(maskPathAt({ ...mask, visible: false }, 20, 1920, 1080)).toBeNull()
    const two = maskClipPathFor([mask, { ...mask, id: 'shape-circle-2', x: 0.2 }], 'vl-1', 40, 1920, 1080)!
    expect((two.match(/M /g) ?? []).length).toBeGreaterThanOrEqual(2)
  })
  it('rotation turns the outline about the centre', () => {
    const bar = mk('rect', { maskTarget: 'vl-1', width: 0.4, height: 0.05, x: 0.5, y: 0.5 })
    const flat = maskPathAt(bar, 0, 1920, 1080)!
    const turned = maskPathAt({ ...bar, rotation: 90 }, 0, 1920, 1080)!
    expect(flat).not.toBe(turned)
    expect(mapPathPoints('M 0 0 L 10 0', (x, y) => [x + 1, y + 2])).toMatch(/M 1 2 L 11 2/)
  })
  it('the mask target is a plain id and never the shape itself', () => {
    const [m] = normalizeShapes([{ id: 'shape-rect-1', kind: 'rect', maskTarget: 'vlayer-1' }])!
    expect(m.maskTarget).toBe('vlayer-1')
    expect(normalizeShapes([{ id: 'shape-rect-1', kind: 'rect', maskTarget: 'shape-rect-1' }])![0].maskTarget).toBeUndefined()
    expect(normalizeShapes([{ id: 'shape-rect-1', kind: 'rect', maskTarget: '<script>' }])![0].maskTarget).toBeUndefined()
  })
})

describe('motion-path shapes: selection box and collisions use the whole trip', () => {
  const mover = mk('circle', { x: 0.1, y: 0.2, width: 0.05, height: 0.05, motionPath: { preset: 's-curve', dx: 0.6, dy: 0.4, delay: 0, duration: 60 } })
  it('the sweep box covers the start and the end of the path', () => {
    const g = buildShapeGeometry(mover, 1920, 1080)
    const sw = shapeSweepBox(mover, g.width, g.height, 1920, 1080)!
    expect(sw.left).toBeLessThanOrEqual(0.1 * 1920 - g.width / 2 + 0.5)
    expect(sw.right).toBeGreaterThanOrEqual(0.1 * 1920 + 0.6 * 1920 + g.width / 2 - 1)
    expect(sw.bottom).toBeGreaterThanOrEqual(0.2 * 1080 + 0.4 * 1080 + g.height / 2 - 1)
    expect(shapeSweepBox(mk('circle'), 10, 10, 1920, 1080)).toBeNull()
  })
  it('an overlay item carries the sweep and itemRect (collision / placement input) uses it', () => {
    const [item] = listOverlayItems({ shapes: [mover], width: 1920, height: 1080 })
    expect(item.sweep).toBeTruthy()
    const r = itemRect(item, 1920, 1080)
    expect(r.width).toBeGreaterThan(0.6 * 1920)
    const still = listOverlayItems({ shapes: [{ ...mover, motionPath: undefined }], width: 1920, height: 1080 })[0]
    expect(itemRect(still, 1920, 1080).width).toBeLessThan(200)
    const settings = { ...createDefaultPreviewSettings(), shapes: [mover] }
    const input = buildPlacementInput({ settings, brand: {} as never })
    const box = input.fixedBoxes?.find((f) => f.id === mover.id)
    expect(box).toBeTruthy()
    expect(box!.rect.width).toBeGreaterThan(0.6 * settings.width * (settings.width / 1920))
  })
  it('orientation widens the box for a long thin shape', () => {
    const arrow = mk('arrow', { width: 0.2, height: 0.02, motionPath: { preset: 'arc', dx: 0.5, dy: 0.3, delay: 0, duration: 30 } })
    const g = buildShapeGeometry(arrow, 1920, 1080)
    const plain = shapeSweepBox(arrow, g.width, g.height, 1920, 1080)!
    const oriented = shapeSweepBox({ ...arrow, motionPath: { ...arrow.motionPath!, orient: true } }, g.width, g.height, 1920, 1080)!
    expect(oriented.bottom - oriented.top).toBeGreaterThan(plain.bottom - plain.top)
  })
})
