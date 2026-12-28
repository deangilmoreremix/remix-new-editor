import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { CameraMotionBlur, Trail } from '@remotion/motion-blur'
import { isMotionBlurActive, motionBlurProps, type MotionBlurSettings } from './motionBlur'

/**
 * Draws `children` with motion blur or a trail when `motion` is on, and as they are when it is off. The children are drawn several times
 * with Remotion's `Freeze` at nearby moments, so they must read time from `useCurrentFrame()` (see `useShiftedFrame`) - a frame passed in
 * from outside would be the same in every copy and nothing would blur.
 */
export const MotionBlurWrap: React.FC<{ motion: MotionBlurSettings | undefined; zIndex?: number; children: React.ReactNode }> = ({ motion, zIndex, children }) => {
  if (!isMotionBlurActive(motion)) return <>{children}</>
  const p = motionBlurProps(motion)
  return (
    <AbsoluteFill style={{ zIndex, pointerEvents: 'none' }}>
      {p.mode === 'trail'
        ? <Trail layers={p.layers} lagInFrames={p.lagInFrames} trailOpacity={p.trailOpacity}>{children}</Trail>
        : <CameraMotionBlur shutterAngle={p.shutterAngle} samples={p.samples}>{children}</CameraMotionBlur>}
    </AbsoluteFill>
  )
}

/**
 * The video's own frame as seen from inside a blur copy. `offset` is the composition frame minus the video frame, measured OUTSIDE the
 * copies (where time is not frozen); inside a copy `useCurrentFrame()` is the copy's moment, so `current - offset` is that moment on the
 * video's clock.
 */
export const useShiftedFrame = (offset: number): number => useCurrentFrame() - offset
