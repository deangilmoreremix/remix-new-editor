import { useEffect, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { LipSyncPanel } from './LipSyncPanel'
import { hintStyle, selectStyleSafe } from './lipSyncMixStyle'
import { decodeToMono } from '../localAI/audio/decodeToMono'
import { encodeWav } from '../intelligence/audioProcess'
import { isWholeFile, windowOfTrack, windowSamples } from './lipSyncWindow'

/**
 * Lip sync for the speech already in the audio mix. Smart Speech adds a spoken line to the mix as a voiceover track; this lets the person pick one
 * of those tracks and match the video's lips to it. Nothing runs until they start it in the panel below (it shows the cost first).
 *
 * The speech is handed to lip sync as the video PLAYS it: a track that starts later, skips the front of its file or stops early is laid out
 * with that start delay, trim and length (the same window the preview and export use), so the lips follow the speech people actually hear.
 * Changing any of those timings prepares the audio again.
 */
export function LipSyncFromMix(): React.JSX.Element | null {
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
  if (voiceovers.length === 0) return null
  return (
    <div data-testid="lipsync-from-mix" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {voiceovers.length > 1 && (
        <label style={{ ...hintStyle, display: 'flex', gap: 6, alignItems: 'center' }}>Speech to match
          <select data-testid="lipsync-track" value={track?.id ?? ''} onChange={(e) => setId(e.target.value)} style={selectStyleSafe}>
            {voiceovers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      {problem && <div role="alert" data-testid="lipsync-track-error" style={{ color: '#fca5a5', fontSize: 11 }}>{problem}</div>}
      <LipSyncPanel audio={audio} sampleAudio={false} stale={false} speechSec={track?.length ?? null} videoSec={null} />
    </div>
  )
}
