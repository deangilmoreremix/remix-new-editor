import { useEffect, useState } from 'react'
import type { AudioTrack, TrackLoudness } from '../preview/audioMix'
import { MAX_TRACK_GAIN_DB, MIN_TRACK_GAIN_DB } from '../preview/audioMix'
import { measureTrackLoudness } from '../localAI/audio/mixPlan'
import { planNormalize, SPEECH_TARGET_LUFS } from '../localAI/audio/loudness'
import { C, chipStyle, hintStyle, secondaryButtonStyle } from './tokens'

/** Narration peak ceiling after normalizing. 0.5 dB under the -1 dBTP broadcast limit so the encoder's overshoot stays inside it. */
export const NARRATION_PEAK_CEILING_DB = -1.5
/** Quiet, peaky speech may pass the ceiling by this much; the final-mix limiter trims those peaks (see mixLimiter.ts). */
export const NARRATION_LIMITER_REACH_DB = 2

const fmt = (v: number, unit: string, digits = 1) => (v <= -119 ? 'silent' : `${v.toFixed(digits)} ${unit}`)
const sign = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`

/** Measures a clip once per file and shares the answer between panel renders. */
const measured = new Map<string, Promise<TrackLoudness | null>>()
function measureOnce(url: string): Promise<TrackLoudness | null> {
  let p = measured.get(url)
  if (!p) { p = measureTrackLoudness(url).catch(() => null); measured.set(url, p) }
  return p
}

/**
 * Level and loudness of one track: a gain slider in dB, readouts for loudness, peak, clipping and silence (as the clip plays, with the
 * gain applied), and for a voiceover a one-click "Normalize to -16 LUFS" that sets the gain from the measured clip without letting
 * the peak pass the ceiling. The gain is the same `gainDb` the preview and the exported file use.
 */
export function TrackLevel({ track, onChange }: { track: AudioTrack; onChange: (patch: Partial<AudioTrack>) => void }): React.JSX.Element {
  const [m, setM] = useState<TrackLoudness | null | undefined>(track.loudness)
  const [note, setNote] = useState<string | null>(null)
  const [cleaning, setCleaning] = useState(false)
  useEffect(() => {
    let live = true
    setM(track.loudness)
    if (!track.loudness) void measureOnce(track.url).then((r) => { if (live) setM(r) })
    return () => { live = false }
  }, [track.url, track.loudness])

  const gain = track.gainDb ?? 0
  const isVoice = track.kind === 'voiceover'
  const label = isVoice ? 'Narration level' : 'Track level'

  const normalize = async () => {
    const reading = m ?? (await measureOnce(track.url))
    if (!reading) { setNote('This clip could not be measured in this browser.'); return }
    setM(reading)
    const plan = planNormalize({ integratedLufs: reading.lufs, truePeakDb: reading.truePeakDb }, { ceilingDb: NARRATION_PEAK_CEILING_DB, limiterReachDb: NARRATION_LIMITER_REACH_DB })
    if (!plan) { setNote('This clip is silent, so there is nothing to normalize.'); return }
    onChange({ gainDb: Math.max(MIN_TRACK_GAIN_DB, Math.min(MAX_TRACK_GAIN_DB, plan.gainDb)) })
    setNote(plan.limitedByPeak
      ? `Level ${sign(plan.gainDb)} dB. Its peaks stop it at ${plan.expectedLufs.toFixed(1)} LUFS (target ${SPEECH_TARGET_LUFS}); a higher level would clip.`
      : `Level ${sign(plan.gainDb)} dB: now about ${plan.expectedLufs.toFixed(1)} LUFS${plan.limiterDb > 0 ? `; the mix limiter trims its peaks by up to ${plan.limiterDb.toFixed(1)} dB` : `, peak ${plan.expectedTruePeakDb.toFixed(1)} dBTP`}.`)
  }

  // RNNoise (see lib/audio/noiseReduce.js): the cleaned copy replaces the file on the track, so the preview and the export play the same sound.
  const reduceNoise = async () => {
    setCleaning(true); setNote('Cleaning the recording…')
    try {
      const { denoiseAudio } = await import('../../../../../lib/audio/noiseReduce.js')
      const out = await denoiseAudio(track.url)
      onChange({ url: URL.createObjectURL(out.blob), originalUrl: track.originalUrl ?? track.url, denoised: true, loudness: undefined })
      setNote('Background noise reduced. Press Undo to go back to the original recording. Check the level again if you normalize.')
    } catch (e) {
      setNote(`Noise could not be reduced: ${(e as Error)?.message || 'this file could not be read'}.`)
    } finally { setCleaning(false) }
  }
  const undoNoise = () => {
    if (!track.originalUrl) return
    onChange({ url: track.originalUrl, originalUrl: undefined, denoised: false, loudness: undefined })
    setNote('Back to the original recording.')
  }

  return (
    <div data-testid="track-level" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 9, color: C.muted2, minWidth: 66 }}>{label}</span>
        <input data-testid="audio-track-gain" type="range" aria-label={`${track.name} ${label.toLowerCase()} in dB`} min={MIN_TRACK_GAIN_DB} max={MAX_TRACK_GAIN_DB} step={0.5} value={gain}
          onChange={(e) => { setNote(null); onChange({ gainDb: Number(e.target.value) }) }} style={{ flex: 1, accentColor: C.cyan }} />
        <span data-testid="audio-track-gain-value" style={{ fontSize: 10, color: C.text, minWidth: 48, textAlign: 'right' }}>{sign(gain)} dB</span>
        {gain !== 0 && <button type="button" data-testid="audio-track-gain-reset" onClick={() => { setNote(null); onChange({ gainDb: 0 }) }} style={{ ...chipStyle(false), minHeight: 22, fontSize: 9 }}>Reset</button>}
      </div>
      {isVoice && (
        <button type="button" data-testid="audio-track-normalize" onClick={() => void normalize()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, alignSelf: 'flex-start', borderColor: C.cyan, color: C.cyan }}>
          Normalize to −16 LUFS (speech)
        </button>
      )}
      {isVoice && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" data-testid="audio-track-denoise" disabled={cleaning || track.denoised === true} onClick={() => void reduceNoise()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, borderColor: C.cyan, color: C.cyan }}>
            {cleaning ? 'Reducing noise…' : track.denoised ? 'Background noise reduced' : 'Reduce background noise'}
          </button>
          {track.denoised && <button type="button" data-testid="audio-track-denoise-undo" onClick={undoNoise} style={{ ...chipStyle(false), minHeight: 22, fontSize: 9 }}>Undo</button>}
          {!track.denoised && <span style={{ ...hintStyle, margin: 0, fontSize: 9 }}>RNNoise, on this device. Hiss, hum and room noise; not other voices or music.</span>}
        </div>
      )}
      <div data-testid="audio-track-meter" style={{ ...hintStyle, margin: 0, fontSize: 10, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {m === undefined ? <span>Measuring loudness…</span> : m === null ? <span>Loudness could not be measured here.</span> : (
          <>
            <span data-testid="meter-lufs">Loudness {fmt(m.lufs + gain, 'LUFS')}</span>
            <span data-testid="meter-peak">Peak {fmt(m.truePeakDb + gain, 'dBTP')}</span>
            <span data-testid="meter-clip" style={{ color: m.clippedSamples > 0 || m.truePeakDb + gain > 0 ? '#fca5a5' : undefined }}>
              {m.clippedSamples > 0 ? `${m.clippedSamples} clipped samples in the file` : m.truePeakDb + gain > NARRATION_PEAK_CEILING_DB ? `Peaks ${(m.truePeakDb + gain - NARRATION_PEAK_CEILING_DB).toFixed(1)} dB over the ceiling: the mix limiter will trim them` : 'No clipping'}
            </span>
            <span data-testid="meter-silence">Silence {Math.round(m.silenceRatio * 100)}%</span>
          </>
        )}
      </div>
      {note && <div data-testid="audio-track-normalize-note" role="status" style={{ ...hintStyle, margin: 0, fontSize: 10 }}>{note}</div>}
    </div>
  )
}
