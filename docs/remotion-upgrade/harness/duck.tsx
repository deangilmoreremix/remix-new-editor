/**
 * Live-Player ducking harness: mounts the production composition in the production Remotion Player with a ducked music track.
 * `window.__duck.play()` starts it; the page script (duck.mjs) taps the real audio output on the audio thread and stalls the main thread.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player, type PlayerRef } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { newAudioTrack } from '../../../src/features/personalization/shared/personalization/preview/audioMix'

const w = window as unknown as Record<string, unknown>
const ref = React.createRef<PlayerRef>()
type Opts = { toneUrl: string; legacy?: boolean; depth?: number; videoUrl?: string; hold?: 'loop' | 'freeze'; holdFromSec?: number; duration?: number; autoPlay?: boolean; noTrack?: boolean; maxBytes?: number; rate?: number; volume?: number }
let opts: Opts | null = null
let root: ReturnType<typeof createRoot> | null = null
function render() {
  const o = opts!
  ;(globalThis as { __PZ_LEGACY_LIVE_AUDIO__?: boolean }).__PZ_LEGACY_LIVE_AUDIO__ = o.legacy === true
  if (o.maxBytes !== undefined) (globalThis as { __PZ_AUDIO_MAX_BYTES__?: number }).__PZ_AUDIO_MAX_BYTES__ = o.maxBytes
  let settings = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
  settings = {
    ...settings,
    durationInFrames: o.duration ?? 300,
    audioTracks: o.videoUrl || o.noTrack ? [] : [newAudioTrack({ url: o.toneUrl, name: 'tone', kind: 'music', volume: 1, fadeIn: 0, fadeOut: 0 })],
    ...(o.hold ? { videoHold: { kind: o.hold, fromSec: o.holdFromSec ?? 3 } } : {}),
    // the narration speaks 4 s .. 6 s: the music ducks over 0.5 s before it and returns over 0.8 s after it
    ducking: { enabled: true, depth: o.depth ?? 0.7, attackSec: 0.5, releaseSec: 0.8, windows: [{ startSec: 4, endSec: 6 }], includeVideoSound: true },
  } as typeof settings
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: '', productUrl: '', serviceUrl: '', tagline: '' } as never
  const props = { videoUrl: o.videoUrl ?? null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
  root ??= createRoot(document.getElementById('root')!)
  root.render(
    <Player ref={ref} component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={settings.width} compositionHeight={settings.height} fps={settings.fps} durationInFrames={totalDurationInFrames(settings)} style={{ width: 480, aspectRatio: `${settings.width}/${settings.height}` }} controls={false} autoPlay={o.autoPlay} playbackRate={o.rate ?? 1} initiallyMuted={false} acknowledgeRemotionLicense />,
  )
}
w.__duck = {
  mount(o: Opts) { opts = o; render() },
  rerender(patch: Partial<Opts>) { opts = { ...opts!, ...patch }; render() },
  unmount() { root?.unmount(); root = null },
  play: () => ref.current?.play(),
  pause: () => ref.current?.pause(),
  seek: (f: number) => ref.current?.seekTo(f),
  mute: () => ref.current?.mute(),
  unmute: () => ref.current?.unmute(),
  setVolume: (v: number) => ref.current?.setVolume(v),
  frame: () => ref.current?.getCurrentFrame() ?? -1,
}
w.__ready = true
