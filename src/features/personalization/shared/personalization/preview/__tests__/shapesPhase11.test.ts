import { describe, expect, it } from 'vitest'
import { PATH_PRESET_IDS, SHAPE_KINDS, buildShapeGeometry, defaultShape, motionPathPx, motionPathState, normalizeMotionPath, normalizeShapes, safePathData, shapeTimeline } from '../shapes'
import { createDefaultPreviewSettings, normalizePreviewSettings } from '../presets'
import { listOverlayItems } from '../overlayItems'

describe('Phase 11 shape kinds', () => {
  it('every new kind builds real geometry inside its box at three aspect ratios', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      for (const kind of ['heart', 'pie', 'callout', 'path'] as const) {
        const g = buildShapeGeometry(defaultShape(kind, `s-${kind}`), w, h)
        expect(g.d, kind).not.toBe('')
        expect(g.length, kind).toBeGreaterThan(0)
        expect(g.width, kind).toBeGreaterThan(0)
      }
    }
  })
  it('a drawn path is fitted to its box and drawn by evolvePath', () => {
    const s = defaultShape('path', 'p', { pathPreset: 'wave', drawIn: 30, startFrame: 0, animationDelay: 0 })
    const g = buildShapeGeometry(s, 1920, 1080)
    const half = shapeTimeline(s, 8, g)
    const done = shapeTimeline(s, 60, g)
    expect(half.strokeDasharray).toBeTruthy()
    expect(Number(half.strokeDashoffset)).toBeGreaterThan(0)
    expect(Number(done.strokeDashoffset)).toBeCloseTo(0, 3)
  })
  it('a pie fills up with the draw-in progress', () => {
    const s = defaultShape('pie', 'p', { value: 100 })
    expect(buildShapeGeometry(s, 1920, 1080, 0.25).length).toBeLessThan(buildShapeGeometry(s, 1920, 1080, 1).length)
  })
  it('custom path data is validated: only path commands, must parse, must have length', () => {
    expect(safePathData('M 0 0 L 100 50 L 200 0')).toBeTruthy()
    expect(safePathData('javascript:alert(1)')).toBeUndefined()
    expect(safePathData('M 0 0 <script>')).toBeUndefined()
    expect(safePathData('L 0 0 10 10')).toBeUndefined()
    expect(safePathData('M 0 0 ' + 'L 1 1 '.repeat(500))).toBeUndefined()
    expect(safePathData(42)).toBeUndefined()
  })
  it('normalizes new fields defensively and round-trips', () => {
    const raw = [
      { id: 'a', kind: 'path', pathPreset: 'nope', pathData: 'bad<', motionPath: { preset: 'arc', dx: 9, dy: -9, delay: -3, duration: 0, orient: true } },
      { id: 'b', kind: 'bar-chart', values: [10, 500, 'x', -4] },
      { id: 'c', kind: 'bar-chart', values: [1] },
    ]
    const out = normalizeShapes(raw)!
    expect(out[0]).toMatchObject({ pathPreset: 'wave', motionPath: { preset: 'arc', dx: 1.5, dy: -1.5, delay: 0, duration: 1, orient: true } })
    expect(out[0].pathData).toBeUndefined()
    expect(out[1].values).toEqual([10, 500, 0])
    expect(out[2].values).toEqual(defaultShape('bar-chart', 'x').values)
    expect(normalizeShapes(out)).toEqual(out)
  })
  it('old saved projects (no motionPath, old kinds) load unchanged', () => {
    const old = [{ id: 'shape-rect-1', kind: 'rect', x: 0.3, y: 0.7, width: 0.2, height: 0.1, fill: '#f59e0b', startFrame: 0, animation: 'none', visible: true }]
    const out = normalizeShapes(old)!
    expect(out[0].motionPath).toBeUndefined()
    expect(out[0]).not.toHaveProperty('pathPreset')
    const settings = normalizePreviewSettings({ ...createDefaultPreviewSettings({ aspectRatio: '16:9' }), shapes: old } as never)
    expect(settings.shapes?.[0]).toMatchObject({ id: 'shape-rect-1', kind: 'rect', x: 0.3 })
  })
  it('lists every kind in SHAPE_KINDS and a motion preset exists for each id', () => {
    expect(SHAPE_KINDS).toEqual(expect.arrayContaining(['heart', 'pie', 'callout', 'path', 'bar-chart']))
    for (const id of PATH_PRESET_IDS) expect(safePathData(motionPathPx({ preset: id, dx: 0.3, dy: 0.1, delay: 0, duration: 30 }, 1920, 1080))).toBeTruthy()
  })
})

describe('motion along a path', () => {
  const s = defaultShape('circle', 'c', { startFrame: 10, animationDelay: 5, motionPath: normalizeMotionPath({ preset: 's-curve', dx: 0.4, dy: 0.2, delay: 5, duration: 60 }) })
  it('sits at its own position before the trip and ends at the far end of the path', () => {
    const a = motionPathState(s, 0, 1920, 1080)
    expect(a).toMatchObject({ x: 0, y: 0, progress: 0 })
    const z = motionPathState(s, 10 + 5 + 5 + 60 + 20, 1920, 1080)
    expect(z.x).toBeCloseTo(0.4 * 1920, 1)
    expect(z.y).toBeCloseTo(0.2 * 1080, 1)
    expect(z.progress).toBe(1)
  })
  it('moves monotonically along x for an S curve and is deterministic per frame', () => {
    let last = -1
    for (let f = 20; f <= 85; f += 5) { const p = motionPathState(s, f, 1920, 1080); expect(p.x).toBeGreaterThanOrEqual(last); last = p.x; expect(motionPathState(s, f, 1920, 1080)).toEqual(p) }
  })
  it('orient turns the shape along the tangent', () => {
    const o = { ...s, motionPath: { ...s.motionPath!, preset: 'arc' as const, dx: 0.4, dy: 0.2, orient: true } }
    const start = motionPathState(o, 20, 1920, 1080)
    const mid = motionPathState(o, 50, 1920, 1080)
    expect(Math.abs(start.rotation - mid.rotation)).toBeGreaterThan(5)
  })
  it('a shape without motionPath does not move', () => {
    expect(motionPathState(defaultShape('rect', 'r'), 50, 1920, 1080)).toMatchObject({ x: 0, y: 0, rotation: 0 })
  })
})

describe('layout engine geometry for the new kinds', () => {
  it('overlay items report real box sizes (selection boxes / collision use them)', () => {
    const shapes = (['heart', 'pie', 'callout', 'path', 'bar-chart'] as const).map((k) => defaultShape(k, `shape-${k}-1`))
    const items = listOverlayItems({ shapes, width: 1920, height: 1080 })
    expect(items).toHaveLength(5)
    for (const it of items) { expect(it.w, it.kind).toBeGreaterThan(10); expect(it.h, it.kind).toBeGreaterThan(10) }
    expect(items.find((i) => i.kind === 'pie')!.resize).toBe('uniform')
    const g = buildShapeGeometry(shapes[2], 1920, 1080)
    expect(items.find((i) => i.kind === 'callout')).toMatchObject({ w: g.width, h: g.height })
  })
})
