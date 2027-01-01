// final54: case specs for the Firefox vs Chromium export comparison (shape cases copied from final45-shapes.mjs and final51-shapes.mjs).
const hide = Object.fromEntries(['productImage', 'headline', 'businessName', 'cta', 'tagline', 'offer', 'logo'].map((k) => [k, { visible: false }]))
const KINDS = ['rect', 'rounded-rect', 'circle', 'ellipse', 'triangle', 'polygon', 'star', 'arrow', 'line', 'divider', 'progress-bar', 'counter', 'heart', 'pie', 'callout', 'path', 'bar-chart']
const COLORS = ['#f59e0b', '#22c55e', '#ef4444', '#a855f7', '#06b6d4', '#ec4899']
const base = (kind, i, cols, rows) => {
  const col = i % cols, row = Math.floor(i / cols)
  const x = (col + 0.5) / cols, y = (row + 0.5) / rows
  const linear = kind === 'line' || kind === 'divider'
  return { id: `shape-${kind}-1`, kind, visible: true, x, y, width: 0.8 / cols, height: linear ? 0 : 0.8 / cols * 0.8, rotation: 0, opacity: 1, fill: linear || kind === 'path' ? 'none' : COLORS[i % COLORS.length], stroke: linear || kind === 'path' ? '#ffffff' : '#111111', strokeWidth: linear || kind === 'path' ? 8 : 4, cornerRadius: 0.25, points: kind === 'star' ? 5 : 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, drawIn: 10,
    ...(kind === 'progress-bar' ? { height: 0.03, trackColor: 'rgba(255,255,255,0.3)', value: 70 } : {}), ...(kind === 'counter' ? { from: 0, to: 250, decimals: 0, prefix: '$', suffix: '+', fontSize: 0.8 / cols * 0.45, fontWeight: 800, fill: '#ffffff', stroke: 'none', strokeWidth: 0 } : {}),
    ...(kind === 'pie' ? { value: 65, stroke: 'none', strokeWidth: 0 } : {}), ...(kind === 'bar-chart' ? { values: [40, 70, 55, 95] } : {}), ...(kind === 'path' ? { pathPreset: 'wave' } : {}) }
}
const gridCase = (aspect) => {
  const cols = aspect === '9:16' ? 3 : aspect === '1:1' ? 4 : 6
  const rows = Math.ceil(KINDS.length / cols)
  return { id: `grid-${aspect.replace(':', 'x')}`, aspect, frame: 20, layerPatch: hide, settings: { durationInFrames: 30, shapes: KINDS.map((k, i) => base(k, i, cols, rows)) } }
}
const B = (kind, over) => ({ id: `shape-${kind}-1`, kind, visible: true, x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0, opacity: 1, fill: '#f59e0b', stroke: 'none', strokeWidth: 0, cornerRadius: 0.25, points: 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, ...over })
const badgeCase = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const w = tall ? 0.8 : sq ? 0.7 : 0.4
  const rows = tall ? [0.12, 0.26, 0.42, 0.58, 0.74] : sq ? [0.14, 0.32, 0.5, 0.72] : [0.15, 0.4, 0.62, 0.85]
  const shapes = [
    B('badge', { id: 'shape-badge-1', x: 0.5, y: rows[0], width: w, height: 0.07, fill: '#f59e0b', badgeText: 'NEW', badgeStyle: 'pill', textColor: '#111111' }),
    B('badge', { id: 'shape-badge-2', x: 0.5, y: rows[1], width: w, height: 0.07, fill: '#ef4444', badgeText: 'FREE SHIPPING TODAY', badgeStyle: 'ribbon', textColor: '#ffffff' }),
    B('badge', { id: 'shape-badge-3', x: 0.5, y: rows[2], width: tall ? 0.5 : 0.22, height: tall ? 0.5 : 0.22, fill: '#22c55e', stroke: '#064e3b', strokeWidth: 4, badgeText: 'BEST SELLER 2025', badgeStyle: 'seal', textColor: '#ffffff' }),
    B('badge', { id: 'shape-badge-4', x: 0.5, y: rows[3], width: w * 0.6, height: 0.06, fill: '#3b82f6', badgeText: 'LIMITED TIME OFFER ONLY THIS WEEK AT PARTICIPATING STORES', badgeStyle: 'pill', textColor: '#ffffff' }),
  ]
  return { id: `badges-${aspect.replace(':', 'x')}`, aspect, frame: 20, layerPatch: hide, settings: { durationInFrames: 30, shapes } }
}
const chartCase = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const cw = tall ? 0.86 : sq ? 0.8 : 0.3
  const pos = tall ? [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]] : sq ? [[0.5, 0.2], [0.5, 0.52], [0.5, 0.84]] : [[0.18, 0.5], [0.5, 0.5], [0.82, 0.5]]
  const ch = tall ? 0.3 : sq ? 0.22 : 0.3
  const lab = { showValues: true, showAxis: true, suffix: '%', textColor: '#ffffff', fontSize: tall ? 0.03 : 0.022, drawIn: 20 }
  const shapes = [
    B('bar-chart', { id: 'shape-bar-chart-1', x: pos[0][0], y: pos[0][1], width: cw, height: ch, fill: '#22c55e', values: [40, 80, 60, 95], labels: ['Mon', 'Tue', 'Wednesday sessions', 'Thu'], ...lab }),
    B('line-chart', { id: 'shape-line-chart-1', x: pos[1][0], y: pos[1][1], width: cw, height: ch, fill: '#f59e0b', stroke: '#f59e0b', strokeWidth: 5, values: [20, 55, 40, 85, 70], labels: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], ...lab }),
    B('donut-chart', { id: 'shape-donut-chart-1', x: pos[2][0], y: pos[2][1], width: tall ? 0.6 : sq ? 0.5 : 0.28, height: tall ? 0.6 : sq ? 0.5 : 0.3, fill: '#3b82f6', values: [50, 30, 20], labels: ['Web', 'Store', 'Phone'], ...lab, showAxis: false }),
  ]
  return { id: `charts-${aspect.replace(':', 'x')}`, aspect, frame: 40, layerPatch: hide, settings: { durationInFrames: 60, shapes } }
}
const VL = (id, over) => ({ id, name: id, src: '/fixtures/vl-count.mp4', visible: true, x: 0.5, y: 0.5, width: 0.4, aspect: 1.6, rotation: 0, opacity: 1, radius: 0, trimStart: 0, rate: 1, muted: true, volume: 0, startFrame: 0, ...over })
const maskCase = (aspect) => {
  const tall = aspect === '9:16'
  const vw = tall ? 0.8 : 0.4
  const pos = tall ? [[0.5, 0.27], [0.5, 0.73]] : [[0.27, 0.5], [0.73, 0.5]]
  const shapes = [
    B('star', { id: 'shape-star-1', x: pos[0][0], y: pos[0][1], width: vw, height: vw, maskTarget: 'vlayer-1', drawIn: 30, points: 5, innerRatio: 0.5 }),
    B('heart', { id: 'shape-heart-1', x: pos[1][0], y: pos[1][1], width: vw * 0.85, height: vw * 0.8, rotation: 20, maskTarget: 'vlayer-2' }),
  ]
  const videoLayers = [VL('vlayer-1', { x: pos[0][0], y: pos[0][1], width: vw, aspect: 1 }), VL('vlayer-2', { x: pos[1][0], y: pos[1][1], width: vw, aspect: 1, trimStart: 0.4 })]
  return { id: `mask-${aspect.replace(':', 'x')}`, aspect, frame: 12, layerPatch: hide, settings: { durationInFrames: 45, shapes, videoLayers } }
}
export const shapeCases = (aspect) => [gridCase(aspect), badgeCase(aspect), chartCase(aspect), maskCase(aspect)]
