/**
 * Export-only structure of the `flip-page-transition` upstream (`_upstream/flip-page-transition/FlipPageTransition.tsx`).
 *
 * Identical timing, colours, labels, shadow and settle. The upstream turns the page with a parent `perspective: 1600` (vanishing
 * point at the stage centre) on a child pivoting about its left edge; the web renderer ignores the `perspective` property. Here the
 * page carries the equivalent `translate(p-o) perspective(1600px) translate(o-p) rotateY(a)` itself (see `perspectiveTransform`).
 */
import React from 'react'
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import type { FlipPageTransitionProps } from '../../_upstream/flip-page-transition/FlipPageTransition'
import { rotateYForWebRenderer } from './compat'
import { ExportGroupMarker } from './ExportGroupMarker'

const DURATION_FRAMES = 120
const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif'
const SCENE_EASING = Easing.inOut(Easing.ease)
const FLIP_DELAY = 30
const FLIP_DURATION = 45
const PRE_LIFT_FRAMES = 16
const PERSPECTIVE = 1600

const PageLayer: React.FC<{ bg: string; label: string; textColor: string }> = ({ bg, label, textColor }) => (
  <AbsoluteFill style={{ backgroundColor: bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ fontFamily: FONT, fontSize: 180, fontWeight: 800, letterSpacing: 6, color: textColor, textShadow: '0 4px 24px rgba(0,0,0,0.15)' }}>{label}</div>
  </AbsoluteFill>
)

const flipProgress = (frame: number, delay: number, duration: number): number =>
  interpolate(frame, [Math.max(0, delay - PRE_LIFT_FRAMES), delay, delay + duration], [0, 0.045, 1], {
    easing: SCENE_EASING,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

const FlipPage: React.FC<{ children: React.ReactNode; duration: number; delay: number }> = ({ children, duration, delay }) => {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const progress = flipProgress(frame, delay, duration)
  const rotateY = 90 * progress // mode "exit", direction "left" (pivot on the left edge)
  const absAngle = Math.abs(rotateY)
  const opacity = interpolate(absAngle, [0, 72, 86, 90], [1, 1, 0.35, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const shade = interpolate(absAngle, [0, 90], [0.02, 0.5], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const { transform, strips, hidden } = rotateYForWebRenderer({ angle: rotateY, perspective: PERSPECTIVE, frame: { width, height }, vanishingPoint: { x: width / 2, y: height / 2 }, transformOrigin: { x: 0, y: height / 2 }, approximate: true })
  const body = (
    <>
      {children}
      <AbsoluteFill style={{ background: `linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,${shade.toFixed(3)}) 100%)`, pointerEvents: 'none' }} />
    </>
  )
  // Nearly edge-on (the renderer cannot draw it at this perspective): vertical strips mapped to the exact projected silhouette (see `silhouetteOfFace`).
  // The page fades with one group opacity on the wrapper so the strips do not add up where they overlap by their seam pixel.
  if (strips) {
    return (
      <AbsoluteFill style={{ opacity, display: hidden ? 'none' : undefined }}>
        <ExportGroupMarker />
        {strips.map((strip, i) => <AbsoluteFill key={i} style={{ transform: strip.transform, transformOrigin: '0 0', clipPath: strip.clipPath }}>{body}</AbsoluteFill>)}
      </AbsoluteFill>
    )
  }
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform, transformOrigin: 'left center', backfaceVisibility: 'hidden', opacity }}>
        {body}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

export const FlipPageTransitionExport: React.FC<FlipPageTransitionProps> = ({ colorBefore, colorAfter, labelBefore, labelAfter, textColor }) => {
  const frame = useCurrentFrame()
  const afterTextColor = colorAfter === '#283618' || colorAfter === '#1a1a1a' ? '#fefae0' : textColor
  const progress = flipProgress(frame, FLIP_DELAY, FLIP_DURATION)
  const shadowAlpha = interpolate(progress, [0, 0.15, 0.6, 1], [0, 0.34, 0.2, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const shadowSpread = interpolate(progress, [0, 1], [18, 62], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const settle = interpolate(frame, [FLIP_DELAY + FLIP_DURATION * 0.4, DURATION_FRAMES - 12], [1.035, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ backgroundColor: colorAfter }}>
      <AbsoluteFill style={{ transform: `scale(${settle.toFixed(4)})` }}>
        <PageLayer bg={colorAfter} label={labelAfter} textColor={afterTextColor} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `linear-gradient(90deg, rgba(0,0,0,${shadowAlpha.toFixed(3)}) 0%, rgba(0,0,0,0) ${shadowSpread.toFixed(1)}%)`, pointerEvents: 'none' }} />
      <Sequence from={0} durationInFrames={DURATION_FRAMES}>
        <FlipPage delay={FLIP_DELAY} duration={FLIP_DURATION}>
          <PageLayer bg={colorBefore} label={labelBefore} textColor={textColor} />
        </FlipPage>
      </Sequence>
    </AbsoluteFill>
  )
}

export default FlipPageTransitionExport
