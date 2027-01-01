import React, { useMemo } from 'react'
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion'
import { Lottie, type LottieAnimationData } from '@remotion/lottie'
import { entranceFor, exitFor } from './motion'
import { MotionBlurWrap, useShiftedFrame } from './MotionBlurWrap'
import { isMotionBlurActive } from './motionBlur'
import { keyframeStateFor, keyframeTransformParts } from './keyframes'
import { lottieBoxPx, recolorLottie, validateLottieJson, type LottieAnimationJson, type LottieClip } from './lottie'
import type { PreviewLayer } from './types'
import { maskClipPathFor } from './shapeExtras'
import type { ShapeLayer } from './shapes'

const Z_BEHIND_TEXT = 4600
const Z_FRONT = 9100

// A validated copy per clip object, so the check runs once and lottie-web never sees data that was not checked.
const checked = new WeakMap<object, LottieAnimationJson | null>()
const recolored = new WeakMap<object, Map<string, LottieAnimationJson>>()
function safeData(clip: LottieClip): LottieAnimationJson | null {
  if (!checked.has(clip.data)) {
    const v = validateLottieJson(clip.data)
    checked.set(clip.data, v.ok ? v.data : null)
  }
  const base = checked.get(clip.data) ?? null
  if (!base || !clip.colors || !Object.keys(clip.colors).length) return base
  const key = JSON.stringify(clip.colors)
  let byKey = recolored.get(base)
  if (!byKey) { byKey = new Map(); recolored.set(base, byKey) }
  let out = byKey.get(key)
  if (!out) { out = recolorLottie(base, clip.colors); byKey.set(key, out) }
  return out
}

/**
 * Draws the project's Lottie clips with @remotion/lottie. `frame` is the main video's frame (the intro is not counted).
 * The clip plays from its start frame at its own speed, loops until its end frame when asked, and is positioned, rotated and faded
 * like the other overlay layers. Remotion's `<Lottie>` seeks the animation by frame, so the export draws the same pictures.
 */
export const LottieLayer: React.FC<{ clips: LottieClip[] | undefined; frame: number; fps: number; compW: number; compH: number; mainLen: number; /** Shape layers: one with `maskTarget` = a clip's id clips that clip. */ masks?: ShapeLayer[] }> = ({ clips, frame, fps, compW, compH, mainLen, masks }) => {
  if (!clips || clips.length === 0) return null
  return <>{clips.map((c) => (isMotionBlurActive(c.motionBlur)
    ? <BlurredClip key={c.id} clip={c} frame={frame} fps={fps} compW={compW} compH={compH} mainLen={mainLen} masks={masks} />
    : <OneClip key={c.id} clip={c} frame={frame} fps={fps} compW={compW} compH={compH} mainLen={mainLen} masks={masks} />))}</>
}

/** A moving clip with motion blur / trail: each copy re-reads the clock, so the clip is at a slightly different place in every copy. */
const BlurredClip: React.FC<{ clip: LottieClip; frame: number; fps: number; compW: number; compH: number; mainLen: number; masks?: ShapeLayer[] }> = (props) => {
  const offset = useCurrentFrame() - props.frame
  return (
    <MotionBlurWrap motion={props.clip.motionBlur} zIndex={props.clip.front ? Z_FRONT : Z_BEHIND_TEXT}>
      <ShiftedClip {...props} offset={offset} />
    </MotionBlurWrap>
  )
}
const ShiftedClip: React.FC<{ clip: LottieClip; frame: number; fps: number; compW: number; compH: number; mainLen: number; masks?: ShapeLayer[]; offset: number }> = ({ offset, ...p }) => <OneClip {...p} frame={useShiftedFrame(offset)} />

const OneClip: React.FC<{ clip: LottieClip; frame: number; fps: number; compW: number; compH: number; mainLen: number; masks?: ShapeLayer[] }> = ({ clip, frame, fps, compW, compH, mainLen, masks }) => {
  const data = useMemo(() => safeData(clip), [clip])
  if (!clip.visible || !data) return null
  if (frame < clip.startFrame || (clip.endFrame !== undefined && frame > clip.endFrame)) return null
  const entranceLayer = { id: clip.id, startFrame: clip.startFrame, animationDelay: 0, animation: clip.animation } as PreviewLayer
  const e = entranceFor(entranceLayer, frame, fps)
  const x = exitFor({ endFrame: clip.endFrame }, frame)
  const box = lottieBoxPx({ width: clip.width, data }, compW)
  const duration = Math.max(1, (clip.endFrame ?? mainLen) - clip.startFrame + 1)
  const kf = keyframeStateFor(clip.keyframes, frame)
  const maskClip = maskClipPathFor(masks, clip.id, frame, compW, compH)
  const transform = [
    `translate(${Math.round(clip.x * compW - box.width / 2)}px, ${Math.round(clip.y * compH - box.height / 2)}px)`,
    ...(clip.keyframes?.length ? keyframeTransformParts(kf, compW, compH) : []),
    e.translateX || e.translateY + x.translateY ? `translate(${e.translateX}px, ${e.translateY + x.translateY}px)` : '',
    e.scale !== 1 ? `scale(${e.scale})` : '',
    clip.rotation ? `rotate(${clip.rotation}deg)` : '',
  ].filter(Boolean).join(' ')
  return (
    <AbsoluteFill data-testid="lottie-clip" data-lottie-id={clip.id} style={{ zIndex: clip.front ? Z_FRONT : Z_BEHIND_TEXT, pointerEvents: 'none', ...(maskClip ? { clipPath: maskClip } : {}) }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: box.width, height: box.height, opacity: clip.opacity * e.opacity * x.opacity * kf.opacity, transform, transformOrigin: `${box.width / 2}px ${box.height / 2}px` }}>
        <Sequence from={clip.startFrame} durationInFrames={duration} layout="none">
          <Lottie animationData={data as unknown as LottieAnimationData} loop={clip.loop} playbackRate={clip.speed} renderer="svg" style={{ width: '100%', height: '100%' }} />
        </Sequence>
      </div>
    </AbsoluteFill>
  )
}
