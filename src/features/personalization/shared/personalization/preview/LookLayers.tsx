import React, { useLayoutEffect, useRef } from 'react'
import { AbsoluteFill, Solid, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion'
import { LightLeak } from '@remotion/light-leaks'
import { lightLeak as lightLeakEffect } from '@remotion/effects/light-leak'
import { lookOverlays, vignetteStops, type LightLeakSettings, type LookSettings } from './effects'

/**
 * The parts of a look that are drawn OVER the footage rather than applied to it: flat color overlays (temperature, tint, an
 * overlay color) and the vignette. The vignette is painted on a canvas (canvas pixels export exactly; a radial CSS gradient background also exports, measured, but the
 * canvas path was verified first and is kept). Sits above the footage and below the brand overlays, so text and logos are never tinted.
 */
export const LookLayers: React.FC<{ look: LookSettings | undefined }> = ({ look }) => {
  if (!look) return null
  const overlays = lookOverlays(look)
  const leak = look.lightLeak && look.lightLeak.strength > 0 ? look.lightLeak : undefined
  if (overlays.length === 0 && look.vignette <= 0 && !leak && !look.grain) return null
  return (
    <>
      {overlays.map((o) => (
        <AbsoluteFill key={o.key} data-testid={`look-layer-${o.key}`} style={{ background: o.color, pointerEvents: 'none' }} />
      ))}
      {look.vignette > 0 ? <Vignette strength={look.vignette} /> : null}
      {look.grain ? <Grain strength={look.grain} /> : null}
      {leak ? (
        // Screen blend (verified in the exporter) so the flare brightens the footage instead of covering it; it plays for `durationInFrames` from its start.
        <AbsoluteFill data-testid="look-layer-light-leak" style={{ mixBlendMode: 'screen', opacity: leak.strength, pointerEvents: 'none' }}>
          {leak.engine === 'effects' ? <EffectsLeak leak={leak} /> : <LightLeak from={leak.startFrame} durationInFrames={leak.durationInFrames} seed={leak.seed} hueShift={leak.hueShift} />}
        </AbsoluteFill>
      ) : null}
    </>
  )
}

/**
 * The official `@remotion/effects` `lightLeak()` on a black `<Solid>` (the effect draws light on it; screen blend makes the black
 * disappear). `progress` runs 0..1 across the leak's window, so it grows and retracts like the classic one; outside the window nothing is drawn.
 */
export const EffectsLeak: React.FC<{ leak: LightLeakSettings }> = ({ leak }) => {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const at = frame - leak.startFrame
  // Same window and same 0..1 mapping as the classic flare (a <Sequence> of `durationInFrames` frames, frame / (length - 1)).
  if (at < 0 || at >= leak.durationInFrames) return null
  const progress = leak.durationInFrames <= 1 ? 0 : Math.min(1, Math.max(0, at / (leak.durationInFrames - 1)))
  return <Solid color="#000000" width={width} height={height} effects={[lightLeakEffect({ seed: leak.seed, hueShift: leak.hueShift, progress })]} />
}

const Vignette: React.FC<{ strength: number }> = ({ strength }) => {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const handle = delayRender('vignette')
    try {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
      for (const stop of vignetteStops(strength)) g.addColorStop(stop.at, `rgba(0,0,0,${stop.alpha})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    } finally {
      continueRender(handle)
    }
  }, [strength])
  return (
    <AbsoluteFill data-testid="look-layer-vignette" style={{ pointerEvents: 'none' }}>
      <canvas ref={ref} width={640} height={360} style={{ width: '100%', height: '100%' }} />
    </AbsoluteFill>
  )
}

/**
 * Film grain: seeded noise on a canvas, redrawn for every frame (the seed is the frame number, so the Player and the export draw the
 * same grain). A canvas is used because the exporter draws canvas pixels exactly (measured), and no filter or blend is needed.
 */
const Grain: React.FC<{ strength: number }> = ({ strength }) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const frame = useCurrentFrame()
  useLayoutEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || typeof ctx.createImageData !== 'function') return
    const handle = delayRender('grain')
    try {
      const img = ctx.createImageData(canvas.width, canvas.height)
      let seed = (frame * 2654435761 + 1013904223) >>> 0
      const alpha = Math.round(255 * Math.min(1, strength) * 0.45)
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        const v = (seed >>> 24) & 255
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v
        img.data[i + 3] = alpha
      }
      ctx.putImageData(img, 0, 0)
    } finally {
      continueRender(handle)
    }
  }, [strength, frame])
  return (
    <AbsoluteFill data-testid="look-layer-grain" style={{ pointerEvents: 'none' }}>
      <canvas ref={ref} width={640} height={360} style={{ width: '100%', height: '100%' }} />
    </AbsoluteFill>
  )
}
