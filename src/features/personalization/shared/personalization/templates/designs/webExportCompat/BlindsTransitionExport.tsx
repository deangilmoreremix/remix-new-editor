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

/**
 * Slice designs4: on the frames where the perspective had to be weakened (to `weakened` px, 0 = none) the slat's projected height was a few
 * pixels short of the preview's (the bottom edge of the turned slat is `h sin a` nearer the viewer, so its projected height is
 * `h cos a / (1 - h sin a / P)`). This is the ratio between the height under the design's perspective and under the weakened one; written
 * as a `scaleY` applied last, about the slat's top edge, it restores the projected height (the width keystone is left as weakened).
 */
export function slatHeightRatio(angleDeg: number, slatHeight: number, designPerspective: number, weakened: number): number {
  const lift = slatHeight * Math.sin((angleDeg * Math.PI) / 180)
  const design = 1 - lift / Math.max(1, designPerspective)
  const flat = weakened > 0 ? 1 - lift / weakened : 1
  if (!(design > 0.05) || !(flat > 0.05)) return 1
  return Math.round((flat / design) * 1e4) / 1e4
}

let bandsOn = true

/** Harness/test hook (slice final37): false = the earlier rule (a flattened slat is drawn with a weaker perspective), for before / after in one build. */
export function setBlindsBandsEnabled(value: boolean): void {
  bandsOn = value
}

export interface SlatBand {
  transform: string
  clipPath: string
}

/**
 * Slice final37: a slat the renderer cannot draw at the design's perspective (flattened) used to be drawn with a weaker perspective, whose keystone is too
 * small: the lower part of the slat, which is nearer the viewer, came out narrower than in the preview (rve-blinds-transition frame 50: 1.09 % at 16:9, 1.80 % at
 * 9:16, the headline was compressed horizontally by up to 17 % at the slat's bottom edge). The exact projection of a slat turned `angle` degrees about its top
 * edge is `X = W/2 + (x - W/2) / w(y)`, `Y = y cos a / w(y)` with `w(y) = 1 - y sin a / P`. This returns `count` horizontal bands of the slat, each a flat 2D
 * affine copy (no perspective, so the renderer draws it at any angle) that maps its local y range to the exact projected y range and scales x by `1 / w` at the
 * band centre: the keystone becomes a staircase of `count` steps, the height and position are exact. Coordinates: element-local, origin top-left (the element's
 * `transform-origin` is `0 0`). Returns [] for a slat that is edge-on (no height left).
 */
export function slatBands(angleDeg: number, width: number, slatHeight: number, perspective: number, count: number): SlatBand[] {
  const a = (angleDeg * Math.PI) / 180
  const sin = Math.sin(a)
  const cos = Math.cos(a)
  const P = Math.max(1, perspective)
  const w = (y: number) => 1 - (y * sin) / P
  const Y = (y: number) => (y * cos) / w(y)
  const out: SlatBand[] = []
  const n = Math.max(1, Math.round(count))
  for (let k = 0; k < n; k++) {
    const y0 = (slatHeight * k) / n
    const y1 = (slatHeight * (k + 1)) / n
    const wc = w((y0 + y1) / 2)
    if (!(wc > 0.05)) continue
    const sy = (Y(y1) - Y(y0)) / (y1 - y0)
    if (!(sy > 1e-3)) continue
    const sx = 1 / wc
    const e = (width / 2) * (1 - sx)
    const f = Y(y0) - sy * y0
    // a quarter of a screen pixel of overlap (in local px) on each side hides the seam between neighbouring bands
    const pad = 0.5 / Math.max(sy, 1e-3)
    const top = k === 0 ? 0 : y0 - pad
    const bottom = k === n - 1 ? slatHeight : y1 + pad
    out.push({
      transform: `matrix(${+sx.toPrecision(7)}, 0, 0, ${+sy.toPrecision(7)}, ${+e.toFixed(4)}, ${+f.toFixed(4)})`,
      clipPath: `polygon(-100000px ${+top.toFixed(4)}px, 100000px ${+top.toFixed(4)}px, 100000px ${+bottom.toFixed(4)}px, -100000px ${+bottom.toFixed(4)}px)`,
    })
  }
  return out
}

/** Bands needed so the keystone staircase steps by at most about 0.4 % of the width (a step is `(1/w(bottom) - 1) / count`). */
export function slatBandCount(angleDeg: number, slatHeight: number, perspective: number): number {
  const lift = slatHeight * Math.sin((angleDeg * Math.PI) / 180)
  const span = 1 / Math.max(0.05, 1 - lift / Math.max(1, perspective)) - 1
  return Math.min(16, Math.max(2, Math.ceil(span / 0.004)))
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
        const rotated = rotateYForWebRenderer({ axis: 'x', angle: rotation, perspective: perspectivePx, frame: { width, height }, transformOrigin: { x: width / 2, y: i * slatHeight } })
        // slice final37: a slat that had to be flattened is drawn as flat bands that follow the exact projection (the weaker perspective compressed its lower part)
        if (bandsOn && rotated.flattened && rotation > 0 && rotation < 89.5) {
          const bands = slatBands(rotation, width, slatHeight, perspectivePx, slatBandCount(rotation, slatHeight, perspectivePx))
          return bands.map((band, bi) => (
            <div
              key={`${i}-${bi}`}
              style={{ position: 'absolute', top: `${(i / blindCount) * 100}%`, left: 0, width: '100%', height: `${100 / blindCount}%`, overflow: 'hidden', transformOrigin: '0 0', transform: band.transform, clipPath: band.clipPath }}
            >
              <div style={{ position: 'absolute', top: `${-i * 100}%`, left: 0, width: '100%', height: `${blindCount * 100}%`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: sceneA.background }}>
                {sceneA.content}
              </div>
            </div>
          ))
        }
        const transform = rotated.flattened ? `scaleY(${slatHeightRatio(rotation, slatHeight, perspectivePx, rotated.perspective)}) ${rotated.transform}` : rotated.transform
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
