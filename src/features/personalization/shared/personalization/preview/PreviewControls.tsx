import { createRef } from 'react'
import type { PlayerRef } from '@remotion/player'

/**
 * Shared Player handle for the personalization preview: the transport bar and
 * any external scrubber seek through this ref. Mirrors the motion studio's
 * transport pattern (seek / toggle play / pause).
 */
export const previewPlayerRef = createRef<PlayerRef>()

/**
 * Frames the personalized video is shifted by in the player's timeline (the length of library intros placed before it). Callers
 * give frames of the personalized composition itself, so `seekPreviewTo` adds this to land on the same moment.
 */
let previewFrameOffset = 0
export const setPreviewFrameOffset = (frames: number) => {
  previewFrameOffset = Math.max(0, Math.round(frames) || 0)
}

export const seekPreviewTo = (frame: number) => {
  previewPlayerRef.current?.seekTo(Math.max(0, Math.round(frame) + previewFrameOffset))
}

export const togglePreviewPlay = () => {
  const p = previewPlayerRef.current
  if (!p) return
  if (p.isPlaying()) p.pause()
  else p.play()
}

export const pausePreview = () => {
  previewPlayerRef.current?.pause()
}
