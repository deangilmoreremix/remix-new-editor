import { useEffect, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { decodeToMono } from '../localAI/audio/decodeToMono'
import { encodeWav } from '../intelligence/audioProcess'
import { isWholeFile, windowOfTrack, windowSamples } from './lipSyncWindow'

/**
 * The speech already in the audio mix (Smart Speech adds a spoken line as a voiceover track), laid out as the video PLAYS it: a track that starts later,
 * skips the front of its file or stops early is prepared with that start delay, trim and length, so lip sync and dubbing follow the speech people hear.
 * Shared by the lip-sync and dubbing panels so both prepare the same audio.
 */
export function useMixSpeech() {
  const { previewSettings } = useDemoPersonalize()
  const fps = previewSettings?.fps ?? 30
  const frames = previewSettings?.durationInFrames
  const voiceovers = (previewSettings?.audioTracks ?? []).filter((t) => t.kind === 'voiceover' && !!t.url)
  const [id, setId] = useState('')
  const track = voiceovers.find((t) => t.id === id) ?? voiceovers[0]
  const [audio, setAudio] = useState<Blob | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const win = track && frames ? windowOfTrack(track, fps, frames) : null
  const { startSec, trimSec, lengthSec } = win ?? { startSec: 0, trimSec: 0, lengthSec: undefined }
  const whole = !win || isWholeFile(win)
  useEffect(() => {
    setAudio(null); setProblem(null)
    if (!track?.url) return
    let live = true
    if (!whole) {
      // Laid out as the video plays it. The raw file would put the speech at the wrong time.
      const w = { startSec, trimSec, ...(lengthSec !== undefined ? { lengthSec } : {}) }
      void decodeToMono(track.url)
        .then(({ samples, sampleRate }) => {
          const laid = windowSamples(samples, sampleRate, w, frames ? frames / Math.max(1, fps) : null)
          if (laid.length === 0) throw new Error('empty')
          if (live) setAudio(encodeWav(laid, sampleRate))
        })
        .catch(() => { if (live) setProblem('This speech could not be prepared for the video\'s timing. Check where it starts in the audio mix, then retry.') })
      return () => { live = false }
    }
    void fetch(track.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('not ok')))).then((b) => { if (live) setAudio(b) }).catch(() => { if (live) setProblem('This speech could not be read. Add it to the video again, then retry.') })
    return () => { live = false }
  }, [track?.url, whole, startSec, trimSec, lengthSec, fps, frames])
  return { voiceovers, track, setId, audio, problem }
}
