import React from 'react'
import { AbsoluteFill } from 'remotion'
import { evolvePath } from '@remotion/paths'
import { entranceFor, exitFor } from './motion'
import { MotionBlurWrap, useShiftedFrame } from './MotionBlurWrap'
import { isMotionBlurActive } from './motionBlur'
import { useCurrentFrame } from 'remotion'
import { keyframeStateFor, keyframeTransformParts } from './keyframes'
import { fontStackById } from './presets'
import { buildShapeGeometry, formatCounter, isChartKind, strokeScale, motionPathPx, motionPathState, shapeAsEntranceLayer, shapeTimeline, type ShapeLayer } from './shapes'
import { badgeLayout, chartColors, chartLayout, donutSegmentPath, shapeFont, valueLabelY } from './shapeExtras'

/** Stacking inside the composition: above the pictures (role stack 40), below the text (50+) - or above all text when `front`. Below captions / end card. */
const Z_BEHIND_TEXT = 4500
const Z_FRONT = 9000

/**
 * Draws the project's shape layers (`settings.shapes`): SVG paths from @remotion/shapes / @remotion/paths, a progress bar and a counter.
 * Plain SVG and CSS only (no filters, masks or blend modes), which the browser exporter draws as the preview does.
 * `frame` is the main video's frame (the intro is not counted), exactly like the other overlay layers.
 */
export const ShapesLayer: React.FC<{ shapes: ShapeLayer[] | undefined; frame: number; fps: number; compW: number; compH: number; fallbackFont?: string; /** Off for a still drawn outside a Remotion composition (the editor's still stage): blur needs the composition clock. */ motionBlur?: boolean; /** Off for the editor's still stage: a shape on a path sits at its starting point so its selection box matches. */ motion?: boolean; /** The editor's still stage: a mask shape (it clips another layer, so it draws nothing) shows as a dashed outline so it can be seen and selected. */ maskGuide?: boolean }> = ({ shapes, frame, fps, compW, compH, fallbackFont, motionBlur = true, motion = true, maskGuide = false }) => {
  if (!shapes || shapes.length === 0) return null
  return (
    <>
      {shapes.map((raw) => { if (raw.maskTarget && !maskGuide) return null; const s = motion || !raw.motionPath ? raw : { ...raw, motionPath: undefined }; return (motionBlur && isMotionBlurActive(s.motionBlur)
        ? <BlurredShape key={s.id} shape={s} frame={frame} fps={fps} compW={compW} compH={compH} fallbackFont={fallbackFont} />
        : <OneShape key={s.id} shape={s} frame={frame} fps={fps} compW={compW} compH={compH} fallbackFont={fallbackFont} />) })}
    </>
  )
}

/** A moving shape with motion blur / trail: each blur copy re-reads the clock, so the shape is at a slightly different place in every copy. */
const BlurredShape: React.FC<{ shape: ShapeLayer; frame: number; fps: number; compW: number; compH: number; fallbackFont?: string }> = (props) => {
  const offset = useCurrentFrame() - props.frame
  return (
    <MotionBlurWrap motion={props.shape.motionBlur} zIndex={props.shape.front ? Z_FRONT : Z_BEHIND_TEXT}>
      <ShiftedShape {...props} offset={offset} />
    </MotionBlurWrap>
  )
}
const ShiftedShape: React.FC<{ shape: ShapeLayer; frame: number; fps: number; compW: number; compH: number; fallbackFont?: string; offset: number }> = ({ offset, ...p }) => <OneShape {...p} frame={useShiftedFrame(offset)} />

const OneShape: React.FC<{ shape: ShapeLayer; frame: number; fps: number; compW: number; compH: number; fallbackFont?: string }> = ({ shape: s, frame, fps, compW, compH, fallbackFont }) => {
  const g0 = buildShapeGeometry(s, compW, compH)
  const t = shapeTimeline(s, frame, g0)
  // A pie fills up as it draws in, so its path is rebuilt for the frame; every other geometry is frame independent.
  const g = s.kind === 'pie' && s.drawIn ? buildShapeGeometry(s, compW, compH, t.progress) : g0
  if (!t.visible) return null
  const mo = motionPathState(s, frame, compW, compH)
  const entrance = entranceFor(shapeAsEntranceLayer(s), frame, fps)
  const exit = exitFor({ endFrame: s.endFrame }, frame)
  // Keyframes (move / size / fade / tilt at chosen moments) ride on top of the shape's own position and entrance.
  const kf = keyframeStateFor(s.keyframes, frame)
  const opacity = s.opacity * entrance.opacity * exit.opacity * kf.opacity
  const isBar = s.kind === 'progress-bar'
  const isCounter = s.kind === 'counter'
  const isChart = isChartKind(s.kind)
  const isBadge = s.kind === 'badge'
  const boxH = isBar ? Math.max(2, Math.round(s.height * compW)) : isCounter ? Math.round((s.fontSize ?? 0.08) * compW * 1.25) : g.height
  const boxW = g.width
  const pad = Math.ceil(g.strokePx / 2) + 1
  const transform = [
    `translate(${Math.round(s.x * compW - boxW / 2)}px, ${Math.round(s.y * compH - boxH / 2)}px)`,
    ...(s.keyframes?.length ? keyframeTransformParts(kf, compW, compH) : []),
    entrance.translateX || entrance.translateY + exit.translateY ? `translate(${entrance.translateX}px, ${entrance.translateY + exit.translateY}px)` : '',
    entrance.scale !== 1 ? `scale(${entrance.scale})` : '',
    mo.x || mo.y ? `translate(${Math.round(mo.x * 100) / 100}px, ${Math.round(mo.y * 100) / 100}px)` : '',
    s.rotation || mo.rotation ? `rotate(${s.rotation + mo.rotation}deg)` : '',
  ].filter(Boolean).join(' ')
  // The transform pivots on the centre of the box (the translate above positions its top-left corner at the right spot first).
  const style: React.CSSProperties = {
    position: 'absolute', left: 0, top: 0, width: boxW, height: boxH, opacity, transform, transformOrigin: `${boxW / 2}px ${boxH / 2}px`, pointerEvents: 'none',
  }
  let body: React.ReactNode
  if (isBar) {
    const radius = boxH / 2
    const filled = Math.max(0, Math.min(1, ((s.value ?? 0) / 100) * t.progress))
    body = (
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: radius, background: s.trackColor ?? 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
        <div data-testid="shape-progress-fill" style={{ width: `${filled * 100}%`, height: '100%', background: s.fill, borderRadius: radius }} />
      </div>
    )
  } else if (isChart) {
    body = <ChartBody s={s} g={g} progress={t.progress} compW={compW} fallbackFont={fallbackFont} drawn={t.draw} />
  } else if (isBadge) {
    const font = shapeFont(s, fallbackFont)
    const lay = badgeLayout(s, boxW, g.height, font)
    body = (
      <>
        <svg data-testid="shape-svg" width={boxW + pad * 2} height={g.height + pad * 2} viewBox={`${-pad} ${-pad} ${boxW + pad * 2} ${g.height + pad * 2}`} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible' }}>
          <path d={g.d} fill={s.fill} stroke={s.stroke} strokeWidth={g.strokePx} strokeLinejoin="round" />
        </svg>
        <div data-testid="shape-badge-text" style={{ position: 'absolute', left: lay.area.x, top: lay.area.y, width: lay.area.w, height: lay.area.h, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: s.textColor ?? '#111111', fontFamily: font.family, fontWeight: font.weight, fontSize: lay.fontPx, lineHeight: `${lay.lineHeightPx}px`, whiteSpace: 'nowrap', textAlign: 'center' }}>
          {lay.lines.map((ln, i) => <div key={i}>{ln}</div>)}
        </div>
      </>
    )
  } else if (isCounter) {
    body = (
      <div data-testid="shape-counter" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', color: s.fill, fontSize: Math.round((s.fontSize ?? 0.08) * compW), fontWeight: s.fontWeight ?? 800, fontFamily: fontStackById(s.fontFamily ?? fallbackFont), lineHeight: 1 }}>
        {formatCounter(s, t.counter)}
      </div>
    )
  } else {
    // The stroke is inside a padded SVG so it is never clipped; the path itself sits at (pad, pad).
    body = (
      <svg
        data-testid="shape-svg"
        width={boxW + pad * 2}
        height={g.height + pad * 2}
        viewBox={`${-pad} ${-pad} ${boxW + pad * 2} ${g.height + pad * 2}`}
        style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible' }}
      >
        <path
          d={g.d}
          fill={s.fill}
          fillOpacity={s.drawIn && s.stroke !== 'none' ? Math.max(0, Math.min(1, (t.draw - 0.8) / 0.2)) : 1}
          stroke={s.stroke}
          strokeWidth={g.strokePx}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={t.strokeDasharray}
          strokeDashoffset={t.strokeDashoffset}
        />
      </svg>
    )
  }
  if (s.maskTarget) {
    // Editor only (`maskGuide`): the outline the mask clips with, dashed, so the shape can be seen and picked.
    return (
      <AbsoluteFill data-testid="shape-mask-guide" data-shape-id={s.id} style={{ zIndex: Z_FRONT, pointerEvents: 'none' }}>
        <div style={style}>
          <svg width={boxW + pad * 2} height={g.height + pad * 2} viewBox={`${-pad} ${-pad} ${boxW + pad * 2} ${g.height + pad * 2}`} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible' }}>
            {g.d ? <path d={g.d} fill="rgba(0,229,255,0.12)" stroke="#00e5ff" strokeWidth={Math.max(2, 3 * strokeScale(compW, compH))} strokeDasharray="10 8" /> : <rect width={boxW} height={g.height} fill="rgba(0,229,255,0.12)" stroke="#00e5ff" strokeWidth={Math.max(2, 3 * strokeScale(compW, compH))} strokeDasharray="10 8" />}
          </svg>
        </div>
      </AbsoluteFill>
    )
  }
  const guide = s.motionPath?.showPath ? motionPathPx(s.motionPath, compW, compH) : null
  return (
    <AbsoluteFill data-testid={`shape-${s.kind}`} data-shape-id={s.id} style={{ zIndex: s.front ? Z_FRONT : Z_BEHIND_TEXT, pointerEvents: 'none' }}>
      {guide && (
        <svg data-testid="shape-motion-guide" width={compW} height={compH} viewBox={`0 0 ${compW} ${compH}`} style={{ position: 'absolute', left: 0, top: 0, opacity: Math.min(0.6, opacity) }}>
          <path transform={`translate(${Math.round(s.x * compW)} ${Math.round(s.y * compH)})`} d={guide} fill="none" stroke={s.stroke !== 'none' ? s.stroke : s.fill} strokeWidth={Math.max(2, 3 * (Math.min(compW, compH) / 1080))} strokeDasharray={`${8 * (Math.min(compW, compH) / 1080)} ${10 * (Math.min(compW, compH) / 1080)}`} strokeLinecap="round" />
        </svg>
      )}
      <div style={style}>{body}</div>
    </AbsoluteFill>
  )
}


/** Bar / line / donut chart with its labels. Frame-driven: bars grow, the line draws, the donut sweeps, labels fade in at the end. */
const ChartBody: React.FC<{ s: ShapeLayer; g: ReturnType<typeof buildShapeGeometry>; progress: number; drawn: number; compW: number; fallbackFont?: string }> = ({ s, g, progress, compW, fallbackFont }) => {
  const font = shapeFont(s, fallbackFont)
  const lay = chartLayout(s, g.width, g.height, compW, font)
  const n = Math.max(1, (s.values ?? []).length)
  const labelColor = s.textColor ?? '#ffffff'
  const labelFade = Math.max(0, Math.min(1, (progress - 0.6) / 0.4))
  const textStyle = (l: { fontPx: number }): React.CSSProperties => ({ fontFamily: font.family, fontWeight: font.weight, fontSize: l.fontPx, fill: labelColor })
  const T = (l: { text: string; cx: number; cy: number; fontPx: number }, key: string, extra?: React.CSSProperties) => (
    <text key={key} x={l.cx} y={l.cy} textAnchor="middle" dominantBaseline="central" style={{ ...textStyle(l), ...extra }}>{l.text}</text>
  )
  const grown = (i: number) => Math.max(0, Math.min(1, progress * (1 + (n - 1) * 0.25) - i * 0.25))
  const sw = g.strokePx
  // Labels may sit half outside the plot box (the baseline's "0" is centred on the line); the pad covers the biggest one so the export does not clip it.
  const labelPx = [...lay.axis, ...lay.categories, ...lay.values].reduce((m, l) => Math.max(m, l.fontPx), 0)
  const pad = Math.ceil(sw / 2) + 1 + Math.ceil(labelPx)
  let marks: React.ReactNode = null
  if (s.kind === 'bar-chart') {
    marks = lay.bars.map((b, i) => {
      // Grouped bars grow in step by category (every series of a category together), as a single series always did.
      const bh = lay.plot.h * (b.v / lay.scale.max) * grown(b.cat)
      return <rect key={i} x={b.x} y={lay.plot.y + lay.plot.h - bh} width={b.w} height={Math.max(0, bh)} rx={Math.min(b.w / 4, 8)} fill={lay.seriesColors[b.series]} stroke={s.stroke} strokeWidth={sw} />
    })
  } else if (s.kind === 'line-chart') {
    marks = lay.lines.map((ln, li) => {
      const dash = ln.path ? evolveLine(ln.path, progress) : undefined
      const pts = ln.points
      return (
        <g key={li} data-series={li}>
          <path d={ln.path} fill="none" stroke={ln.color} strokeWidth={Math.max(1, sw || 4)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash?.strokeDasharray} strokeDashoffset={dash?.strokeDashoffset} />
          {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={Math.max(pts.length > 12 ? 2 : 3, (sw || 4) * (pts.length > 12 ? 0.7 : 1.1))} fill={li === 0 && s.fill !== 'none' ? s.fill : ln.color} opacity={Math.max(0, Math.min(1, progress * (pts.length + 1) - i - 1))} />)}
        </g>
      )
    })
  } else if (lay.donut) {
    const d = lay.donut
    const vals = s.values ?? []
    const total = vals.reduce((a, b) => a + b, 0) || 1
    const colors = chartColors(s.fill, vals.length)
    let acc = 0
    marks = vals.map((v, i) => {
      const a = acc / total, b = (acc + v) / total
      acc += v
      return <path key={i} d={donutSegmentPath(d.cx, d.cy, d.outer, d.inner, a * progress, Math.max(a * progress, b * progress - (vals.length > 1 ? 0.004 : 0)))} fill={colors[i]} stroke={s.stroke} strokeWidth={sw} />
    })
  }
  return (
    // Padded: the web renderer clips an SVG to its own box (overflow: visible is not honoured), which cut the marks' outer stroke.
    <svg data-testid="shape-chart" data-chart-kind={s.kind} width={g.width + pad * 2} height={g.height + pad * 2} viewBox={`${-pad} ${-pad} ${g.width + pad * 2} ${g.height + pad * 2}`} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible' }}>
      {s.showAxis && lay.grid.map((y, i) => <line key={`g${i}`} x1={lay.plot.x} x2={lay.plot.x + lay.plot.w} y1={y} y2={y} stroke={labelColor} strokeOpacity={i === 0 ? 0.7 : 0.25} strokeWidth={Math.max(1, strokeScale(compW, compW) * (i === 0 ? 2 : 1))} />)}
      {marks}
      <g opacity={labelFade}>
        {lay.axis.map((l, i) => T(l, `a${i}`))}
        {lay.categories.map((l, i) => (
          <g key={`c${i}`}>
            {l.dot && <circle cx={l.cx - l.widthPx / 2 - l.fontPx * 0.6} cy={l.cy} r={l.fontPx * 0.28} fill={l.dot} />}
            {T(l, `ct${i}`)}
          </g>
        ))}
        {lay.values.map((l, i) => (s.kind === 'donut-chart' ? T(l, `v${i}`) : T({ ...l, cy: valueLabelY(lay.plot, (l.ratio ?? 0) * lay.scale.max, 1, l.fontPx, lay.scale.max) }, `v${i}`)))}
        {lay.legend.map((l, i) => (
          <g key={`lg${i}`}>
            <circle cx={l.cx - l.widthPx / 2 - l.fontPx * 0.45} cy={l.cy} r={l.fontPx * 0.3} fill={l.dot} />
            {T(l, `lt${i}`)}
          </g>
        ))}
      </g>
    </svg>
  )
}

function evolveLine(d: string, progress: number): { strokeDasharray: string; strokeDashoffset: number } {
  return evolvePath(Math.max(0, Math.min(1, progress)), d)
}
