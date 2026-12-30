import { describe, expect, it } from 'vitest'
import { buildShapeGeometry, defaultShape, normalizeShapes, MAX_CHART_VALUES, type ShapeLayer } from '../shapes'
import { chartLayout, chartScale, formatChartNumber, niceScale, shapeFont } from '../shapeExtras'

const font = shapeFont({ fontWeight: 600 })
const mk = (kind: ShapeLayer['kind'], over: Partial<ShapeLayer> = {}) => defaultShape(kind, `shape-${kind}-1`, over)
const lay = (s: ShapeLayer, W = 1920, H = 1080) => { const g = buildShapeGeometry(s, W, H); return { g, l: chartLayout(s, g.width, g.height, W, font) } }

describe('chart axis beyond 0..100', () => {
  it('niceScale gives round ticks that cover the largest value', () => {
    expect(niceScale(1250)).toEqual({ max: 1500, ticks: [0, 500, 1000, 1500] })
    expect(niceScale(87).ticks).toEqual([0, 50, 100])
    expect(niceScale(37).ticks).toEqual([0, 10, 20, 30, 40])
    expect(niceScale(0.8).ticks.at(-1)).toBeCloseTo(0.8, 6)
    expect(niceScale(12000).max).toBe(15000)
    for (const m of [1, 7, 99, 100, 101, 999, 4321, 1e6, 3.3e7]) { const sc = niceScale(m); expect(sc.max).toBeGreaterThanOrEqual(m); expect(sc.ticks.length).toBeLessThanOrEqual(6) }
  })
  it('keeps the classic 0 / 50 / 100 axis for old charts, grows it above 100 or with autoScale', () => {
    expect(chartScale({}, [40, 80, 100])).toEqual({ max: 100, ticks: [0, 50, 100] })
    expect(chartScale({}, [40, 250]).max).toBe(300)
    expect(chartScale({ autoScale: true }, [40, 80]).ticks).toEqual([0, 20, 40, 60, 80, 100].slice(0, 5))
  })
  it('formats large numbers short', () => { expect(formatChartNumber(1500)).toBe('1500'); expect(formatChartNumber(12000)).toBe('12k'); expect(formatChartNumber(2500000)).toBe('2.5M') })
  it('bar heights and axis labels follow the scale at 16:9, 9:16 and 1:1', () => {
    for (const [W, H] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      const s = mk('bar-chart', { values: [250, 1000, 1250], labels: ['a', 'b', 'c'], showAxis: true, showValues: true, suffix: '$', width: 0.4, height: 0.25 })
      const { l } = lay(s, W, H)
      expect(l.scale.max).toBe(1500)
      expect(l.axis.map((a) => a.text)).toEqual(['0$', '500$', '1000$', '1500$'])
      expect(l.values.map((v) => v.ratio)).toEqual([250 / 1500, 1000 / 1500, 1250 / 1500])
      // the grid line of the top tick is the top of the plot
      expect(l.grid[3]).toBeCloseTo(l.plot.y, 3)
    }
  })
  it('normalizes values above 100 and old charts unchanged', () => {
    const [c] = normalizeShapes([{ id: 'shape-bar-chart-1', kind: 'bar-chart', values: [10, 5000, -3, 'x'] }])!
    expect(c.values).toEqual([10, 5000, 0])
    const [old] = normalizeShapes([{ id: 'shape-bar-chart-1', kind: 'bar-chart', values: [40, 65], labels: ['a', 'b'] }])!
    expect(old).not.toHaveProperty('series')
    expect(old).not.toHaveProperty('autoScale')
    expect(old).not.toHaveProperty('showLegend')
  })
})

describe('more than 8 categories', () => {
  const names = Array.from({ length: 16 }, (_, i) => `Week ${i + 1} sales`)
  const vals = Array.from({ length: 16 }, (_, i) => 20 + ((i * 37) % 70))
  it('is accepted up to the cap', () => {
    const [c] = normalizeShapes([{ id: 'shape-bar-chart-1', kind: 'bar-chart', values: Array.from({ length: 40 }, () => 5), labels: Array.from({ length: 40 }, (_, i) => `c${i}`) }])!
    expect(c.values).toHaveLength(MAX_CHART_VALUES)
    expect(c.labels).toHaveLength(MAX_CHART_VALUES)
    const [d] = normalizeShapes([{ id: 'shape-donut-chart-1', kind: 'donut-chart', values: Array.from({ length: 12 }, () => 5) }])!
    expect(d.values).toHaveLength(8)
  })
  it('thins labels so every drawn label fits its room and none overlap (measured by layoutText)', () => {
    for (const [W, H] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      const s = mk('bar-chart', { values: vals, labels: names, width: W > H ? 0.5 : 0.9, height: 0.25, showAxis: true })
      const { l, g } = lay(s, W, H)
      expect(l.categoryStep).toBeGreaterThan(1)
      expect(l.categories.length).toBeLessThan(16)
      const sorted = [...l.categories].sort((a, b) => a.cx - b.cx)
      for (let i = 1; i < sorted.length; i++) expect(sorted[i].cx - sorted[i].widthPx / 2).toBeGreaterThanOrEqual(sorted[i - 1].cx + sorted[i - 1].widthPx / 2 - 0.5)
      for (const c of sorted) { expect(c.cx - c.widthPx / 2).toBeGreaterThanOrEqual(-0.5); expect(c.cx + c.widthPx / 2).toBeLessThanOrEqual(g.width + 0.5) }
      expect(l.bars).toHaveLength(16)
    }
  })
  it('does not thin short names, and never changes a chart of 8 or fewer', () => {
    const short = lay(mk('bar-chart', { values: vals, labels: vals.map((_, i) => String(i + 1)), width: 0.5, height: 0.25 })).l
    expect(short.categoryStep).toBe(1)
    expect(short.categories).toHaveLength(16)
    const eight = lay(mk('bar-chart', { values: vals.slice(0, 8), labels: names.slice(0, 8), width: 0.3, height: 0.2 })).l
    expect(eight.categoryStep).toBe(1)
    expect(eight.categories).toHaveLength(8)
  })
  it('line chart with 20 points keeps one point per category', () => {
    const { l } = lay(mk('line-chart', { values: Array.from({ length: 20 }, (_, i) => i * 4), labels: Array.from({ length: 20 }, (_, i) => `Day ${i + 1}`), width: 0.5, height: 0.25 }))
    expect(l.points).toHaveLength(20)
    expect(l.linePath.split('L')).toHaveLength(20)
  })
})

describe('multiple series', () => {
  const two = (kind: 'bar-chart' | 'line-chart', over: Partial<ShapeLayer> = {}) => mk(kind, { values: [40, 80, 60], series: [{ name: 'Online', values: [20, 100, 90] }], seriesName: 'Store', labels: ['Mon', 'Tue', 'Wed'], width: 0.4, height: 0.28, ...over })
  it('normalizes: pads / cuts to the category count, caps at 3 extra, drops junk, keeps old charts clean', () => {
    const [c] = normalizeShapes([{ id: 'shape-bar-chart-1', kind: 'bar-chart', values: [1, 2, 3], seriesName: 'A', series: [{ name: 'B', values: [5] }, { name: 'C', values: [1, 2, 3, 4, 5], color: '#f00' }, { values: 'x' }, { name: 'D', values: [1] }, { name: 'E', values: [1] }, { name: 'F', values: [1] }] }])!
    expect(c.series).toHaveLength(3)
    expect(c.series![0].values).toEqual([5, 0, 0])
    expect(c.series![1].values).toEqual([1, 2, 3])
    expect(c.series![1].color).toBe('#f00')
    expect(c.seriesName).toBe('A')
    const [d] = normalizeShapes([{ id: 'shape-donut-chart-1', kind: 'donut-chart', values: [1, 2], series: [{ name: 'x', values: [1, 2] }] }])!
    expect(d).not.toHaveProperty('series')
  })
  it('grouped bars: one bar per series and category, inside their slot, in distinct colours', () => {
    for (const [W, H] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
      const { l } = lay(two('bar-chart'), W, H)
      expect(l.bars).toHaveLength(6)
      expect(new Set(l.seriesColors).size).toBe(2)
      const slot = l.plot.w / 3
      for (const b of l.bars) { expect(b.x).toBeGreaterThanOrEqual(l.plot.x + b.cat * slot - 0.01); expect(b.x + b.w).toBeLessThanOrEqual(l.plot.x + (b.cat + 1) * slot + 0.01) }
      const c0 = l.bars.filter((b) => b.cat === 0)
      expect(c0[0].x + c0[0].w).toBeLessThanOrEqual(c0[1].x + 0.01)
    }
  })
  it('multi-line: one path per series; legend entries with names, inside the box, above the plot', () => {
    const { l, g } = lay(two('line-chart', { fill: '#f59e0b', stroke: '#f59e0b', strokeWidth: 5 }))
    expect(l.lines).toHaveLength(2)
    expect(l.lines[1].path).not.toBe(l.lines[0].path)
    expect(l.legend.map((x) => x.text)).toEqual(['Store', 'Online'])
    for (const e of l.legend) { expect(e.cx - e.widthPx / 2).toBeGreaterThanOrEqual(0); expect(e.cx + e.widthPx / 2).toBeLessThanOrEqual(g.width); expect(e.cy).toBeLessThan(l.plot.y) }
    expect(l.lines.every((x) => x.points.every((p) => p.y >= l.plot.y - 0.01 && p.y <= l.plot.y + l.plot.h + 0.01))).toBe(true)
  })
  it('the legend wraps to a second row in a narrow chart and the plot gets shorter', () => {
    const wide = lay(two('bar-chart', { series: [{ name: 'Online orders', values: [1, 2, 3] }, { name: 'Phone orders', values: [1, 2, 3] }], seriesName: 'In store orders', width: 0.9 }), 1920, 1080).l
    const narrow = lay(two('bar-chart', { series: [{ name: 'Online orders', values: [1, 2, 3] }, { name: 'Phone orders', values: [1, 2, 3] }], seriesName: 'In store orders', width: 0.3 }), 1920, 1080).l
    expect(new Set(narrow.legend.map((e) => e.cy)).size).toBeGreaterThan(new Set(wide.legend.map((e) => e.cy)).size)
    expect(narrow.plot.y).toBeGreaterThan(wide.plot.y)
  })
  it('legend can be turned off, and a single series has none', () => {
    expect(lay(two('bar-chart', { showLegend: false })).l.legend).toHaveLength(0)
    expect(lay(mk('bar-chart', { values: [1, 2] })).l.legend).toHaveLength(0)
  })
  it('the axis covers every series', () => {
    expect(lay(two('bar-chart', { series: [{ name: 'B', values: [500, 900, 2000] }] })).l.scale.max).toBe(2000)
  })
  it('grouped value labels are left out when the bars are too narrow for any number', () => {
    const many = Array.from({ length: 12 }, (_, i) => 1000 + i)
    const { l } = lay(mk('bar-chart', { values: many, series: [{ name: 'B', values: many }, { name: 'C', values: many }], showValues: true, width: 0.3, height: 0.25 }))
    expect(l.valuesHidden).toBe(true)
    expect(l.values).toHaveLength(0)
  })
})
