'use client'

import { useEffect, useState } from 'react'
import { Shapes, Trash2, Copy } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { ColorField } from './editor/ColorField'
import { C, chipStyle, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { BADGE_STYLES, MASK_MAIN_TARGET, MAX_CHART_VALUES, MAX_DONUT_VALUES, MAX_EXTRA_SERIES, MAX_CHART_VALUE, MAX_SHAPES, PATH_PRESETS, PATH_PRESET_IDS, SHAPE_KINDS, SHAPE_KIND_LABELS, defaultShape, isChartKind, nextShapeId, normalizeMotionPath, safePathData, type BadgeStyle, type ChartSeries, type PathPresetId, type ShapeKind, type ShapeLayer, type ShapeMotionPath } from '../preview/shapes'
import type { PreviewAnimationId, PreviewInputProps } from '../preview/types'

const ANIMATIONS: { id: PreviewAnimationId; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'fade', label: 'Fade' }, { id: 'slide-up', label: 'Slide up' }, { id: 'slide-down', label: 'Slide down' }, { id: 'slide-left', label: 'Slide in from right' }, { id: 'pop', label: 'Pop' },
]
const STROKE_KINDS: ShapeKind[] = ['line', 'divider', 'path']
const NO_FILL_KINDS: ShapeKind[] = ['line', 'divider', 'path']
const MOTION_PRESET_CHOICES: (PathPresetId | 'custom')[] = ['arc', 'wave', 's-curve', 'zigzag', 'loop', 'custom']

/**
 * Shapes and graphics for the video: rectangles, circles, stars, arrows, lines and dividers (drawn with @remotion/shapes and
 * @remotion/paths), a progress bar and an animated counter. Saved with the project and drawn by the same composition in the
 * preview and in the downloaded video. Everything here is plain data; nothing is uploaded and nothing costs credits.
 */
const SHAPE_GEOMETRY: (keyof ShapeLayer)[] = ['x', 'y', 'width', 'height', 'rotation', 'fontSize']

export function ShapesPanel({ inputProps, selectedId: controlledId, onSelectedChange }: { inputProps: PreviewInputProps; selectedId?: string; onSelectedChange?: (id: string) => void }): React.JSX.Element {
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const [open, setOpen] = useState(false)
  const [localId, setLocalId] = useState<string>('')
  // The editor can drive the selection (clicking a shape on the video); on its own the panel keeps its own.
  const selectedId = controlledId ?? localId
  const setSelectedId = (id: string) => { setLocalId(id); onSelectedChange?.(id) }
  const shapes: ShapeLayer[] = previewSettings.shapes ?? []
  const selected = shapes.find((s) => s.id === selectedId) ?? null
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  const brand = previewSettings.brandColors
  // Selecting a shape on the video opens its controls here.
  useEffect(() => { if (controlledId && shapes.some((s) => s.id === controlledId)) setOpen(true) }, [controlledId]) // eslint-disable-line react-hooks/exhaustive-deps
  const write = (next: ShapeLayer[]) => updatePreviewComposition({ shapes: next.length ? next : undefined })
  // A locked shape keeps its position, size and rotation until it is unlocked.
  const patch = (id: string, p: Partial<ShapeLayer>) => write(shapes.map((s) => {
    if (s.id !== id) return s
    if (!s.locked || p.locked === false) return { ...s, ...p }
    const rest = { ...p }
    for (const k of SHAPE_GEOMETRY) delete rest[k]
    return { ...s, ...rest }
  }))
  const add = (kind: ShapeKind) => {
    if (shapes.length >= MAX_SHAPES) return
    const id = nextShapeId(shapes, kind)
    const base = defaultShape(kind, id, { fill: NO_FILL_KINDS.includes(kind) ? 'none' : brand.primary, stroke: STROKE_KINDS.includes(kind) ? brand.text : 'none' })
    write([...shapes, base])
    setSelectedId(id)
  }
  const duplicate = (s: ShapeLayer) => {
    if (shapes.length >= MAX_SHAPES) return
    const id = nextShapeId(shapes, s.kind)
    write([...shapes, { ...s, id, x: Math.min(1, s.x + 0.04), y: Math.min(1, s.y + 0.04) }])
    setSelectedId(id)
  }
  const seconds = (frames: number | undefined) => (frames === undefined ? '' : String(Math.round((frames / fps) * 100) / 100))
  const toFrames = (v: string): number => Math.max(0, Math.round((Number(v) || 0) * fps))

  const slider = (id: string, label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void) => (
    <div>
      <label style={labelStyle} htmlFor={id}>{label}</label>
      <input id={id} data-testid={id} type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
    </div>
  )
  const numberField = (id: string, label: string, value: string, onChange: (v: string) => void, step = 0.1) => (
    <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
      {label}
      <input data-testid={id} type="number" min={0} step={step} style={{ ...inputStyle, minHeight: 30 }} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )

  return (
    <div data-testid="shapes-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Shapes size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="shapes-toggle-panel" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Shapes and graphics {shapes.length ? `· ${shapes.length}` : ''}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ ...hintStyle, margin: 0 }}>Add shapes, lines, a progress bar or a counting number over your video. They are drawn in your downloaded video the same way as in the preview.</p>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {SHAPE_KINDS.map((k) => (
              <button key={k} type="button" data-testid={`shape-add-${k}`} disabled={shapes.length >= MAX_SHAPES} onClick={() => add(k)} style={{ ...chipStyle(false), minHeight: 28, fontSize: 10 }}>
                + {SHAPE_KIND_LABELS[k]}
              </button>
            ))}
          </div>

          {shapes.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
              {shapes.map((s) => (
                <li key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" data-testid={`shape-select-${s.id}`} aria-pressed={s.id === selectedId} onClick={() => setSelectedId(s.id)} style={{ ...chipStyle(s.id === selectedId), minHeight: 28, fontSize: 10, flex: 1, textAlign: 'left', opacity: s.visible ? 1 : 0.5 }}>
                    {SHAPE_KIND_LABELS[s.kind]} · {s.id.replace('shape-', '')}
                  </button>
                  <label style={{ fontSize: 10, color: C.muted, display: 'flex', alignItems: 'center', gap: 3 }}>
                    <input type="checkbox" data-testid={`shape-visible-${s.id}`} checked={s.visible} onChange={(e) => patch(s.id, { visible: e.target.checked })} /> Show
                  </label>
                </li>
              ))}
            </ul>
          )}

          {selected && (
            <div data-testid="shape-inspector" style={{ display: 'grid', gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" data-testid="shape-duplicate" onClick={() => duplicate(selected)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 4 }}><Copy size={12} aria-hidden /> Duplicate</button>
                <label style={{ fontSize: 10, color: C.muted, display: 'flex', alignItems: 'center', gap: 3 }}>
                  <input type="checkbox" data-testid="shape-locked" checked={!!selected.locked} onChange={(e) => patch(selected.id, { locked: e.target.checked || undefined })} /> Lock position
                </label>
                <button type="button" data-testid="shape-delete" onClick={() => { write(shapes.filter((s) => s.id !== selected.id)); setSelectedId('') }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 4 }}><Trash2 size={12} aria-hidden /> Remove</button>
              </div>

              {selected.kind !== 'counter' && !NO_FILL_KINDS.includes(selected.kind) && (
                <ColorField id="shape-fill" label={selected.kind === 'progress-bar' ? 'Bar color' : 'Fill'} ariaLabel="Shape fill color" value={selected.fill === 'none' ? '#ffffff' : selected.fill} onChange={(hex) => patch(selected.id, { fill: hex })} brand={brand} posterUrl={inputProps.posterUrl} />
              )}
              {selected.kind === 'counter' && (
                <ColorField id="shape-fill" label="Text color" ariaLabel="Counter text color" value={selected.fill} onChange={(hex) => patch(selected.id, { fill: hex })} brand={brand} posterUrl={inputProps.posterUrl} />
              )}
              {selected.kind === 'progress-bar' && (
                <ColorField id="shape-track" label="Track color" ariaLabel="Progress track color" value={/^#/.test(selected.trackColor ?? '') ? (selected.trackColor as string) : '#555555'} onChange={(hex) => patch(selected.id, { trackColor: hex })} brand={brand} posterUrl={inputProps.posterUrl} />
              )}
              {selected.kind !== 'counter' && selected.kind !== 'progress-bar' && (
                <>
                  <ColorField id="shape-stroke" label="Outline" ariaLabel="Shape outline color" value={selected.stroke === 'none' ? '#ffffff' : selected.stroke} onChange={(hex) => patch(selected.id, { stroke: hex, strokeWidth: selected.strokeWidth || 6 })} brand={brand} posterUrl={inputProps.posterUrl} />
                  {slider('shape-stroke-width', 'Outline width', selected.stroke === 'none' ? 0 : selected.strokeWidth, 0, 40, 1, (v) => patch(selected.id, { strokeWidth: v, stroke: v > 0 && selected.stroke === 'none' ? brand.text : v === 0 ? 'none' : selected.stroke }))}
                </>
              )}

              {slider('shape-x', 'Left to right', Math.round(selected.x * 100), 0, 100, 1, (v) => patch(selected.id, { x: v / 100 }))}
              {slider('shape-y', 'Top to bottom', Math.round(selected.y * 100), 0, 100, 1, (v) => patch(selected.id, { y: v / 100 }))}
              {slider('shape-width', 'Width', Math.round(selected.width * 100), 1, 100, 1, (v) => patch(selected.id, { width: v / 100 }))}
              {selected.kind !== 'line' && selected.kind !== 'divider' && selected.kind !== 'counter' && selected.kind !== 'pie' && slider('shape-height', 'Height', Math.round(selected.height * 1000) / 10, 0.5, 100, 0.5, (v) => patch(selected.id, { height: v / 100 }))}
              {selected.kind === 'counter' && slider('shape-font-size', 'Text size', Math.round((selected.fontSize ?? 0.08) * 100), 1, 30, 1, (v) => patch(selected.id, { fontSize: v / 100 }))}
              {selected.kind !== 'progress-bar' && selected.kind !== 'counter' && slider('shape-rotation', 'Rotation', selected.rotation, -180, 180, 1, (v) => patch(selected.id, { rotation: v }))}
              {slider('shape-opacity', 'Opacity', Math.round(selected.opacity * 100), 0, 100, 1, (v) => patch(selected.id, { opacity: v / 100 }))}
              {selected.kind === 'rounded-rect' && slider('shape-corner', 'Corner roundness', Math.round(selected.cornerRadius * 100), 0, 50, 1, (v) => patch(selected.id, { cornerRadius: v / 100 }))}
              {(selected.kind === 'polygon' || selected.kind === 'star') && slider('shape-points', selected.kind === 'star' ? 'Points' : 'Sides', selected.points, 3, 12, 1, (v) => patch(selected.id, { points: v }))}
              {selected.kind === 'star' && slider('shape-inner', 'Inner size', Math.round(selected.innerRatio * 100), 20, 90, 1, (v) => patch(selected.id, { innerRatio: v / 100 }))}

              {(selected.kind === 'progress-bar' || selected.kind === 'pie') && slider('shape-value', 'Fills to (%)', selected.value ?? 80, 0, 100, 1, (v) => patch(selected.id, { value: v }))}
              {selected.kind === 'path' && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    Curve
                    <select data-testid="shape-path-preset" style={{ ...inputStyle, minHeight: 30 }} value={selected.pathData ? 'custom' : selected.pathPreset ?? 'wave'} onChange={(e) => (e.target.value === 'custom' ? patch(selected.id, { pathData: selected.pathData ?? PATH_PRESETS[selected.pathPreset ?? 'wave'].d }) : patch(selected.id, { pathPreset: e.target.value as PathPresetId, pathData: undefined }))}>
                      {PATH_PRESET_IDS.map((id) => <option key={id} value={id}>{PATH_PRESETS[id].label}</option>)}
                      <option value="custom">Your own SVG path</option>
                    </select>
                  </label>
                  {selected.pathData !== undefined && (
                    <PathDataField id="shape-path-data" value={selected.pathData} onCommit={(d) => patch(selected.id, { pathData: d })} />
                  )}
                </div>
              )}
              {isChartKind(selected.kind) && (
                <div data-testid="shape-chart-controls" style={{ display: 'grid', gap: 6 }}>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    {selected.kind === 'donut-chart' ? `Slice sizes (comma separated, 2 to ${MAX_DONUT_VALUES})` : `Values (comma separated, 2 to ${MAX_CHART_VALUES}; any size)`}
                    <input data-testid="shape-values" style={{ ...inputStyle, minHeight: 30 }} defaultValue={(selected.values ?? []).join(', ')} key={`${selected.id}-values-${(selected.values ?? []).length}`} onBlur={(e) => { const v = parseNumberList(e.target.value, selected.kind === 'donut-chart' ? MAX_DONUT_VALUES : MAX_CHART_VALUES); if (v.length >= 2) patch(selected.id, { values: v }) }} />
                  </label>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    Labels (comma separated, in the same order; long lists show every other or every third name)
                    <input data-testid="shape-labels" style={{ ...inputStyle, minHeight: 30 }} defaultValue={(selected.labels ?? []).join(', ')} key={`${selected.id}-labels`} placeholder="Mon, Tue, Wed" onBlur={(e) => { const l = e.target.value.split(',').map((t) => t.trim()).slice(0, selected.kind === 'donut-chart' ? MAX_DONUT_VALUES : MAX_CHART_VALUES); patch(selected.id, { labels: l.some(Boolean) ? l : undefined }) }} />
                  </label>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-show-values" checked={!!selected.showValues} onChange={(e) => patch(selected.id, { showValues: e.target.checked || undefined })} /> Show the numbers</label>
                    {selected.kind !== 'donut-chart' && <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-show-axis" checked={!!selected.showAxis} onChange={(e) => patch(selected.id, { showAxis: e.target.checked || undefined })} /> Show the value axis</label>}
                  </div>
                  {selected.kind !== 'donut-chart' && (
                    <>
                      <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-auto-scale" checked={!!selected.autoScale} onChange={(e) => patch(selected.id, { autoScale: e.target.checked || undefined })} /> Fit the axis to the largest number (always on above 100)</label>
                      <ChartSeriesControls shape={selected} onChange={(p) => patch(selected.id, p)} />
                    </>
                  )}
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    After each number (for example % or $)
                    <input data-testid="shape-chart-suffix" maxLength={6} style={{ ...inputStyle, minHeight: 30 }} value={selected.suffix ?? ''} onChange={(e) => patch(selected.id, { suffix: e.target.value || undefined })} />
                  </label>
                  {slider('shape-label-size', 'Label size', Math.round((selected.fontSize ?? 0.022) * 1000) / 10, 1, 8, 0.1, (v) => patch(selected.id, { fontSize: v / 100 }))}
                  <ColorField id="shape-label-color" label="Label color" ariaLabel="Chart label color" value={selected.textColor ?? '#ffffff'} onChange={(hex) => patch(selected.id, { textColor: hex })} brand={brand} posterUrl={inputProps.posterUrl} />
                </div>
              )}
              {selected.kind === 'badge' && (
                <div data-testid="shape-badge-controls" style={{ display: 'grid', gap: 6 }}>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    Badge text
                    <input data-testid="shape-badge-text" maxLength={40} style={{ ...inputStyle, minHeight: 30 }} value={selected.badgeText ?? ''} onChange={(e) => patch(selected.id, { badgeText: e.target.value })} />
                  </label>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                    Form
                    <select data-testid="shape-badge-style" style={{ ...inputStyle, minHeight: 30 }} value={selected.badgeStyle ?? 'pill'} onChange={(e) => patch(selected.id, { badgeStyle: e.target.value as BadgeStyle, ...(e.target.value === 'seal' ? { height: Math.max(selected.height, selected.width) } : {}) })}>
                      {BADGE_STYLES.map((b) => <option key={b} value={b}>{b === 'pill' ? 'Pill label' : b === 'ribbon' ? 'Ribbon' : 'Seal'}</option>)}
                    </select>
                  </label>
                  <ColorField id="shape-badge-color" label="Text color" ariaLabel="Badge text color" value={selected.textColor ?? '#111111'} onChange={(hex) => patch(selected.id, { textColor: hex })} brand={brand} posterUrl={inputProps.posterUrl} />
                </div>
              )}
              {!['counter', 'progress-bar', 'bar-chart', 'line-chart', 'donut-chart', 'line', 'divider'].includes(selected.kind) && (
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                  Use as a mask
                  <select data-testid="shape-mask-target" style={{ ...inputStyle, minHeight: 30 }} value={selected.maskTarget ?? ''} onChange={(e) => patch(selected.id, { maskTarget: e.target.value || undefined })}>
                    <option value="">Not a mask (draw the shape)</option>
                    <option value={MASK_MAIN_TARGET}>The main picture or video</option>
                    {(previewSettings.videoLayers ?? []).map((v) => <option key={v.id} value={v.id}>Clip: {v.name || v.id}</option>)}
                    {(previewSettings.lotties ?? []).map((l) => <option key={l.id} value={l.id}>Animation: {l.name || l.id}</option>)}
                  </select>
                  {selected.maskTarget && <span style={hintStyle}>The shape is not drawn. It clips that layer to its outline, and its outline draw-in time reveals the layer. Its motion path and keyframes (move, size, tilt) move the cut-out too.</span>}
                </label>
              )}
              {selected.kind === 'counter' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {numberField('shape-from', 'Count from', String(selected.from ?? 0), (v) => patch(selected.id, { from: Number(v) || 0 }), 1)}
                  {numberField('shape-to', 'Count to', String(selected.to ?? 100), (v) => patch(selected.id, { to: Number(v) || 0 }), 1)}
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Before<input data-testid="shape-prefix" maxLength={12} style={{ ...inputStyle, minHeight: 30 }} value={selected.prefix ?? ''} onChange={(e) => patch(selected.id, { prefix: e.target.value })} placeholder="$" /></label>
                  <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>After<input data-testid="shape-suffix" maxLength={12} style={{ ...inputStyle, minHeight: 30 }} value={selected.suffix ?? ''} onChange={(e) => patch(selected.id, { suffix: e.target.value })} placeholder="+" /></label>
                  {numberField('shape-decimals', 'Decimals', String(selected.decimals ?? 0), (v) => patch(selected.id, { decimals: Math.max(0, Math.min(4, Math.round(Number(v) || 0))) }), 1)}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {numberField('shape-start', 'Appears at (s)', seconds(selected.startFrame), (v) => patch(selected.id, { startFrame: toFrames(v) }))}
                {numberField('shape-end', 'Disappears at (s)', seconds(selected.endFrame), (v) => patch(selected.id, { endFrame: v === '' ? undefined : Math.max(selected.startFrame, toFrames(v)) }))}
              </div>
              <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                Entrance
                <select data-testid="shape-animation" style={{ ...inputStyle, minHeight: 30 }} value={selected.animation} onChange={(e) => patch(selected.id, { animation: e.target.value as PreviewAnimationId })}>
                  {ANIMATIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </label>
              {(selected.kind === 'progress-bar' || selected.kind === 'counter' || isChartKind(selected.kind) || (selected.maskTarget && selected.kind !== 'badge') || selected.stroke !== 'none') && (
                numberField('shape-draw-in', selected.maskTarget ? 'Mask reveals over (s, 0 = at once)' : selected.kind === 'progress-bar' ? 'Fills over (s)' : selected.kind === 'counter' || isChartKind(selected.kind) ? (isChartKind(selected.kind) ? 'Chart grows over (s)' : 'Counts over (s)') : 'Outline draws itself over (s, 0 = at once)', seconds(selected.drawIn ?? 0), (v) => patch(selected.id, { drawIn: toFrames(v) || undefined }))
              )}
              <MotionPathControls shape={selected} seconds={seconds} toFrames={toFrames} onChange={(mp) => patch(selected.id, { motionPath: mp })} />
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="shape-front" checked={!!selected.front} onChange={(e) => patch(selected.id, { front: e.target.checked || undefined })} /> Draw in front of the text
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  )
}


const parseNumberList = (text: string, cap: number): number[] => text.split(/[,\s]+/).filter((t) => t !== '').map(Number).filter((n) => Number.isFinite(n)).slice(0, cap).map((n) => Math.max(0, Math.min(MAX_CHART_VALUE, n)))

/** Bar / line charts: a name for the first series, up to three more series (name, numbers, colour) and the legend switch. */
function ChartSeriesControls({ shape, onChange }: { shape: ShapeLayer; onChange: (p: Partial<ShapeLayer>) => void }): React.JSX.Element {
  const extra = shape.series ?? []
  const n = (shape.values ?? []).length
  const setSeries = (next: ChartSeries[]) => onChange({ series: next.length ? next : undefined })
  const upd = (i: number, p: Partial<ChartSeries>) => setSeries(extra.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <div data-testid="shape-series-controls" style={{ display: 'grid', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
      <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
        Name of the first series (legend)
        <input data-testid="shape-series-name" maxLength={18} style={{ ...inputStyle, minHeight: 30 }} value={shape.seriesName ?? ''} placeholder="Series 1" onChange={(e) => onChange({ seriesName: e.target.value || undefined })} />
      </label>
      {extra.map((x, i) => (
        <div key={i} data-testid={`shape-series-${i + 2}`} style={{ display: 'grid', gap: 4, border: `1px solid ${C.border}`, borderRadius: 6, padding: 6 }}>
          <input data-testid={`shape-series-${i + 2}-name`} aria-label={`Series ${i + 2} name`} maxLength={18} style={{ ...inputStyle, minHeight: 28 }} value={x.name} placeholder={`Series ${i + 2}`} onChange={(e) => upd(i, { name: e.target.value })} />
          <input data-testid={`shape-series-${i + 2}-values`} aria-label={`Series ${i + 2} numbers`} style={{ ...inputStyle, minHeight: 28 }} defaultValue={x.values.join(', ')} key={`${shape.id}-s${i}-${n}`} placeholder={`${n} numbers`} onBlur={(e) => { const v = parseNumberList(e.target.value, n); if (v.length) upd(i, { values: Array.from({ length: n }, (_, j) => v[j] ?? 0) }) }} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input data-testid={`shape-series-${i + 2}-color`} type="color" aria-label={`Series ${i + 2} color`} value={/^#[0-9a-f]{6}$/i.test(x.color ?? '') ? (x.color as string) : '#3b82f6'} onChange={(e) => upd(i, { color: e.target.value })} />
            <button type="button" data-testid={`shape-series-${i + 2}-remove`} onClick={() => setSeries(extra.filter((_, j) => j !== i))} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' }}>Remove series</button>
          </div>
        </div>
      ))}
      {extra.length < MAX_EXTRA_SERIES && (
        <button type="button" data-testid="shape-series-add" onClick={() => setSeries([...extra, { name: '', values: (shape.values ?? []).map((v) => Math.round(v * 0.7 * 10) / 10) }])} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 8px' }}>+ Add another series</button>
      )}
      {extra.length > 0 && (
        <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-show-legend" checked={shape.showLegend !== false} onChange={(e) => onChange({ showLegend: e.target.checked ? undefined : false })} /> Show the legend</label>
      )}
    </div>
  )
}

/** Custom SVG path text: kept as typed until it leaves the field, then validated (only path commands and numbers; invalid text is refused). */
function PathDataField({ id, value, onCommit }: { id: string; value: string; onCommit: (d: string | undefined) => void }): React.JSX.Element {
  const [text, setText] = useState(value)
  const [bad, setBad] = useState(false)
  useEffect(() => { setText(value); setBad(false) }, [value])
  return (
    <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
      SVG path data (M, L, H, V, C, S, Q, T, A, Z)
      <textarea data-testid={id} rows={3} style={{ ...inputStyle, fontFamily: 'monospace', borderColor: bad ? '#ef4444' : undefined }} value={text} onChange={(e) => setText(e.target.value)}
        onBlur={() => { const ok = safePathData(text); if (ok) { setBad(false); onCommit(ok) } else setBad(true) }} />
      {bad && <span role="alert" style={{ color: '#ef4444' }}>That is not a valid path. The last good path is kept.</span>}
    </label>
  )
}

/** Motion along a path: pick a curve, how far it spans, when it starts and how long the trip takes. Saved as `motionPath` on the shape. */
function MotionPathControls({ shape, seconds, toFrames, onChange }: { shape: ShapeLayer; seconds: (f: number | undefined) => string; toFrames: (v: string) => number; onChange: (mp: ShapeMotionPath | undefined) => void }): React.JSX.Element {
  const mp = shape.motionPath
  const set = (p: Partial<ShapeMotionPath>) => onChange(normalizeMotionPath({ ...mp, ...p }))
  return (
    <div data-testid="shape-motion-path" style={{ display: 'grid', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
      <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
        <input type="checkbox" data-testid="shape-motion-on" checked={!!mp} onChange={(e) => onChange(e.target.checked ? normalizeMotionPath({ preset: 'arc', dx: 0.3, dy: 0.1, delay: 0, duration: 60 }) : undefined)} /> Move along a path
      </label>
      {mp && (
        <>
          <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
            Path
            <select data-testid="shape-motion-preset" style={{ ...inputStyle, minHeight: 30 }} value={mp.preset} onChange={(e) => set({ preset: e.target.value as ShapeMotionPath['preset'], d: e.target.value === 'custom' ? mp.d ?? PATH_PRESETS.arc.d : undefined })}>
              {MOTION_PRESET_CHOICES.map((id) => <option key={id} value={id}>{id === 'custom' ? 'Your own SVG path' : PATH_PRESETS[id].label}</option>)}
            </select>
          </label>
          {mp.preset === 'custom' && <PathDataField id="shape-motion-data" value={mp.d ?? ''} onCommit={(d) => set({ d })} />}
          <div style={{ display: 'grid', gap: 6 }}>
            <div>
              <label style={labelStyle} htmlFor="shape-motion-dx">Path width (% of the frame)</label>
              <input id="shape-motion-dx" data-testid="shape-motion-dx" type="range" aria-label="Path width" min={-100} max={100} step={1} value={Math.round(mp.dx * 100)} onChange={(e) => set({ dx: Number(e.target.value) / 100 })} style={{ width: '100%', accentColor: C.cyan }} />
            </div>
            <div>
              <label style={labelStyle} htmlFor="shape-motion-dy">Path height (% of the frame)</label>
              <input id="shape-motion-dy" data-testid="shape-motion-dy" type="range" aria-label="Path height" min={-100} max={100} step={1} value={Math.round(mp.dy * 100)} onChange={(e) => set({ dy: Number(e.target.value) / 100 })} style={{ width: '100%', accentColor: C.cyan }} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Starts after (s)<input data-testid="shape-motion-delay" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(mp.delay)} onChange={(e) => set({ delay: toFrames(e.target.value) })} /></label>
            <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Trip takes (s)<input data-testid="shape-motion-duration" type="number" min={0.1} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(mp.duration)} onChange={(e) => set({ duration: Math.max(1, toFrames(e.target.value)) })} /></label>
          </div>
          <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-motion-orient" checked={!!mp.orient} onChange={(e) => set({ orient: e.target.checked || undefined })} /> Turn to face the direction of travel</label>
          <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" data-testid="shape-motion-guide" checked={!!mp.showPath} onChange={(e) => set({ showPath: e.target.checked || undefined })} /> Show the path as a dashed guide</label>
        </>
      )}
    </div>
  )
}
