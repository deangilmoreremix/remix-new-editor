/**
 * Preview of the Timeline Editor library animations, laid over the personalization player.
 * The animations run in the timeline's sandboxed preview frame (`code-preview.html`); this only hosts that frame and tells it
 * which frame to show. Nothing here needs a server, an account or credits.
 */

import React, { useEffect, useRef } from 'react'
import { libraryPreviewModel } from './libraryAnimations'
import type { LibraryAnimation } from './libraryAnimations'

interface CodePreviewHandle {
  update: (model: Record<string, unknown>) => void
  frame: (frame: number) => void
  destroy: () => void
}

interface Props {
  animations: readonly LibraryAnimation[]
  width: number
  height: number
  fps: number
  frame: number
  /** The personalized video's length in frames, so the preview can show the video without the overlays after they end. */
  durationInFrames?: number
}

export function LibraryAnimationsLayer({ animations, width, height, fps, frame, durationInFrames }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const previewRef = useRef<CodePreviewHandle | null>(null)
  const frameRef = useRef(frame)
  frameRef.current = frame
  // The latest model that could not be sent yet because the sandboxed frame was still loading; sent as soon as the frame exists.
  const pendingModelRef = useRef<Record<string, unknown> | null>(null)

  // Create the frame once; it is torn down with the layer.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    let cancelled = false
    void import('../../../../../lib/editor/remotion/codePreviewClient.js').then(({ createCodePreview }) => {
      if (cancelled || !hostRef.current) return
      previewRef.current = createCodePreview(hostRef.current, { onError: () => {} }) as CodePreviewHandle
      if (pendingModelRef.current) {
        previewRef.current.update(pendingModelRef.current)
        previewRef.current.frame(frameRef.current)
        pendingModelRef.current = null
      }
    })
    return () => {
      cancelled = true
      previewRef.current?.destroy()
      previewRef.current = null
    }
  }, [])

  // Send the animations whenever they (or the video size) change.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const model = await libraryPreviewModel(animations, { width, height, fps, durationInFrames })
      if (cancelled) return
      // The frame may still be loading, however long that takes: keep the latest model and it is sent the moment the frame exists.
      if (!previewRef.current) {
        pendingModelRef.current = model
        return
      }
      pendingModelRef.current = null
      previewRef.current.update(model)
      previewRef.current.frame(frameRef.current)
    })()
    return () => {
      cancelled = true
    }
  }, [animations, width, height, fps, durationInFrames])

  useEffect(() => {
    previewRef.current?.frame(frame)
  }, [frame])

  return (
    <div
      ref={hostRef}
      data-testid="library-animations-layer"
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
    />
  )
}
