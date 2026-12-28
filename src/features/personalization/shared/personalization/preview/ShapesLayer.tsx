import React from 'react'
import { AbsoluteFill } from 'remotion'
import { entranceFor, exitFor } from './motion'
import { MotionBlurWrap, useShiftedFrame } from './MotionBlurWrap'
import { isMotionBlurActive } from './motionBlur'
import { useCurrentFrame } from 'remotion'
import { keyframeStateFor, keyframeTransformParts } from './keyframes'
import { fontStackById } from './presets'
import { buildShapeGeometry, formatCounter, motionPathPx, motionPathState, shapeAsEntranceLayer, shapeTimeline, type ShapeLayer } from './shapes'

/** Stacking inside the composition: above the pictures (role stack 40), below the text (50+) - or above all text when `front`. Below captions / end card. */
const Z_BEHIND_TEXT = 4500
const Z_FRONT = 9000

/**
 * Draws the project's shape layers (`settings.shapes`): SVG paths from @remotion/shapes / @remotion/paths, a progress bar and a counter.
 * Plain SVG and CSS only (no filters, masks or blend modes), which the browser exporter draws as the preview does.
 * `frame` is the main video's frame (the intro is not counted), exactly like the other overlay layers.
 */
export const ShapesLayer: React.FC<{ shapes: ShapeLayer[] | undefined; frame: number; fps: number; compW: number; compH: number; fallbackFont?: string; /** Off for a still drawn outside a Remotion composition (the editor's still stage): blur needs the composition clock. */ motionBlur?: boolean; /** Off for the editor's still stage: a shape on a path sits at its starting point so its selection box matches. */ motion?: boolean }> = ({ shapes, frame, fps, compW, compH, fallbackFont, motionBlur = true, motion = true }) => {
  if (!shapes || shapes.length === 0) return null
  return (
    <>
      {shapes.map((raw) => { const s = motion || !raw.motionPath ? raw : { ...raw, motionPath: undefined }; return (motionBlur && isMotionBlurActive(s.motionBlur)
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
  const isChart = s.kind === 'bar-chart'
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
    const vals = s.values ?? []
    const n = Math.max(1, vals.length)
    const gap = boxW * 0.04
    const bw = (boxW - gap * (n - 1)) / n
    body = (
      <svg data-testid="shape-bars" width={boxW} height={boxH} viewBox={`0 0 ${boxW} ${boxH}`} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {vals.map((v, i) => {
          // Each bar grows from the baseline, a little after the one before it.
          const local = Math.max(0, Math.min(1, t.progress * (1 + (n - 1) * 0.25) - i * 0.25))
          const bh = (boxH * v / 100) * local
          return <rect key={i} x={i * (bw + gap)} y={boxH - bh} width={bw} height={Math.max(0, bh)} rx={Math.min(bw / 4, 8)} fill={s.fill} stroke={s.stroke} strokeWidth={g.strokePx} />
        })}
      </svg>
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
