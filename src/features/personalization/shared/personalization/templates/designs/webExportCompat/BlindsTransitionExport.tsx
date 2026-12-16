/**
 * Export-only structure of the `rve-blinds-transition` upstream (`_upstream/rve-blinds-transition/BlindsTransition.tsx`), as the adapter
 * drives it (render-slot scenes, `alignSlices`).
 *
 * Same timing (`delay = i * 3`, 0 to 90 degrees between fps * 0.5 + delay and fps * 1.5 + delay), same slats, same transform origin.
 * The upstream writes `perspective(P) rotateX(a)` on every slat; the web renderer draws nothing for a slat once it is turned far enough that
 * the plane's horizon crosses the slat's box, so slats vanished a few frames early in the export. Here the perspective is weakened on those
 * frames only (see `rotateYForWebRenderer`, axis x).
 */
import React from 'react'
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { rotateYForWebRenderer } from './compat'

export interface BlindsExportScene {
  background?: string
  content?: React.ReactNode
}

export const BlindsTransitionExport: React.FC<{
  backgroundColor: string
  blindCount: number
  /** Perspective distance in px. */
  perspectivePx: number
  sceneA: BlindsExportScene
  sceneB: BlindsExportScene
}> = ({ backgroundColor, blindCount, perspectivePx, sceneA, sceneB }) => {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const slatHeight = height / blindCount
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', backgroundColor, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: sceneB.background }}>
        {sceneB.content}
      </div>
      {Array.from({ length: blindCount }).map((_, i) => {
        const delay = i * 3
        const rotation = interpolate(frame, [fps * 0.5 + delay, fps * 1.5 + delay], [0, 90], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        const { transform } = rotateYForWebRenderer({ axis: 'x', angle: rotation, perspective: perspectivePx, frame: { width, height }, transformOrigin: { x: width / 2, y: i * slatHeight } })
        return (
          <div
            key={i}
            style={{ position: 'absolute', top: `${(i / blindCount) * 100}%`, left: 0, width: '100%', height: `${100 / blindCount}%`, overflow: 'hidden', transformOrigin: 'center top', transform, backfaceVisibility: 'hidden' }}
          >
            <div style={{ position: 'absolute', top: `${-i * 100}%`, left: 0, width: '100%', height: `${blindCount * 100}%`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: sceneA.background }}>
              {sceneA.content}
            </div>
          </div>
        )
      })}
    </div>
  )
}
