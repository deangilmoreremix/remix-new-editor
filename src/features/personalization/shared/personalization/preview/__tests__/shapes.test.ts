import { describe, expect, it } from 'vitest'
import { MAX_SHAPES, SHAPE_KINDS, buildShapeGeometry, colorOr, defaultShape, formatCounter, nextShapeId, normalizeShapes, shapeTimeline } from '../shapes'
import { createDefaultPreviewSettings, normalizePreviewSettings } from '../presets'

describe('normalizeShapes', () => {
  it('returns undefined for missing or empty data, so old projects have no `shapes` key', () => {
    expect(normalizeShapes(undefined)).toBeUndefined()
    expect(normalizeShapes([])).toBeUndefined()
    expect(normalizeShapes('x')).toBeUndefined()
    expect(normalizeShapes([{ kind: 'nope', id: 'a' }, null, 4])).toBeUndefined()
  })

  it('keeps a valid shape and fills every optional field from the defaults', () => {
    const [s] = normalizeShapes([{ id: 'a', kind: 'star' }])!
    expect(s).toMatchObject({ id: 'a', kind: 'star', visible: true, points: 5, opacity: 1, rotation: 0, animation: 'fade', startFrame: 0 })
    expect(s.endFrame).toBeUndefined()
  })

  it('clamps numbers and rejects NaN, and drops duplicate ids', () => {
    const out = normalizeShapes([
      { id: 'a', kind: 'rect', opacity: 9, rotation: 999, strokeWidth: -4, width: NaN, points: 99, startFrame: -5 },
      { id: 'a', kind: 'circle' },
    ])!
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ opacity: 1, rotation: 180, strokeWidth: 0, width: 0.3, points: 12, startFrame: 0 })
  })

  it('refuses colours that are not plain paint (no url(), var() or expressions)', () => {
    expect(colorOr('url(https://x/y.png)', '#fff')).toBe('#fff')
    expect(colorOr('var(--x)', '#fff')).toBe('#fff')
    expect(colorOr('expression(alert(1))', '#fff')).toBe('#fff')
    expect(colorOr('#ff0000', '#fff')).toBe('#ff0000')
    expect(colorOr('rgba(0,0,0,0.5)', '#fff')).toBe('rgba(0,0,0,0.5)')
    expect(colorOr('none', '#fff')).toBe('none')
    expect(normalizeShapes([{ id: 'a', kind: 'rect', fill: 'url(#x)' }])![0].fill).toBe('#ffffff')
  })

  it('caps the number of shapes', () => {
    const many = Array.from({ length: MAX_SHAPES + 10 }, (_, i) => ({ id: `s${i}`, kind: 'rect' }))
    expect(normalizeShapes(many)).toHaveLength(MAX_SHAPES)
  })

  it('keeps counter and progress-bar fields, and strips control characters and unsafe font names', () => {
    const [c] = normalizeShapes([{ id: 'c', kind: 'counter', to: 250, prefix: '$\u0007', suffix: '+', decimals: 9, fontFamily: 'x;}body{', fontWeight: 650 }])!
    expect(c).toMatchObject({ to: 250, prefix: '$', suffix: '+', decimals: 4, fontWeight: 700 })
    expect(c.fontFamily).toBeUndefined()
    const [b] = normalizeShapes([{ id: 'b', kind: 'progress-bar', value: 140 }])!
    expect(b.value).toBe(100)
    expect(b.trackColor).toBeTruthy()
  })

  it('round-trips through normalize again unchanged (idempotent)', () => {
    const once = normalizeShapes(SHAPE_KINDS.map((k, i) => defaultShape(k, `s${i}`)))!
    expect(normalizeShapes(once)).toEqual(once)
  })
})

describe('settings back-compat', () => {
  it('an old project with no shapes restores with no `shapes` key', () => {
    const old = JSON.parse(JSON.stringify(createDefaultPreviewSettings()))
    delete old.shapes
    const restored = normalizePreviewSettings(old)
    expect('shapes' in restored).toBe(false)
    expect('lotties' in restored).toBe(false)
  })
  it('saved shapes survive a normalize round trip', () => {
    const base = createDefaultPreviewSettings()
    const restored = normalizePreviewSettings({ ...base, shapes: [defaultShape('star', 'a', { fill: '#ff0000' })] })
    expect(restored.shapes).toHaveLength(1)
    expect(restored.shapes![0].fill).toBe('#ff0000')
  })
})

describe('buildShapeGeometry', () => {
  it.each(SHAPE_KINDS.filter((k) => k !== 'progress-bar' && k !== 'counter' && k !== 'bar-chart' && k !== 'line-chart' && k !== 'donut-chart'))('%s produces a path that fits its box', (kind) => {
    const g = buildShapeGeometry(defaultShape(kind, 'a', { width: 0.2, height: 0.1 }), 1920, 1080)
    expect(g.d.length).toBeGreaterThan(5)
    expect(g.width).toBe(kind === 'circle' || kind === 'pie' ? 192 : 384)
    expect(g.length).toBeGreaterThan(0)
    if (kind !== 'line' && kind !== 'divider') expect(g.height).toBeGreaterThan(0)
    expect(g.d).not.toContain('NaN')
  })
  it('a circle is round whatever the box ratio', () => {
    const g = buildShapeGeometry(defaultShape('circle', 'a', { width: 0.2, height: 0.05 }), 1920, 1080)
    expect(g.width).toBe(g.height)
  })
  it('a line is horizontal with the box width as its length', () => {
    const g = buildShapeGeometry(defaultShape('line', 'a', { width: 0.5 }), 1920, 1080)
    expect(g).toMatchObject({ d: 'M 0 0 L 960 0', length: 960, height: 0 })
  })
  it('the stroke width scales with the short side (a 1080-px reference)', () => {
    const s = defaultShape('rect', 'a', { stroke: '#fff', strokeWidth: 10 })
    expect(buildShapeGeometry(s, 1920, 1080).strokePx).toBe(10)
    expect(buildShapeGeometry(s, 1080, 1920).strokePx).toBe(10)
    expect(buildShapeGeometry(s, 960, 540).strokePx).toBe(5)
    expect(buildShapeGeometry({ ...s, stroke: 'none' }, 1920, 1080).strokePx).toBe(0)
  })
})

describe('shapeTimeline', () => {
  const line = defaultShape('line', 'l', { drawIn: 30, startFrame: 10, animation: 'none' })
  const g = buildShapeGeometry(line, 1920, 1080)
  it('is visible only between its start and end frame', () => {
    const s = { ...line, endFrame: 50 }
    expect(shapeTimeline(s, 9, g).visible).toBe(false)
    expect(shapeTimeline(s, 10, g).visible).toBe(true)
    expect(shapeTimeline(s, 50, g).visible).toBe(true)
    expect(shapeTimeline(s, 51, g).visible).toBe(false)
    expect(shapeTimeline({ ...s, visible: false }, 20, g).visible).toBe(false)
  })
  it('draws the stroke with a dash offset that goes from the full length to zero (evolvePath)', () => {
    const start = shapeTimeline(line, 10, g)
    const mid = shapeTimeline(line, 25, g)
    const end = shapeTimeline(line, 40, g)
    expect(start.draw).toBe(0)
    // evolvePath hides a not-yet-drawn path with an offset of 1.5x its length (its documented rounding guard).
    expect(start.strokeDashoffset).toBeCloseTo(g.length * 1.5, 3)
    expect(mid.draw).toBeGreaterThan(0.5) // eased out
    expect(mid.draw).toBeLessThan(1)
    expect(mid.strokeDashoffset!).toBeLessThan(start.strokeDashoffset!)
    expect(end.draw).toBe(1)
    expect(end.strokeDashoffset).toBeCloseTo(0, 3)
    expect(shapeTimeline(line, 999, g).draw).toBe(1)
  })
  it('has no dash when there is no draw-in', () => {
    const t = shapeTimeline({ ...line, drawIn: undefined }, 12, g)
    expect(t.draw).toBe(1)
    expect(t.strokeDasharray).toBeUndefined()
  })
  it('counts from `from` to `to`, monotonically, and ends exactly on `to`', () => {
    const c = defaultShape('counter', 'c', { from: 0, to: 1250, drawIn: 30, animation: 'none' })
    const values = [0, 5, 10, 20, 30, 60].map((f) => shapeTimeline(c, f, undefined).counter)
    expect(values[0]).toBe(0)
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1])
    expect(values[4]).toBe(1250)
    expect(values[5]).toBe(1250)
  })
  it('counts downwards too', () => {
    const c = defaultShape('counter', 'c', { from: 100, to: 0, drawIn: 10, animation: 'none' })
    expect(shapeTimeline(c, 5, undefined).counter).toBeLessThan(100)
    expect(shapeTimeline(c, 10, undefined).counter).toBe(0)
  })
})

describe('formatCounter / ids', () => {
  it('formats with grouping, decimals, prefix and suffix', () => {
    expect(formatCounter({ decimals: 0, prefix: '$', suffix: '+' }, 1249.6)).toBe('$1,250+')
    expect(formatCounter({ decimals: 1, prefix: '', suffix: '%' }, 12.345)).toBe('12.3%')
    expect(formatCounter({}, 7)).toBe('7')
  })
  it('makes unique ids', () => {
    const a = defaultShape('star', nextShapeId([], 'star'))
    expect(nextShapeId([a], 'star')).not.toBe(a.id)
  })
})
