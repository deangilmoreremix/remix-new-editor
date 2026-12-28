import { describe, expect, it } from 'vitest'
import { duckingFromLegacy, effectiveDucking, newAudioTrack, trackGainAt, type AudioMixSettings } from '../preview/audioMix'
import { normalizePreviewSettings } from '../preview/presets'

// One ducking control with two saved forms: a project saved with the simple `audioDuck` must sound the same as the same values saved as `ducking`.
const FPS = 30, DUR = 300
const music = newAudioTrack({ id: 'm', url: 'm.mp3', name: 'Music', kind: 'music', volume: 0.8 })
const voice = newAudioTrack({ id: 'v', url: 'v.wav', name: 'Narration', kind: 'voiceover', start: 2, length: 3 })
// the same voiceover without a set length: only the file's own length (read from the waveform) says where it ends
const voiceByFile = newAudioTrack({ id: 'v', url: 'v.wav', name: 'Narration', kind: 'voiceover', start: 2, fileDuration: 3 })
const mix = (extra: Partial<AudioMixSettings>) => ({ audioTracks: [music, voice], fps: FPS, durationInFrames: DUR, ...extra }) as AudioMixSettings & { audioTracks: typeof music[] }
const curve = (m: ReturnType<typeof mix>) => Array.from({ length: DUR }, (_, f) => trackGainAt(music, f, FPS, DUR, undefined, m))

describe('the old simple ducking setting and the measured one are one setting', () => {
  it('maps level to depth, attack and release one to one', () => {
    expect(duckingFromLegacy({ enabled: true, level: 0.3, attack: 0.3, release: 0.6 })).toEqual({ enabled: true, depth: 0.7, attackSec: 0.3, releaseSec: 0.6 })
    expect(duckingFromLegacy({ enabled: true })).toEqual({ enabled: true, depth: 0.7, attackSec: 0.3, releaseSec: 0.6 }) // the old defaults
    expect(duckingFromLegacy({ enabled: false, level: 0.1 })).toBeUndefined()
    expect(duckingFromLegacy(undefined)).toBeUndefined()
  })
  it('the migrated setting gives the same music level at every frame as the old one (preview and export both read trackGainAt)', () => {
    for (const legacy of [{ enabled: true, level: 0.3, attack: 0.3, release: 0.6 }, { enabled: true, level: 0.5, attack: 0.5, release: 1 }, { enabled: true, level: 0.1, attack: 0, release: 0.2 }]) {
      const before = curve(mix({ audioDuck: legacy }))
      const after = curve(mix({ ducking: duckingFromLegacy(legacy) }))
      let worst = 0
      before.forEach((g, i) => { worst = Math.max(worst, Math.abs(g - after[i])) })
      expect(worst, JSON.stringify(legacy)).toBeLessThan(0.035) // ramps are whole frames in one and seconds in the other: within 3.5 % of full scale
      expect(after[90]).toBeCloseTo(music.volume * legacy.level, 2) // inside the voiceover (2 s .. 5 s): lowered to the same level
      expect(after[0]).toBeCloseTo(music.volume, 5) // before it: music volume untouched
      expect(after[200]).toBeCloseTo(music.volume, 5) // after the release: back to the music volume
    }
  })
  it('a voiceover whose length is only the file length is ducked under the same way as before (the migrated setting must not stop ducking it)', () => {
    const legacy = { enabled: true, level: 0.3, attack: 0.3, release: 0.6 }
    const m = (extra: Partial<AudioMixSettings>) => ({ audioTracks: [music, voiceByFile], fps: FPS, durationInFrames: DUR, ...extra }) as AudioMixSettings & { audioTracks: typeof music[] }
    const c = (x: ReturnType<typeof m>) => Array.from({ length: DUR }, (_, f) => trackGainAt(music, f, FPS, DUR, undefined, x))
    const before = c(m({ audioDuck: legacy })), after = c(m({ ducking: duckingFromLegacy(legacy) }))
    expect(before[90]).toBeCloseTo(0.24, 2)
    before.forEach((g, i) => expect(Math.abs(g - after[i])).toBeLessThan(0.035))
  })
  it('narration is never ducked and the music volume is not changed by ducking being off', () => {
    const m = mix({ ducking: { enabled: true, depth: 0.7 } })
    expect(trackGainAt(voice, 90, FPS, DUR, undefined, m)).toBeCloseTo(voice.volume, 5)
    expect(trackGainAt(music, 90, FPS, DUR, undefined, mix({}))).toBeCloseTo(music.volume, 5)
  })
  it('effectiveDucking: the measured setting wins when on, an old one is read as the same, off is off', () => {
    expect(effectiveDucking({ audioDuck: { enabled: true, level: 0.4 } })).toMatchObject({ enabled: true, depth: 0.6 })
    expect(effectiveDucking({ ducking: { enabled: true, depth: 0.5 }, audioDuck: { enabled: true, level: 0.1 } })).toMatchObject({ depth: 0.5 })
    expect(effectiveDucking({ ducking: { enabled: false } })?.enabled).toBe(false)
    expect(effectiveDucking({})).toBeUndefined()
  })
  it('both old fields still load from a saved project, unchanged', () => {
    const saved = normalizePreviewSettings({ audioTracks: [music, voice], audioDuck: { enabled: true, level: 0.4, attack: 0.5, release: 1 }, ducking: { enabled: true, depth: 0.6 } } as never) as unknown as { audioDuck?: unknown; ducking?: unknown }
    expect(saved.audioDuck).toEqual({ enabled: true, level: 0.4, attack: 0.5, release: 1 })
    expect(saved.ducking).toMatchObject({ enabled: true, depth: 0.6 })
    const onlyOld = normalizePreviewSettings({ audioTracks: [music, voice], audioDuck: { enabled: true, level: 0.4 } } as never) as unknown as { audioDuck?: unknown; ducking?: unknown }
    expect(onlyOld.audioDuck).toMatchObject({ enabled: true, level: 0.4 }); expect(onlyOld.ducking).toBeUndefined()
  })
})
