import React, { useLayoutEffect, useRef } from 'react'
import { AbsoluteFill, useCurrentFrame, useDelayRender, useVideoConfig } from 'remotion'
import { sharedFrameSource } from './cutout/frameSource'
import { focusAt, focusCoverRect, type FocusPoint } from './focusTrack'
import { toPlayablePreviewMediaUrl } from './remoteMedia'

/**
 * The footage drawn by us (seek then draw on a canvas), anchored at the subject-following focus for this frame. It is the same
 * deterministic path the presenter cut-out uses, so the live preview and the browser export draw identical pixels (the exporter
 * ignores CSS `object-position`). The video's own sound is played by a separate <Audio> in the composition.
 */
export const FocusBackdrop: React.FC<{ videoUrl: string; width: number; height: number; videoFocus?: { x: number; y: number }; videoFocusTrack?: FocusPoint[]; filter?: string }> = ({ videoUrl, width, height, videoFocus, videoFocusTrack, filter }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  // The hook form, not the global delayRender: the browser exporter only waits for handles taken through the hook.
  const { delayRender, continueRender } = useDelayRender()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const latestRef = useRef(0)

  useLayoutEffect(() => {
    const token = ++latestRef.current
    const handle = delayRender(`focus frame ${frame}`)
    // Draws are serialised (one shared decoder) and one that was overtaken skips its work.
    queueRef.current = queueRef.current.then(async () => {
      try {
        if (token !== latestRef.current) return
        const target = canvasRef.current
        if (!target) return
        const source = await sharedFrameSource(toPlayablePreviewMediaUrl(videoUrl))
        const off = document.createElement('canvas'); off.width = width; off.height = height
        const octx = off.getContext('2d')!
        const r = focusCoverRect(source.width, source.height, width, height, focusAt({ videoFocus, videoFocusTrack }, frame) ?? { x: 0.5, y: 0.5 })
        await source.draw(octx, frame / fps, r.x, r.y, r.w, r.h)
        if (token !== latestRef.current) return
        // Painted in one synchronous step, so a late draw can never leave half of an older frame on screen.
        if (target.width !== width) target.width = width
        if (target.height !== height) target.height = height
        const ctx = target.getContext('2d')!
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(off, 0, 0)
      } catch (error) {
        console.error('Focus frame failed', error)
      } finally {
        continueRender(handle)
      }
    })
  }, [frame, fps, videoUrl, width, height, videoFocus, videoFocusTrack, delayRender, continueRender])

  return (
    <AbsoluteFill>
      <canvas ref={canvasRef} data-testid="focus-canvas" width={width} height={height} style={{ width: '100%', height: '100%', filter }} />
    </AbsoluteFill>
  )
}
