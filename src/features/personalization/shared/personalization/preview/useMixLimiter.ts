import { useEffect, useMemo, useState } from 'react'
import type { PreviewInputProps } from './types'
import { effectiveTracks } from './audioMix'
import { withMixLimiter } from '../localAI/audio/mixPlan'

/**
 * The preview applies the same final-mix safety limiter (and speech-aware ducking windows) as the export: the audio is decoded in
 * this tab, the summed mix is measured, and the resulting per-frame gain plan is attached to the settings the Player renders.
 * Nothing happens for a project with no audio tracks. Until the plan is ready the preview simply plays without it.
 */
export function useMixLimiter(inputProps: PreviewInputProps): PreviewInputProps {
  const { settings, videoUrl, audioUrl, isImageSource } = inputProps
  const tracks = effectiveTracks(settings, audioUrl)
  const key = useMemo(() => {
    if (!tracks.length) return ''
    return JSON.stringify([
      tracks.map((t) => [t.id, t.url, t.kind, t.volume, t.gainDb ?? 0, t.fadeIn, t.fadeOut, t.start, t.trimStart, t.length ?? null, t.muted, t.loudness?.activity.length ?? 0]),
      settings.ducking, settings.videoVolume, settings.videoMuted, settings.videoFadeIn, settings.videoFadeOut, settings.audioSolo, settings.fps, settings.durationInFrames,
      isImageSource ? null : videoUrl,
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracks.length, settings.audioTracks, settings.ducking, settings.videoVolume, settings.videoMuted, settings.videoFadeIn, settings.videoFadeOut, settings.audioSolo, settings.fps, settings.durationInFrames, videoUrl, audioUrl, isImageSource])
  const [ready, setReady] = useState<{ key: string; settings: PreviewInputProps['settings'] } | null>(null)

  useEffect(() => {
    if (!key) return
    let live = true
    const timer = setTimeout(() => {
      void withMixLimiter(settings, isImageSource ? null : videoUrl, audioUrl).then(({ settings: next }) => { if (live) setReady({ key, settings: next }) })
    }, 250)
    return () => { live = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return useMemo(() => {
    if (!key || !ready || ready.key !== key) return inputProps
    // Only the limiter plan and the measured tracks are taken from the plan; everything else stays the live settings.
    return { ...inputProps, settings: { ...settings, audioTracks: ready.settings.audioTracks ?? settings.audioTracks, mixLimiter: ready.settings.mixLimiter } }
  }, [key, ready, inputProps, settings])
}
