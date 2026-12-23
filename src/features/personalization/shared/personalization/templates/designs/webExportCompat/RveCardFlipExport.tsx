/**
 * Export-only structure of the `rve-card-flip` upstream (`_upstream/rve-card-flip/CardFlip.tsx`).
 *
 * Same spring, sizes, faces and centring. The upstream turns the card with a parent `perspective` and a `preserve-3d` card; the web
 * renderer ignores both (and then hides/shows the faces from their own transform only). Here the card keeps only its
 * `translate(-50%, -50%)` and each face carries `perspective(P) rotateY(card + face)`. The face centre equals the card centre equals
 * the stage centre; the perspective's vanishing point is the upstream's (stage centre + half a card), expressed with the translate prefix.
 */
import React from 'react'
import { spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { defaultCardFlipBack, defaultCardFlipFront, defaultCardFlipProps, type CardFlipFace, type CardFlipProps } from '../../_upstream/rve-card-flip/CardFlip'
import { rotateYForWebRenderer } from './compat'

const Face: React.FC<{ face: CardFlipFace; perspectivePx: number; cardAngle: number; faceAngle: number; vanishingPoint: { x: number; y: number } }> = ({ face, perspectivePx, cardAngle, faceAngle, vanishingPoint }) => {
  const { width, height } = useVideoConfig()
  const { transform, strips, hidden } = rotateYForWebRenderer({ angle: cardAngle + faceAngle, perspective: perspectivePx, frame: { width, height }, transformOrigin: { x: width / 2, y: height / 2 }, vanishingPoint, approximate: true })
  const style: React.CSSProperties = {
    position: 'absolute',
    width: '100%',
    height: '100%',
    backfaceVisibility: 'hidden',
    background: face.background,
    borderRadius: face.borderRadius,
    display: hidden ? 'none' : 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    fontSize: face.fontSize,
    fontWeight: face.fontWeight,
    color: face.color,
  }
  const content = face.content !== undefined ? face.content : face.text
  // Nearly edge-on (the renderer cannot draw it at this perspective): vertical strips mapped to the exact projected silhouette (see `silhouetteOfFace`).
  if (strips) return <>{strips.map((strip, i) => <div key={i} style={{ ...style, transform: strip.transform, transformOrigin: '0 0', clipPath: strip.clipPath }}>{content}</div>)}</>
  return <div style={{ ...style, transform }}>{content}</div>
}

export const RveCardFlipExport: React.FC<CardFlipProps> = ({
  perspective = defaultCardFlipProps.perspective,
  cardWidth = defaultCardFlipProps.cardWidth,
  cardHeight = defaultCardFlipProps.cardHeight,
  rotateTo = defaultCardFlipProps.rotateTo,
  startFrame = defaultCardFlipProps.startFrame,
  front: frontOverride,
  back: backOverride,
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const front = { ...defaultCardFlipFront, ...frontOverride }
  const back = { ...defaultCardFlipBack, ...backOverride }
  const rotation = spring({ frame: frame - startFrame, fps, from: 0, to: rotateTo, config: { damping: 15, mass: 0.5 } })
  const { width, height } = useVideoConfig()
  const perspectivePx = parseFloat(perspective) || 1000
  // The upstream's perspective parent is an absolutely positioned box at (50%, 50%) that is as large as the card (not 0 x 0), so its
  // `perspective-origin` (its centre) is the stage centre plus half a card: the vanishing point is NOT the card centre.
  const cardW = cardWidth.endsWith('px') ? parseFloat(cardWidth) : width
  const cardH = cardHeight.endsWith('px') ? parseFloat(cardHeight) : height
  const vanishingPoint = { x: width / 2 + cardW / 2, y: height / 2 + cardH / 2 }
  return (
    <div style={{ position: 'absolute', top: '50%', left: '50%' }}>
      <div style={{ width: cardWidth, height: cardHeight, transform: 'translate(-50%, -50%)', position: 'relative' }}>
        <Face face={front} perspectivePx={perspectivePx} cardAngle={rotation} faceAngle={0} vanishingPoint={vanishingPoint} />
        <Face face={back} perspectivePx={perspectivePx} cardAngle={rotation} faceAngle={180} vanishingPoint={vanishingPoint} />
      </div>
    </div>
  )
}

export default RveCardFlipExport
