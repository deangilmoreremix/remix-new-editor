import type React from 'react'
import { rotateCss } from './rotation'
import type { LayerBoxMetrics } from '../guided/overlayGeometry'
import { textBackgroundShape, type TextBackground } from './textTypography'

/**
 * The rounded, multi-line background box behind a text layer (`@remotion/rounded-text-box` outline), drawn as an inline SVG path.
 * Shared by the composition (preview + export) and the editor stage; `factor` converts composition px to the surface's px (1 in the
 * composition). Returns null when the layer has no background or no measured lines.
 */
export function TextBackgroundBox({
  background,
  metrics,
  align,
  factor = 1,
  rotation,
  zIndex,
  opacity = 1,
  origin,
}: {
  background: TextBackground | undefined
  metrics: Pick<LayerBoxMetrics, 'leftPx' | 'topPx' | 'widthPx' | 'heightPx' | 'fontSizePx' | 'lineWidthsPx' | 'lineHeightPx' | 'inkLeftPx' | 'inkWidthPx'> & { paragraphStarts?: number[]; paragraphGapPx?: number }
  align: 'left' | 'center' | 'right' | 'justify'
  factor?: number
  rotation?: number
  zIndex?: number
  /** Extra opacity (the layer's own, entrance and exit), multiplied with the background's. */
  opacity?: number
  /** Composition-px point the drawing surface starts at (the text layer's own box when drawn inside it). Default: the frame's corner. */
  origin?: { leftPx: number; topPx: number }
}): React.JSX.Element | null {
  if (!background || background.opacity <= 0) return null
  const lineWidths = metrics.lineWidthsPx
  // Without measured lines (no layout engine) the whole box is one rectangle.
  const widths = lineWidths && lineWidths.length ? lineWidths : [metrics.inkWidthPx ?? metrics.widthPx]
  const shape = textBackgroundShape({
    background,
    lineWidthsPx: widths,
    lineHeightPx: metrics.lineHeightPx ?? metrics.heightPx / Math.max(1, widths.length),
    fontSizePx: metrics.fontSizePx,
    blockTopPx: metrics.topPx,
    inkLeftPx: metrics.inkLeftPx ?? metrics.leftPx,
    inkWidthPx: metrics.inkWidthPx ?? metrics.widthPx,
    align,
    gapBeforePx: metrics.paragraphStarts?.length ? widths.map((_, i) => (metrics.paragraphStarts!.includes(i) ? metrics.paragraphGapPx ?? 0 : 0)) : undefined,
  })
  if (!shape) return null
  const ox = origin?.leftPx ?? 0
  const oy = origin?.topPx ?? 0
  const turn = rotateCss(rotation)
  // A rotated layer carries its background with it: rotate about the TEXT block's centre.
  const originX = (metrics.leftPx + metrics.widthPx / 2 - shape.leftPx) * factor
  const originY = (metrics.topPx + metrics.heightPx / 2 - shape.topPx) * factor
  return (
    <div aria-hidden data-testid="text-background" style={{ position: 'absolute', inset: 0, zIndex, opacity, pointerEvents: 'none' }}>
      <svg
        data-testid="text-background-svg"
        width={shape.widthPx * factor}
        height={shape.heightPx * factor}
        viewBox={`0 0 ${shape.widthPx} ${shape.heightPx}`}
        style={{
          position: 'absolute',
          left: (shape.leftPx - ox) * factor,
          top: (shape.topPx - oy) * factor,
          overflow: 'visible',
          ...(turn ? { transform: turn, transformOrigin: `${originX}px ${originY}px` } : {}),
        }}
      >
        <path d={shape.d} fill={shape.fill} fillOpacity={shape.opacity} />
      </svg>
    </div>
  )
}
