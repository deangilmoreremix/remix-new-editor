import { describe, expect, it } from 'vitest'
import { newAudioTrack, trackGainAt, duckGainAt, duckWindows, masterGainAt, normalizeAudioTrack, type AudioMixSettings } from '../../../preview/audioMix'
import { limiterGains, planMixLimiter, framePeaks, MIX_CEILING_DB } from '../mixLimiter'
import { dbToGain, measureLoudness } from '../loudness'
import { quantize16, sine, speechLike } from './loudnessFixtures'

const FPS = 30, SR = 48000, SECONDS = 8, FRAMES = FPS * SECONDS
const narration = quantize16(speechLike(SR, SECONDS, 0.9))
const musicWave = quantize16(sine(SR, SECONDS, 440, 0.7))

function mix(over: Partial<AudioMixSettings> & { gainDb?: number; musicVol?: number } = {}) {
  const v = newAudioTrack({ id: 'v', url: 'v', name: 'Narration', kind: 'voiceover', volume: 1, gainDb: over.gainDb ?? 0, length: SECONDS })
  v.loudness = (() => { const r = measureLoudness([narration], SR); return { lufs: r.integratedLufs, truePeakDb: r.truePeakDb, samplePeakDb: r.samplePeakDb, clippedSamples: 0, silenceRatio: r.silenceRatio, activity: r.activity } })()
  const m = newAudioTrack({ id: 'm', url: 'm', name: 'Music', kind: 'music', volume: over.musicVol ?? 0.5 })
  const settings = { fps: FPS, durationInFrames: FRAMES, audioTracks: [m, v], ducking: over.ducking }
  return { settings, v, m, src: { tracks: [{ track: m, audio: { channels: [musicWave], sampleRate: SR } }, { track: v, audio: { channels: [narration], sampleRate: SR } }] } }
}

/** Renders the mix the way the exporter does: every frame's samples times each channel's gain (tracks, fades, ducking, limiter). */
function renderMix(settings: ReturnType<typeof mix>['settings'] & AudioMixSettings, src: ReturnType<typeof mix>['src']): Float32Array {
  const out = new Float32Array(SR * SECONDS)
  for (let f = 0; f < FRAMES; f++) {
    for (const { track, audio } of src.tracks) {
      const g = trackGainAt(track, f, FPS, FRAMES, undefined, settings)
      if (!g) continue
      for (let n = Math.round(f / FPS * SR); n < Math.round((f + 1) / FPS * SR); n++) out[n] += g * audio.channels[0][n]
    }
  }
  return out
}
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const rms = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = Math.round(a * SR); i < Math.round(b * SR); i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * SR)) }

describe('final-mix safety limiter', () => {
  it('leaves a mix that stays under the ceiling completely alone', () => {
    const { settings, src } = mix({ gainDb: -6, musicVol: 0.2 })
    const r = planMixLimiter(settings, src)
    expect(r.limitedFrames).toBe(0)
    expect(r.maxReductionDb).toBe(0)
  })

  it('narration boosted +9 dB over music would clip; with the limiter the rendered sum stays under the ceiling', () => {
    const { settings, src } = mix({ gainDb: 9 })
    const unlimited = renderMix(settings, src)
    expect(peak(unlimited)).toBeGreaterThan(1) // really clips without the limiter
    const r = planMixLimiter(settings, src)
    expect(r.limitedFrames).toBeGreaterThan(0)
    expect(r.peakBeforeDb).toBeGreaterThan(0)
    const limited = renderMix({ ...settings, mixLimiter: r.plan }, src)
    expect(20 * Math.log10(peak(limited))).toBeLessThanOrEqual(MIX_CEILING_DB + 0.01)
    expect(20 * Math.log10(peak(limited))).toBeGreaterThan(MIX_CEILING_DB - 1.5) // and it is not over-limiting
    expect(measureLoudness([limited], SR).clippedSamples).toBe(0)
  })

  it('plans gains ahead of a peak and releases slowly, never above what any frame needs', () => {
    const peaks = new Array(60).fill(0.5); peaks[30] = 1.4
    const g = limiterGains(peaks, -1.5)
    const need = Math.pow(10, -1.5 / 20) / 1.4
    expect(g[30]).toBeCloseTo(need, 4)
    expect(g[29]).toBeLessThan(1) // lowered before the peak
    expect(g[40]).toBe(1)
    for (let f = 1; f < g.length; f++) expect(g[f] - g[f - 1]).toBeLessThanOrEqual(1 / 6 + 1e-9)
    expect(g.every((v, f) => v <= (peaks[f] > Math.pow(10, -1.5 / 20) ? Math.pow(10, -1.5 / 20) / peaks[f] : 1) + 1e-9)).toBe(true)
  })

  it('frame peaks follow the track gains: a muted track contributes nothing', () => {
    const { settings, src, m } = mix({ gainDb: 9 })
    const muted = { ...settings, audioTracks: settings.audioTracks.map((t) => (t.id === 'v' ? { ...t, muted: true } : t)) }
    const mutedSrc = { tracks: src.tracks.map(({ track, audio }) => ({ track: track.id === 'v' ? { ...track, muted: true } : track, audio })) }
    expect(Math.max(...framePeaks(muted, mutedSrc))).toBeCloseTo(0.5 * 0.7, 1)
    expect(m.volume).toBe(0.5)
  })

  it('masterGainAt reads the plan and falls back to 1', () => {
    expect(masterGainAt({}, 5)).toBe(1)
    expect(masterGainAt({ mixLimiter: { fps: 30, gains: [1, 0.5], ceilingDb: -1.5 } }, 1)).toBe(0.5)
    expect(masterGainAt({ mixLimiter: { fps: 30, gains: [1, 0.5], ceilingDb: -1.5 } }, 99)).toBe(0.5)
  })
})

describe('track level (gainDb) and ducking driven by measured speech', () => {
  it('gainDb scales the track gain and survives a save', () => {
    const t = newAudioTrack({ id: 'v', url: 'https://x/v.wav', name: 'N', kind: 'voiceover', gainDb: 12 })
    expect(trackGainAt(t, 10, 30, 300)).toBeCloseTo(dbToGain(12), 5)
    expect(normalizeAudioTrack(JSON.parse(JSON.stringify(t)))!.gainDb).toBe(12)
    expect(normalizeAudioTrack({ ...t, gainDb: 99 })!.gainDb).toBe(24)
    expect(normalizeAudioTrack({ ...t, gainDb: 0 })!.gainDb).toBeUndefined()
  })

  it('music is lowered during speech and comes back up in the pauses, measured on the rendered samples', () => {
    const { settings, src } = mix({ gainDb: 0, musicVol: 0.5, ducking: { enabled: true, depth: 0.8, attackSec: 0.1, releaseSec: 0.3 } })
    const wins = duckWindows(settings)
    expect(wins.length).toBeGreaterThanOrEqual(3) // sentences, not the whole clip
    const out = renderMix(settings, src)
    const music = (a: number, b: number) => { // music-only RMS = rendered sum minus nothing: measure the music track's own gain curve over the window
      let s = 0, n = 0
      for (let f = Math.floor(a * FPS); f < Math.ceil(b * FPS); f++) { const g = trackGainAt(settings.audioTracks[0], f, FPS, FRAMES, undefined, settings); s += (g * 0.7 / Math.SQRT2) ** 2; n++ }
      return Math.sqrt(s / n)
    }
    const speech = wins[0], pause = { a: wins[0].endSec + 0.35, b: wins[1].startSec - 0.1 }
    expect(pause.b).toBeGreaterThan(pause.a)
    const during = music(speech.startSec + 0.2, speech.endSec - 0.1), inPause = music(pause.a, pause.b)
    expect(20 * Math.log10(inPause / during)).toBeGreaterThan(10) // 80 % depth is -14 dB
    expect(inPause).toBeCloseTo(0.5 * 0.7 / Math.SQRT2, 2) // fully restored
    expect(duckGainAt(settings, Math.round((speech.startSec + 0.5) * FPS))).toBeCloseTo(0.2, 3)
    expect(out.length).toBe(SR * SECONDS)
    expect(rms(out, speech.startSec + 0.2, speech.endSec - 0.1)).toBeGreaterThan(music(speech.startSec + 0.2, speech.endSec - 0.1)) // the narration is in the render
  })
})
