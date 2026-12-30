/**
 * Audio mix: several tracks (music, voiceover) over the video's own sound.
 *
 * Everything here is pure and works in frames, so the live Player and the browser export compute exactly the same gain for
 * every frame. A track starts `start` seconds into the video, skips its first `trimStart` seconds, may be cut short with
 * `length`, and fades in and out. Mute and solo decide what is audible; the video's own sound is a channel of the mix too.
 */
import type { PreviewAudioSelection } from './types'

export type AudioTrackKind = 'music' | 'voiceover'

export interface AudioTrack {
  id: string
  url: string
  name: string
  kind: AudioTrackKind
  /** 0..1 */
  volume: number
  /** Seconds. */
  fadeIn: number
  fadeOut: number
  /** Seconds into the video where the track begins to play. */
  start: number
  /** Seconds of the file to skip. */
  trimStart: number
  /** Seconds to play; undefined = until the file or the video ends. */
  length?: number
  muted: boolean
  /** Repeat the (trimmed) file until the track's window ends. Needs the window to end: `length`, else the end of the video. */
  loop?: boolean
  /** Volume points, `t` seconds from where the track starts playing, `v` 0..1 as a multiple of `volume`; linear between points. */
  volumeKeys?: VolumeKey[]
  /** Length of the whole file in seconds, once known (the panel reads it from the waveform). Lets ducking end with the voiceover. */
  fileDuration?: number
  /**
   * Track level in dB on top of `volume`, -24..+24 (default 0). "Narration level" in the panel; the normalizer sets it so the
   * clip lands on -16 LUFS. `volume` stays 0..1 (a fader), this one can lift a quiet recording above 1.0 gain.
   */
  gainDb?: number
  /** Set when "Reduce background noise" replaced `url` with a cleaned copy; the file it came from, so the person can go back. */
  originalUrl?: string
  denoised?: boolean
  /**
   * Sound shaping (guided/TrackFx.tsx, lib/audio/trackFx.js): the settings that were rendered into `url`, and the file they were applied to.
   * `url` is the shaped copy, so the preview and the export play the same sound; `fxBaseUrl` lets the person change or undo the shaping.
   */
  fx?: Record<string, unknown>
  fxBaseUrl?: string
  /** What the shaping did, in words (kept with the track so the panel can show it again). */
  fxNotes?: string[]
  /** What the last measurement of this clip found (see localAI/audio/loudness.ts). Measured on the whole file, before `gainDb`. */
  loudness?: TrackLoudness
  /** For a Smart Speech voiceover: the script and word timing it was voiced from, so captions and visual cues can follow the speech. */
  speech?: SpeechTrackInfo
}

export interface TrackLoudness {
  /** Integrated loudness (LUFS) of the file before any gain; -120 for silence. */
  lufs: number
  /** Highest inter-sample peak (dBTP) of the file before any gain. */
  truePeakDb: number
  samplePeakDb: number
  clippedSamples: number
  /** 0..1 */
  silenceRatio: number
  /** Where sound is present, seconds from the start of the FILE. */
  activity: Array<{ startSec: number; endSec: number }>
}

export type SpeechTimingSource = 'native' | 'forced' | 'transcribed' | 'estimated'
export interface SpeechTrackInfo {
  language: string
  script: string
  source: SpeechTimingSource
  /** false for estimated timing: it must never be used as precise synchronisation. */
  verified: boolean
  confidence: number
  /** Seconds from the start of the audio file. */
  words: Array<{ word: string; startSec: number; endSec: number; /** 0..1 how sure the aligner was of this word (forced timing). */ confidence?: number; /** The person moved this word's time by hand. */ edited?: boolean }>
  /** How many words were adjusted by hand (the source label is unchanged). */
  edited?: number
  /** The person approved this timing: a new measurement of the same audio does not replace it. */
  approved?: boolean
  /** The personal details this line says (name, business, price, web address, offer, call to action) as they were when it was made. A later change to one makes the line out of date. */
  values?: { name?: string; business?: string; price?: string; url?: string; cta?: string; offer?: string; product?: string; service?: string }
  /** Speech was fitted to its slot: playback rate it was generated at, scene seconds added. */
  fit?: { rate: number; extendSec: number; note?: string }
}

export interface VolumeKey { t: number; v: number }

/** Lowers music while a voiceover plays. Computed from the voiceover's window (the file is not analysed), so it is exact in frames. */
export interface AudioDuck {
  enabled: boolean
  /** Share of the music's level that remains under the voiceover, 0..1 (default 0.3). */
  level?: number
  /** Seconds to reach the lowered level BEFORE the voiceover starts (default 0.3). */
  attack?: number
  /** Seconds to return to the full level after the voiceover ends (default 0.6). */
  release?: number
}

export const DEFAULT_DUCK: Required<Omit<AudioDuck, 'enabled'>> = { level: 0.3, attack: 0.3, release: 0.6 }

export const MAX_AUDIO_TRACKS = 6
export const MIN_TRACK_GAIN_DB = -24
export const MAX_TRACK_GAIN_DB = 24
export const dbToLinear = (db: number) => Math.pow(10, db / 20)
/** `solo` value that isolates the video's own sound. */
export const SOLO_VIDEO = 'video'

/**
 * Automatic ducking: music (and optionally the video's own sound) is lowered while narration is spoken, then restored.
 * `windows` are the spoken ranges in seconds (from the speech timing plan); without them the voiceover tracks' own windows are used.
 */
export interface DuckingSettings {
  enabled: boolean
  /** Fraction of the level removed while narration plays, 0..0.95 (default 0.7). */
  depth?: number
  /** Seconds to reach the lowered level, finishing as speech starts (default 0.15). */
  attackSec?: number
  /** Seconds to return to full level after speech ends (default 0.5). */
  releaseSec?: number
  windows?: Array<{ startSec: number; endSec: number }>
  /** Also lower the video's own sound. */
  includeVideoSound?: boolean
}

/**
 * Runtime plan of the final-mix safety limiter: a gain (0..1) per composition frame, applied to every channel so the sum of
 * narration, music and the video's own sound stays under the ceiling. Computed from the decoded audio just before preview or
 * export (localAI/audio/mixLimiter.ts); never saved with the project.
 */
export interface MixLimiterPlan {
  fps: number
  gains: number[]
  ceilingDb: number
}

export interface AudioMixSettings {
  mixLimiter?: MixLimiterPlan
  ducking?: DuckingSettings
  audioTracks?: AudioTrack[]
  /** The video's own sound, 0..1 (default 1). */
  videoVolume?: number
  videoMuted?: boolean
  /** Seconds to fade the video's own sound in at the start and out at the end. */
  videoFadeIn?: number
  videoFadeOut?: number
  /** A track id or SOLO_VIDEO. Only that channel is audible. */
  audioSolo?: string
  /** Music ducks under voiceover tracks when enabled. */
  audioDuck?: AudioDuck
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

export function newAudioTrack(patch: Pick<AudioTrack, 'url' | 'name' | 'kind'> & Partial<AudioTrack>): AudioTrack {
  return {
    id: patch.id ?? `audio_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    url: patch.url,
    name: patch.name,
    kind: patch.kind,
    // Voiceover sits on top, music sits under it.
    volume: patch.volume ?? (patch.kind === 'music' ? 0.5 : 1),
    fadeIn: patch.fadeIn ?? 0,
    fadeOut: patch.fadeOut ?? 0,
    start: patch.start ?? 0,
    trimStart: patch.trimStart ?? 0,
    length: patch.length,
    muted: patch.muted ?? false,
    ...(patch.gainDb ? { gainDb: clamp(patch.gainDb, MIN_TRACK_GAIN_DB, MAX_TRACK_GAIN_DB) } : {}),
    ...(patch.loudness ? { loudness: patch.loudness } : {}),
    ...(patch.speech ? { speech: patch.speech } : {}),
    ...(patch.denoised && patch.originalUrl ? { denoised: true, originalUrl: patch.originalUrl } : {}),
    ...(patch.loop ? { loop: true } : {}),
    ...(patch.volumeKeys?.length ? { volumeKeys: patch.volumeKeys } : {}),
    ...(patch.fileDuration !== undefined ? { fileDuration: patch.fileDuration } : {}),
  }
}

const SOURCES: readonly SpeechTimingSource[] = ['native', 'forced', 'transcribed', 'estimated']
/** Reads saved speech info defensively (bounded sizes; estimated timing can never come back as verified). */
export function normalizeSpeechInfo(raw: unknown): SpeechTrackInfo | undefined {
  if (!isRecord(raw)) return undefined
  const source = SOURCES.find((s) => s === raw.source)
  if (!source || !Array.isArray(raw.words)) return undefined
  const words = raw.words.filter(isRecord).map((w) => ({ word: String(w.word ?? '').slice(0, 80), startSec: w.startSec, endSec: w.endSec, ...(finite(w.confidence) ? { confidence: clamp(w.confidence, 0, 1) } : {}), ...(w.edited === true ? { edited: true as const } : {}) }))
    .filter((w): w is SpeechTrackInfo['words'][number] => !!w.word && finite(w.startSec) && finite(w.endSec) && w.endSec >= w.startSec && w.startSec >= 0).slice(0, 1500)
  if (!words.length) return undefined
  const fit = isRecord(raw.fit) && finite(raw.fit.rate) && finite(raw.fit.extendSec)
    ? { rate: clamp(raw.fit.rate, 0.25, 4), extendSec: clamp(raw.fit.extendSec, 0, 600), ...(text(raw.fit.note) ? { note: text(raw.fit.note)!.slice(0, 300) } : {}) } : undefined
  return { language: text(raw.language)?.slice(0, 12) ?? 'en', script: String(raw.script ?? '').slice(0, 2000), source, verified: source !== 'estimated' && raw.verified === true, confidence: finite(raw.confidence) ? clamp(raw.confidence, 0, 1) : 0, words, ...(words.some((w) => w.edited) ? { edited: words.filter((w) => w.edited).length } : {}), ...(raw.approved === true ? { approved: true as const } : {}), ...(fit ? { fit } : {}) }
}

export function normalizeTrackLoudness(raw: unknown): TrackLoudness | undefined {
  if (!isRecord(raw) || !finite(raw.lufs) || !finite(raw.truePeakDb)) return undefined
  const activity = Array.isArray(raw.activity)
    ? raw.activity.filter(isRecord).map((a) => ({ startSec: a.startSec, endSec: a.endSec }))
      .filter((a): a is { startSec: number; endSec: number } => finite(a.startSec) && finite(a.endSec) && a.endSec > a.startSec && a.startSec >= 0).slice(0, 400)
    : []
  return {
    lufs: clamp(raw.lufs, -120, 20), truePeakDb: clamp(raw.truePeakDb, -120, 20), samplePeakDb: finite(raw.samplePeakDb) ? clamp(raw.samplePeakDb, -120, 20) : clamp(raw.truePeakDb, -120, 20),
    clippedSamples: finite(raw.clippedSamples) ? Math.max(0, Math.round(raw.clippedSamples)) : 0,
    silenceRatio: finite(raw.silenceRatio) ? clamp(raw.silenceRatio, 0, 1) : 0, activity,
  }
}

/** Reads one saved track defensively. Session-only (blob:/data:) URLs are dropped because they die on reload. */
export function normalizeAudioTrack(raw: unknown): AudioTrack | null {
  if (!isRecord(raw)) return null
  const url = text(raw.url)
  const id = text(raw.id)
  if (!url || !id || /^(blob:|data:)/i.test(url)) return null
  const track: AudioTrack = {
    id,
    url,
    name: text(raw.name) ?? 'Audio',
    kind: raw.kind === 'voiceover' ? 'voiceover' : 'music',
    volume: finite(raw.volume) ? clamp(raw.volume, 0, 1) : 1,
    fadeIn: finite(raw.fadeIn) ? clamp(raw.fadeIn, 0, 30) : 0,
    fadeOut: finite(raw.fadeOut) ? clamp(raw.fadeOut, 0, 30) : 0,
    start: finite(raw.start) ? clamp(raw.start, 0, 3600) : 0,
    trimStart: finite(raw.trimStart) ? clamp(raw.trimStart, 0, 3600) : 0,
    muted: raw.muted === true,
  }
  if (finite(raw.length) && raw.length > 0) track.length = clamp(raw.length, 0.1, 3600)
  if (finite(raw.gainDb) && raw.gainDb !== 0) track.gainDb = clamp(raw.gainDb, MIN_TRACK_GAIN_DB, MAX_TRACK_GAIN_DB)
  const loudness = normalizeTrackLoudness(raw.loudness)
  if (loudness) track.loudness = loudness
  const speech = normalizeSpeechInfo(raw.speech)
  if (speech) track.speech = speech
  if (raw.loop === true) track.loop = true
  const keys = normalizeVolumeKeys(raw.volumeKeys)
  if (keys) track.volumeKeys = keys
  if (finite(raw.fileDuration) && raw.fileDuration > 0) track.fileDuration = clamp(raw.fileDuration, 0.01, 36000)
  return track
}

export function normalizeVolumeKeys(raw: unknown): VolumeKey[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const keys: VolumeKey[] = []
  for (const k of raw.slice(0, 64)) {
    if (isRecord(k) && finite(k.t) && finite(k.v)) keys.push({ t: clamp(k.t, 0, 3600), v: clamp(k.v, 0, 1) })
  }
  keys.sort((a, b) => a.t - b.t)
  return keys.length ? keys : undefined
}

/**
 * One ducking control, two saved forms. Projects saved by the simple control keep `audioDuck` (music `level` that remains under the voice, `attack`, `release`);
 * the measured control writes `ducking` (`depth` removed, `attackSec`, `releaseSec`). Both lower the music with the same linear ramps around the same voiceover
 * windows, so the old fields are read as the same setting: level 0.3 is depth 0.7. The saved `audioDuck` is never rewritten until the person edits the control.
 */
export function duckingFromLegacy(d: AudioDuck | undefined): DuckingSettings | undefined {
  if (!d?.enabled) return undefined
  return {
    enabled: true,
    depth: clamp(1 - clamp(d.level ?? DEFAULT_DUCK.level, 0, 1), 0, 0.95),
    attackSec: clamp(d.attack ?? DEFAULT_DUCK.attack, 0, 5),
    releaseSec: clamp(d.release ?? DEFAULT_DUCK.release, 0, 10),
  }
}
/** The ducking the control shows: the measured setting when it is on, else the old simple one read as the same thing, else off. */
export function effectiveDucking(s: { ducking?: DuckingSettings; audioDuck?: AudioDuck }): DuckingSettings | undefined {
  return s.ducking?.enabled ? s.ducking : duckingFromLegacy(s.audioDuck) ?? s.ducking
}

/** Reads the saved ducking setting; only a deliberately enabled one is kept. */
export function normalizeAudioDuck(raw: unknown): AudioDuck | undefined {
  if (!isRecord(raw) || raw.enabled !== true) return undefined
  const out: AudioDuck = { enabled: true }
  if (finite(raw.level)) out.level = clamp(raw.level, 0, 1)
  if (finite(raw.attack)) out.attack = clamp(raw.attack, 0, 5)
  if (finite(raw.release)) out.release = clamp(raw.release, 0, 10)
  return out
}

export function normalizeAudioTracks(raw: unknown): AudioTrack[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const out: AudioTrack[] = []
  for (const item of raw) {
    const t = normalizeAudioTrack(item)
    if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t) }
    if (out.length >= MAX_AUDIO_TRACKS) break
  }
  return out.length ? out : undefined
}

export function normalizeVideoVolume(raw: unknown): number | undefined {
  return finite(raw) && raw >= 0 && raw < 1 ? clamp(raw, 0, 1) : undefined
}

/** The tracks to play: the mix's own, or the old single track (and a recast's sound) as one music track at full level. */
export function effectiveTracks(settings: AudioMixSettings & { audio?: PreviewAudioSelection | null }, legacyUrl?: string | null): AudioTrack[] {
  if (settings.audioTracks?.length) return settings.audioTracks
  const url = settings.audio?.url ?? legacyUrl ?? null
  return url ? [newAudioTrack({ id: 'legacy', url, name: settings.audio?.name ?? 'Audio', kind: 'music', volume: 1 })] : []
}

/** Is a channel audible after mute and solo? */
export function isAudible(channel: { id: string; muted: boolean }, solo?: string): boolean {
  if (solo) return channel.id === solo
  return !channel.muted
}

/** The final-mix limiter's gain at a composition frame (1 when no plan is attached). */
export function masterGainAt(settings: AudioMixSettings, frame: number): number {
  const p = settings.mixLimiter
  if (!p?.gains.length) return 1
  const g = p.gains[Math.min(p.gains.length - 1, Math.max(0, Math.round(frame)))]
  return typeof g === 'number' && g > 0 && g <= 1 ? g : 1
}

/** Gain of the video's own sound (0..1). */
export function videoGain(settings: AudioMixSettings): number {
  const volume = settings.videoVolume ?? 1
  return isAudible({ id: SOLO_VIDEO, muted: settings.videoMuted === true }, settings.audioSolo) ? clamp(volume, 0, 1) : 0
}

/** Gain of the video's own sound at a frame, including its fade-in and fade-out (0..1). */
export function videoGainAt(settings: AudioMixSettings & { fps: number; durationInFrames: number }, frame: number): number {
  const base = videoGain(settings)
  const fi = Math.max(0, settings.videoFadeIn ?? 0) * settings.fps
  const fo = Math.max(0, settings.videoFadeOut ?? 0) * settings.fps
  let g = 1
  if (fi > 0 && frame < fi) g = Math.min(g, Math.max(0, frame / fi))
  if (fo > 0 && frame > settings.durationInFrames - fo) g = Math.min(g, Math.max(0, (settings.durationInFrames - frame) / fo))
  const ducked = settings.ducking?.enabled && settings.ducking.includeVideoSound ? duckGainAt(settings, frame) : 1
  return base * g * ducked * masterGainAt(settings, frame)
}

export interface TrackWindow {
  /** First composition frame the track plays. */
  startFrame: number
  /** Frames of the FILE to skip. */
  trimFrames: number
  /** Frame (exclusive) where it stops, or undefined to run to the end. */
  endFrame: number | undefined
}

export function trackWindow(track: AudioTrack, fps: number, durationInFrames: number): TrackWindow {
  const f = Math.max(1, fps)
  const startFrame = clamp(Math.round(track.start * f), 0, Math.max(0, durationInFrames - 1))
  const end = track.length !== undefined ? startFrame + Math.max(1, Math.round(track.length * f)) : undefined
  return { startFrame, trimFrames: Math.round(track.trimStart * f), endFrame: end !== undefined ? Math.min(end, durationInFrames) : undefined }
}

/** The volume points' multiplier at `sec` seconds from the track's start (1 with no points; holds the first/last value outside them). */
export function volumeKeyGain(keys: readonly VolumeKey[] | undefined, sec: number): number {
  if (!keys?.length) return 1
  if (sec <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (sec >= last.t) return last.v
  for (let i = 1; i < keys.length; i++) {
    if (sec <= keys[i].t) {
      const a = keys[i - 1], b = keys[i]
      return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (sec - a.t)) / (b.t - a.t)
    }
  }
  return last.v
}

/** The frames a voiceover is heard: its window, ending at its length, else when its file runs out, else the end of the video. */
function voiceWindow(track: AudioTrack, fps: number, durationInFrames: number): { from: number; to: number } {
  const w = trackWindow(track, fps, durationInFrames)
  const fileEnd = track.fileDuration !== undefined ? w.startFrame + Math.max(1, Math.round((track.fileDuration - track.trimStart) * fps)) : undefined
  const ends = [w.endFrame, fileEnd, durationInFrames].filter((v): v is number => v !== undefined)
  return { from: w.startFrame, to: Math.min(...ends) }
}

/**
 * How far music is ducked at a frame, 1 = untouched. While any audible voiceover plays the music is at `level`; it reaches that
 * level over `attack` seconds before the voice starts and climbs back over `release` seconds after it ends. Voiceovers themselves
 * are never ducked.
 */
function trackDuckGainAt(mix: AudioMixSettings & { audioTracks?: AudioTrack[] }, track: AudioTrack, frame: number, fps: number, durationInFrames: number): number {
  const duck = mix.audioDuck
  if (!duck?.enabled || track.kind !== 'music') return 1
  const level = clamp(duck.level ?? DEFAULT_DUCK.level, 0, 1)
  const attack = Math.round(clamp(duck.attack ?? DEFAULT_DUCK.attack, 0, 5) * fps)
  const release = Math.round(clamp(duck.release ?? DEFAULT_DUCK.release, 0, 10) * fps)
  let depth = 0 // 0 = not ducked, 1 = fully ducked
  for (const vo of mix.audioTracks ?? []) {
    if (vo.kind !== 'voiceover' || !isAudible(vo, mix.audioSolo) || vo.volume <= 0) continue
    const { from, to } = voiceWindow(vo, fps, durationInFrames)
    let d = 0
    if (frame >= from && frame < to) d = 1
    else if (frame < from && attack > 0 && frame >= from - attack) d = (frame - (from - attack)) / attack
    else if (frame >= to && release > 0 && frame < to + release) d = 1 - (frame - to) / release
    depth = Math.max(depth, d)
  }
  return 1 - (1 - level) * clamp(depth, 0, 1)
}

/**
 * The track's gain at a composition frame: 0 outside its window, ramping in over `fadeIn` and out over `fadeOut`
 * (the end being where it stops: its length, or the end of the video), times its volume, and 0 if muted or not soloed.
 */
export function trackGainAt(track: AudioTrack, frame: number, fps: number, durationInFrames: number, solo?: string, mix?: AudioMixSettings & { audioTracks?: AudioTrack[] }): number {
  if (!isAudible(track, solo)) return 0
  const f = Math.max(1, fps)
  const w = trackWindow(track, f, durationInFrames)
  const end = w.endFrame ?? durationInFrames
  if (frame < w.startFrame || frame >= end) return 0
  const fadeInFrames = Math.round(track.fadeIn * f)
  const fadeOutFrames = Math.round(track.fadeOut * f)
  let g = 1
  if (fadeInFrames > 0) g = Math.min(g, clamp((frame - w.startFrame) / fadeInFrames, 0, 1))
  if (fadeOutFrames > 0) g = Math.min(g, clamp((end - frame) / fadeOutFrames, 0, 1))
  const keyed = track.volumeKeys?.length ? volumeKeyGain(track.volumeKeys, (frame - w.startFrame) / f) : 1
  // Two ducking settings can be present: the measured one (`ducking`, follows the real speech pauses) and the simple one (`audioDuck`); the deeper of the two applies.
  const measured = mix?.ducking?.enabled && track.kind === 'music' ? duckGainAt({ ...mix, fps: f, durationInFrames }, frame) : 1
  const simple = mix?.audioDuck?.enabled ? trackDuckGainAt(mix, track, frame, f, durationInFrames) : 1
  const ducked = Math.min(measured, simple)
  return clamp(track.volume, 0, 1) * dbToLinear(clamp(track.gainDb ?? 0, MIN_TRACK_GAIN_DB, MAX_TRACK_GAIN_DB)) * g * keyed * ducked * (mix ? masterGainAt(mix, frame) : 1)
}

/** Spoken ranges (seconds) that duck the music: the plan's windows, else the audible voiceover tracks that have a known length (set length, measured speech, or the file's own length). */
export function duckWindows(settings: AudioMixSettings & { fps: number; durationInFrames: number }): Array<{ startSec: number; endSec: number }> {
  const d = settings.ducking
  if (d?.windows?.length) return d.windows.filter((w) => finite(w.startSec) && finite(w.endSec) && w.endSec > w.startSec)
  const out: Array<{ startSec: number; endSec: number }> = []
  for (const t of settings.audioTracks ?? []) {
    if (t.kind !== 'voiceover' || !isAudible(t, settings.audioSolo)) continue
    const w = trackWindow(t, settings.fps, settings.durationInFrames)
    const startSec = w.startFrame / settings.fps
    const endSec = (w.endFrame ?? settings.durationInFrames) / settings.fps
    if (t.loudness?.activity.length) {
      // Measured speech: the music comes back up in the pauses between sentences, not only after the whole clip.
      for (const a of t.loudness.activity) {
        const s0 = startSec + a.startSec - t.trimStart, e0 = startSec + a.endSec - t.trimStart
        if (e0 > startSec && s0 < endSec) out.push({ startSec: Math.max(startSec, s0), endSec: Math.min(endSec, e0) })
      }
    } else if (w.endFrame !== undefined) out.push({ startSec, endSec })
    else if (t.fileDuration !== undefined) {
      // no set length and no measured speech: the file's own length says where it ends (what the older simple control used), never past the video
      const fileEndSec = Math.min(settings.durationInFrames / settings.fps, startSec + Math.max(1 / settings.fps, t.fileDuration - t.trimStart))
      out.push({ startSec, endSec: fileEndSec })
    }
  }
  return out
}

/**
 * Gain multiplier (0..1) from ducking at a composition frame. Ramps down over `attackSec` so the music is already low when the first
 * word starts, holds while any window is active, ramps back up over `releaseSec` after the last word. Windows combine by taking the lowest gain.
 */
/** Music gain from ducking at a frame. Two forms: `duckGainAt(settings, frame)` follows the measured speech windows (`ducking`); `duckGainAt(mix, track, frame, fps, durationInFrames)` is the simple per-track duck (`audioDuck`). */
export function duckGainAt(settings: AudioMixSettings & { fps: number; durationInFrames: number }, frame: number): number
export function duckGainAt(mix: AudioMixSettings & { audioTracks?: AudioTrack[] }, track: AudioTrack, frame: number, fps: number, durationInFrames: number): number
export function duckGainAt(a: AudioMixSettings, b: number | AudioTrack, frame?: number, fps?: number, durationInFrames?: number): number {
  if (typeof b !== 'number') return trackDuckGainAt(a, b, frame as number, fps as number, durationInFrames as number)
  return measuredDuckGainAt(a as AudioMixSettings & { fps: number; durationInFrames: number }, b)
}
function measuredDuckGainAt(settings: AudioMixSettings & { fps: number; durationInFrames: number }, frame: number): number {
  const d = settings.ducking
  if (!d?.enabled) return 1
  const depth = clamp(d.depth ?? 0.7, 0, 0.95)
  const attack = Math.max(0.001, d.attackSec ?? 0.15), release = Math.max(0.001, d.releaseSec ?? 0.5)
  const t = frame / Math.max(1, settings.fps)
  let g = 1
  for (const w of duckWindows(settings)) {
    let k = 0 // 0 = no ducking, 1 = fully ducked
    if (t >= w.startSec && t <= w.endSec) k = 1
    else if (t < w.startSec) k = clamp(1 - (w.startSec - t) / attack, 0, 1)
    else k = clamp(1 - (t - w.endSec) / release, 0, 1)
    g = Math.min(g, 1 - depth * k)
  }
  return g
}

export function normalizeDucking(raw: unknown): DuckingSettings | undefined {
  if (!isRecord(raw) || raw.enabled !== true) return undefined
  const num = (v: unknown, lo: number, hi: number) => (finite(v) ? clamp(v, lo, hi) : undefined)
  const windows = Array.isArray(raw.windows)
    ? raw.windows.filter(isRecord).map((w) => ({ startSec: w.startSec, endSec: w.endSec })).filter((w): w is { startSec: number; endSec: number } => finite(w.startSec) && finite(w.endSec) && w.endSec > w.startSec && w.startSec >= 0).slice(0, 500)
    : undefined
  return {
    enabled: true, depth: num(raw.depth, 0, 0.95), attackSec: num(raw.attackSec, 0.01, 5), releaseSec: num(raw.releaseSec, 0.01, 10),
    ...(windows?.length ? { windows } : {}), ...(raw.includeVideoSound === true ? { includeVideoSound: true } : {}),
  }
}

export function hasMixEdits(s: AudioMixSettings): boolean {
  return Boolean(s.ducking?.enabled) || s.audioDuck?.enabled === true || Boolean(s.audioTracks?.length) || (s.videoVolume !== undefined && s.videoVolume < 1) || s.videoMuted === true || Boolean(s.audioSolo)
}
