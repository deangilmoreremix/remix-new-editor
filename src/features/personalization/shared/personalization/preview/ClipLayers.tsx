/**
 * Draws the business footage clips (picture-in-picture, framed window, full-screen cut-in) inside the composition, on the video's own clock.
 * One component for the player and the export, so a frame looks the same in both. Uses the browser's media stack through `@remotion/media`,
 * the same as the source footage, so the web renderer can read the frames and, when the customer turns it up, the sound.
 */
import React from 'react'
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion'
import { Video } from '@remotion/media'
import { clipBox, clipFrames, clipGroup, clipZIndex, type ClipGroup, type PreviewClip } from './clipLayers'
import { toPlayablePreviewMediaUrl } from './remoteMedia'

const FADE = 6

const ClipFrame: React.FC<{ clip: PreviewClip; width: number; height: number; fps: number; duration: number; index: number }> = ({ clip, width, height, fps, duration, index }) => {
  const frame = useCurrentFrame()
  const box = clipBox(clip, width, height)
  const fade = Math.min(FADE, Math.floor(duration / 2))
  const opacity = fade > 0 ? interpolate(frame, [0, fade, duration - fade, duration], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1
  return (
    <AbsoluteFill data-testid={`clip-${clip.id}`} data-clip-mode={clip.mode} style={{ zIndex: clipZIndex(clip, index), pointerEvents: 'none', opacity }}>
      <div
        style={{
          position: 'absolute', left: box.left, top: box.top, width: box.width, height: box.height, overflow: 'hidden', borderRadius: box.radius, background: '#000',
          ...(box.fullFrame ? {} : { boxShadow: '0 10px 36px rgba(0,0,0,0.45)', border: `${Math.max(2, Math.round(Math.min(width, height) * 0.004))}px solid rgba(255,255,255,0.35)` }),
        }}
      >
        <Video
          src={toPlayablePreviewMediaUrl(clip.url)}
          muted={clip.volume <= 0}
          volume={clip.volume}
          trimBefore={Math.round(clip.trimStartSec * fps) || undefined}
          objectFit="cover"
          style={{ width: '100%', height: '100%' }}
        />
      </div>
    </AbsoluteFill>
  )
}

/** `group` picks which clips this instance draws: the cut-ins that sit behind the layers, or the insets that float over them. */
export const ClipLayers: React.FC<{ clips: readonly PreviewClip[]; group: ClipGroup; width: number; height: number; fps: number; totalFrames?: number }> = ({ clips, group, width, height, fps, totalFrames }) => (
  <>
    {clips.filter((c) => c.url && clipGroup(c) === group).map((c, i) => {
      const { from, duration } = clipFrames(c, fps, totalFrames)
      if (totalFrames !== undefined && from >= totalFrames) return null
      return (
        <Sequence key={c.id} from={from} durationInFrames={duration} layout="none" name={`Clip: ${c.title}`}>
          <ClipFrame clip={c} width={width} height={height} fps={fps} duration={duration} index={i} />
        </Sequence>
      )
    })}
  </>
)
