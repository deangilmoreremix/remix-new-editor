/**
 * Changing the frame rate must not change how long things last. A project stores most timing in FRAMES (video length, when a layer
 * shows, entrance lengths, keyframes, transitions...), so a new rate has to scale every one of those by `newFps / oldFps`; the
 * timing already kept in seconds (captions, audio tracks, trim, speed, freeze, cut list) needs nothing. Pure and idempotent for a
 * rate that does not change. The preview and the export both read the result, so they agree on length.
 */
import type { PersonalizationPreviewSettings, PreviewLayer } from './types'
import type { LayerKeyframe } from './keyframes'
import type { LayerMotion } from './motionFx'

/** A frame COUNT or START (not an inclusive end): rounded, never below `min`. */
const count = (n: number, ratio: number, min = 0) => Math.max(min, Math.round(n * ratio))
/** The last visible frame (inclusive): scale the exclusive end, then step back, so one visible frame stays one visible frame. */
const lastFrame = (end: number, ratio: number) => Math.max(0, Math.round((end + 1) * ratio) - 1)

function keyframes(list: LayerKeyframe[] | undefined, ratio: number): LayerKeyframe[] | undefined {
  if (!list || !list.length) return list
  return list.map((k) => ({ ...k, frame: count(k.frame, ratio) }))
}

function motion(m: LayerMotion | undefined, ratio: number): LayerMotion | undefined {
  if (!m) return m
  const out: LayerMotion = { ...m }
  if (typeof m.durationFrames === 'number') out.durationFrames = count(m.durationFrames, ratio, 1)
  if (typeof m.staggerFrames === 'number') out.staggerFrames = count(m.staggerFrames, ratio, 0)
  if (typeof m.loopFrames === 'number') out.loopFrames = count(m.loopFrames, ratio, 1)
  return out
}

/** `start`, optional inclusive `end`, optional `animationDelay` and keyframes: the shape layers, shapes, lotties and video layers share. */
function windowed<T extends { startFrame: number; endFrame?: number; animationDelay?: number; keyframes?: LayerKeyframe[] }>(item: T, ratio: number): T {
  const out: T = { ...item, startFrame: count(item.startFrame, ratio) }
  if (typeof item.endFrame === 'number') out.endFrame = Math.max(out.startFrame, lastFrame(item.endFrame, ratio))
  if (typeof item.animationDelay === 'number') out.animationDelay = count(item.animationDelay, ratio)
  if (item.keyframes) out.keyframes = keyframes(item.keyframes, ratio)
  return out
}

/**
 * The same project at another frame rate with every duration preserved (frames scale with the rate). Unchanged object when the
 * rate is the same or invalid.
 */
export function convertFrameRate(settings: PersonalizationPreviewSettings, newFps: number): PersonalizationPreviewSettings {
  const oldFps = settings.fps > 0 ? settings.fps : 30
  if (!Number.isFinite(newFps) || newFps < 1 || newFps === oldFps) return newFps === settings.fps ? settings : { ...settings, fps: Math.round(newFps) }
  const ratio = newFps / oldFps
  const next: PersonalizationPreviewSettings = {
    ...settings,
    fps: newFps,
    durationInFrames: count(settings.durationInFrames, ratio, 1),
    layers: (settings.layers ?? []).map((layer: PreviewLayer) => {
      const out = windowed(layer, ratio)
      if (layer.motion) out.motion = motion(layer.motion, ratio)
      return out
    }),
  }
  if (settings.shapes) next.shapes = settings.shapes.map((s) => {
    const out = windowed(s, ratio)
    if (typeof s.drawIn === 'number' && s.drawIn > 0) out.drawIn = count(s.drawIn, ratio, 1)
    return out
  })
  if (settings.lotties) next.lotties = settings.lotties.map((c) => windowed(c as typeof c & { animationDelay?: number; keyframes?: LayerKeyframe[] }, ratio))
  if (settings.videoLayers) next.videoLayers = settings.videoLayers.map((v) => windowed(v, ratio))
  if (settings.libraryAnimations) {
    next.libraryAnimations = settings.libraryAnimations.map((a) => ({ ...a, startFrame: count(a.startFrame, ratio), durationInFrames: count(a.durationInFrames, ratio, 1) }))
  }
  if (settings.videoFocusTrack) next.videoFocusTrack = settings.videoFocusTrack.map((p) => ({ ...p, frame: count(p.frame, ratio) }))
  if (settings.sceneTransition) next.sceneTransition = { ...settings.sceneTransition, durationFrames: count(settings.sceneTransition.durationFrames, ratio, 1) }
  const leak = settings.look?.lightLeak
  if (settings.look && leak) {
    next.look = { ...settings.look, lightLeak: { ...leak, startFrame: count(leak.startFrame, ratio), durationInFrames: count(leak.durationInFrames, ratio, 1) } }
  }
  return next
}
