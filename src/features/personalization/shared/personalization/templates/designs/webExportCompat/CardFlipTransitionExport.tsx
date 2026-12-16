/**
 * Export-only structure of the `card-flip-transition` upstream (`_upstream/card-flip-transition/CardFlipTransition.tsx`).
 *
 * Same stage, wash, contact shadow, timing and faces as the upstream. The ONLY difference: the upstream turns the card with a parent
 * `perspective: 2200` + a `preserve-3d` container that rotates both faces; the web renderer ignores both. Here each face carries
 * `perspective(2200px) rotateY(card + face)` itself, which the renderer draws in 3D and whose `backface-visibility: hidden` is then
 * judged from the full rotation, so the back face shows after 90 degrees exactly as in the preview.
 */
import React from 'react'
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import type { CardFlipTransitionProps } from '../../_upstream/card-flip-transition/CardFlipTransition'
import { offCenterRadial, rotateYForWebRenderer } from './compat'

const FONT_EN = '-apple-system, "Segoe UI", Roboto, sans-serif'
const DEFAULT_BACKDROP = '#14141f'
const PERSPECTIVE = 2200

const Face: React.FC<{ bg: string; label: string; textColor: string; cardAngle: number; faceAngle: number }> = ({ bg, label, textColor, cardAngle, faceAngle }) => {
  const { width, height } = useVideoConfig()
  const { transform, strips, hidden } = rotateYForWebRenderer({ angle: cardAngle + faceAngle, perspective: PERSPECTIVE, frame: { width, height }, transformOrigin: { x: width / 2, y: height / 2 }, approximate: true })
  const style: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    backgroundColor: bg,
    display: hidden ? 'none' : 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  }
  const content = <div style={{ fontFamily: FONT_EN, fontSize: 180, fontWeight: 800, letterSpacing: 6, color: textColor, textShadow: '0 4px 24px rgba(0,0,0,0.35)' }}>{label}</div>
  // Nearly edge-on (the renderer cannot draw it at this perspective): vertical strips mapped to the exact projected silhouette (see `silhouetteOfFace`).
  if (strips) return <>{strips.map((strip, i) => <div key={i} style={{ ...style, transform: strip.transform, transformOrigin: '0 0', clipPath: strip.clipPath }}>{content}</div>)}</>
  return <div style={{ ...style, transform }}>{content}</div>
}

export const CardFlipTransitionExport: React.FC<CardFlipTransitionProps> = ({ colorBefore, colorAfter, labelBefore, labelAfter, textColor, backdropColor = DEFAULT_BACKDROP }) => {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  // The upstream's stage wash is `radial-gradient(ellipse at 50% 45%, ...)`: off-centre, which the web renderer does not draw.
  const wash = offCenterRadial({
    shape: 'ellipse',
    width,
    height,
    cx: width * 0.5,
    cy: height * 0.45,
    stops: [
      { color: 'rgba(255,255,255,0.08)', at: 0 },
      { color: 'rgba(255,255,255,0.02)', at: 0.45 },
      { color: 'rgba(255,255,255,0)', at: 0.7 },
    ],
  })
  const rotateY = interpolate(frame, [30, 75], [0, 180], { easing: Easing.inOut(Easing.ease), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const faceOn = Math.abs(Math.cos((rotateY * Math.PI) / 180))
  return (
    <AbsoluteFill style={{ backgroundColor: backdropColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', left: wash.left, top: wash.top, width: wash.width, height: wash.height, background: wash.background }} />
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '76%',
          width: '78%',
          height: '16%',
          marginLeft: '-39%',
          borderRadius: '50%',
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, transparent 72%)',
          transform: `scaleX(${0.25 + faceOn * 0.75})`,
          opacity: 0.5 + faceOn * 0.35,
          filter: 'blur(18px)',
        }}
      />
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <Face bg={colorBefore} label={labelBefore} textColor={textColor} cardAngle={rotateY} faceAngle={0} />
        <Face bg={colorAfter} label={labelAfter} textColor={textColor} cardAngle={rotateY} faceAngle={180} />
      </div>
    </AbsoluteFill>
  )
}

export default CardFlipTransitionExport
