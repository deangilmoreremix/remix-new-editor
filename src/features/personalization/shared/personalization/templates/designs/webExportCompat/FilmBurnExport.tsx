/**
 * Export-only structure of the `rve-film-burn` upstream (`_upstream/rve-film-burn/FilmBurn.tsx`).
 *
 * Identical motion, colours, intensity and layering. The upstream draws each burn as `radial-gradient(circle at X% Y%, rgba(..), transparent
 * N%)` where X/Y wander around the frame; the web renderer draws a radial gradient only when it is centred, so in the export the burns
 * were missing entirely. Each burn is drawn here as a centred gradient in a box moved to (X%, Y%) (`offCenterRadial`), and its far
 * stop is the same colour at alpha 0 (a canvas gradient interpolates to `transparent` through black, a browser one does not).
 */
import React from 'react'
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { defaultFilmBurnProps, type FilmBurnProps } from '../../_upstream/rve-film-burn/FilmBurn'
import { offCenterRadial } from './compat'

const Burn: React.FC<{ width: number; height: number; x: number; y: number; rgb: string; alpha: number; reach: number }> = ({ width, height, x, y, rgb, alpha, reach }) => {
  const g = offCenterRadial({
    shape: 'circle',
    width,
    height,
    cx: (x / 100) * width,
    cy: (y / 100) * height,
    stops: [
      { color: `rgba(${rgb}, ${alpha})`, at: 0 },
      { color: `rgba(${rgb}, 0)`, at: reach },
    ],
  })
  return <div style={{ position: 'absolute', left: g.left, top: g.top, width: g.width, height: g.height, background: g.background, pointerEvents: 'none' }} />
}

export const FilmBurnExport: React.FC<FilmBurnProps> = ({
  backgroundColor = defaultFilmBurnProps.backgroundColor,
  contentBackground = defaultFilmBurnProps.contentBackground,
  title = defaultFilmBurnProps.title,
  titleColor = defaultFilmBurnProps.titleColor,
  titleFontSize = defaultFilmBurnProps.titleFontSize,
  titleFontWeight = defaultFilmBurnProps.titleFontWeight,
  titleFontFamily = defaultFilmBurnProps.titleFontFamily,
  subtitle = defaultFilmBurnProps.subtitle,
  subtitleColor = defaultFilmBurnProps.subtitleColor,
  subtitleFontSize = defaultFilmBurnProps.subtitleFontSize,
  subtitleMarginTop = defaultFilmBurnProps.subtitleMarginTop,
  burnColor1 = defaultFilmBurnProps.burnColor1,
  burnColor2 = defaultFilmBurnProps.burnColor2,
  burnColor3 = defaultFilmBurnProps.burnColor3,
  content,
}) => {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const totalFrames = fps * 3
  const intensity = interpolate(frame, [0, totalFrames * 0.5, totalFrames], [0, 0.85, 0], { extrapolateRight: 'clamp' })
  const xShift1 = 50 + Math.sin(frame * 0.05) * 30
  const yShift1 = 50 + Math.cos(frame * 0.04) * 20
  const xShift2 = 50 + Math.sin(frame * 0.07 + 2) * 25
  const yShift2 = 50 + Math.cos(frame * 0.06 + 1) * 30
  const xShift3 = 50 + Math.sin(frame * 0.03 + 4) * 20
  const yShift3 = 50 + Math.cos(frame * 0.08 + 3) * 15
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', backgroundColor, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: contentBackground }}>
        {content !== undefined ? (
          content
        ) : (
          <>
            <h2 style={{ color: titleColor, fontSize: titleFontSize, fontWeight: titleFontWeight, margin: 0, fontFamily: titleFontFamily }}>{title}</h2>
            <p style={{ color: subtitleColor, fontSize: subtitleFontSize, marginTop: subtitleMarginTop }}>{subtitle}</p>
          </>
        )}
      </div>
      <Burn width={width} height={height} x={xShift1} y={yShift1} rgb={burnColor1} alpha={intensity * 0.7} reach={0.6} />
      <Burn width={width} height={height} x={xShift2} y={yShift2} rgb={burnColor2} alpha={intensity * 0.5} reach={0.5} />
      <Burn width={width} height={height} x={xShift3} y={yShift3} rgb={burnColor3} alpha={intensity * 0.3} reach={0.4} />
    </div>
  )
}

export default FilmBurnExport
