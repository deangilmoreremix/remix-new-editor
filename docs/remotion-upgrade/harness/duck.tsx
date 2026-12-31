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
w.__duck = {
  mount(opts: { toneUrl: string; legacy?: boolean; depth?: number; videoUrl?: string }) {
    ;(globalThis as { __PZ_LEGACY_LIVE_AUDIO__?: boolean }).__PZ_LEGACY_LIVE_AUDIO__ = opts.legacy === true
    let settings = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
    settings = {
      ...settings,
      durationInFrames: 300,
      audioTracks: opts.videoUrl ? [] : [newAudioTrack({ url: opts.toneUrl, name: 'tone', kind: 'music', volume: 1, fadeIn: 0, fadeOut: 0 })],
      // the narration speaks 4 s .. 6 s: the music ducks over 0.5 s before it and returns over 0.8 s after it
      ducking: { enabled: true, depth: opts.depth ?? 0.7, attackSec: 0.5, releaseSec: 0.8, windows: [{ startSec: 4, endSec: 6 }], includeVideoSound: true },
    } as typeof settings
    const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: '', productUrl: '', serviceUrl: '', tagline: '' } as never
    const props = { videoUrl: opts.videoUrl ?? null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
    createRoot(document.getElementById('root')!).render(
      <Player ref={ref} component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={settings.width} compositionHeight={settings.height} fps={settings.fps} durationInFrames={totalDurationInFrames(settings)} style={{ width: 480, aspectRatio: `${settings.width}/${settings.height}` }} controls={false} acknowledgeRemotionLicense />,
    )
  },
  play: () => ref.current?.play(),
  pause: () => ref.current?.pause(),
  seek: (f: number) => ref.current?.seekTo(f),
  frame: () => ref.current?.getCurrentFrame() ?? -1,
}
w.__ready = true
