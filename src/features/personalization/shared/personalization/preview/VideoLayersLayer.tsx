import React from 'react'
import { AbsoluteFill, Sequence } from 'remotion'
import { Video } from '@remotion/media'
import { keyframeStateFor, keyframeTransformParts } from './keyframes'
import { videoLayerBoxPx, type VideoLayer } from './videoLayers'
import { trimSecondsToFrames } from './videoLayersTiming'
import { maskClipPathFor } from './shapeExtras'
import type { ShapeLayer } from './shapes'

const Z_BEHIND_TEXT = 4600
const Z_FRONT = 9100

/**
 * Draws the project's extra video clips (picture-in-picture). `frame` is the main video's frame (the opening scene is not counted).
 * Each clip is a `@remotion/media` `<Video>` inside a Sequence that starts at the layer's start frame, so it decodes the same frames
 * and mixes the same sound in the live Player and the browser export.
 */
export const VideoLayersLayer: React.FC<{
  layers: VideoLayer[] | undefined
  frame: number
  fps: number
  compW: number
  compH: number
  mainLen: number
  resolveSrc?: (src: string) => string
  /** Shape layers: one with `maskTarget` = a layer's id clips that layer. */
  masks?: ShapeLayer[]
}> = ({ layers, frame, fps, compW, compH, mainLen, resolveSrc, masks }) => {
  if (!layers || layers.length === 0) return null
  return <>{layers.map((l) => <OneVideoLayer key={l.id} layer={l} frame={frame} fps={fps} compW={compW} compH={compH} mainLen={mainLen} resolveSrc={resolveSrc} masks={masks} />)}</>
}

const OneVideoLayer: React.FC<{ layer: VideoLayer; frame: number; fps: number; compW: number; compH: number; mainLen: number; resolveSrc?: (src: string) => string; masks?: ShapeLayer[] }> = ({ layer, frame, fps, compW, compH, mainLen, resolveSrc, masks }) => {
  if (!layer.visible) return null
  if (frame < layer.startFrame || (layer.endFrame !== undefined && frame > layer.endFrame)) return null
  const box = videoLayerBoxPx(layer, compW)
  const duration = Math.max(1, (layer.endFrame ?? mainLen - 1) - layer.startFrame + 1)
  const kf = keyframeStateFor(layer.keyframes, frame)
  const transform = [
    `translate(${Math.round(layer.x * compW - box.width / 2)}px, ${Math.round(layer.y * compH - box.height / 2)}px)`,
    ...(layer.keyframes?.length ? keyframeTransformParts(kf, compW, compH) : []),
    layer.rotation ? `rotate(${layer.rotation}deg)` : '',
  ].filter(Boolean).join(' ')
  const radiusPx = Math.round(layer.radius * Math.min(box.width, box.height))
  const gain = layer.muted ? 0 : layer.volume
  const clip = maskClipPathFor(masks, layer.id, frame, compW, compH)
  return (
    <AbsoluteFill data-testid="video-layer" data-video-layer-id={layer.id} style={{ zIndex: layer.front ? Z_FRONT : Z_BEHIND_TEXT, pointerEvents: 'none', ...(clip ? { clipPath: clip } : {}) }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: box.width, height: box.height, opacity: layer.opacity * kf.opacity, transform, transformOrigin: `${box.width / 2}px ${box.height / 2}px`, borderRadius: radiusPx, overflow: 'hidden', background: '#000' }}>
        <Sequence from={layer.startFrame} durationInFrames={duration} layout="none">
          <Video
            src={resolveSrc ? resolveSrc(layer.src) : layer.src}
            muted={layer.muted}
            volume={gain}
            trimBefore={trimSecondsToFrames(layer.trimStart, fps) || undefined}
            playbackRate={layer.rate}
            objectFit="cover"
            style={{ width: '100%', height: '100%' }}
          />
        </Sequence>
      </div>
    </AbsoluteFill>
  )
}
