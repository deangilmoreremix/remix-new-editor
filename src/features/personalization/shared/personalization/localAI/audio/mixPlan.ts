/**
 * Browser side of the mix tools: decodes a track or the video's own sound with an OfflineAudioContext, measures a track's loudness,
 * and builds the final-mix limiter plan that the preview and the export both apply. Everything stays on this device.
 */
import { effectiveTracks, type AudioMixSettings, type AudioTrack, type MixLimiterPlan, type TrackLoudness } from '../../preview/audioMix'
import { toPlayablePreviewMediaUrl } from '../../preview/remoteMedia'
import { measureLoudness, type LoudnessReading } from './loudness'
import { planMixLimiter, type DecodedChannelSet, type LimiterResult } from './mixLimiter'

const RATE = 48000
const MAX_SECONDS = 15 * 60
const cache = new Map<string, Promise<DecodedChannelSet | null>>()

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext

/** Decodes any browser-playable audio (or a video's soundtrack) to 48 kHz float channels. null when there is nothing to decode. */
export function decodeForMix(url: string): Promise<DecodedChannelSet | null> {
  const hit = cache.get(url)
  if (hit) return hit
  const p = (async () => {
    const Ctx = (globalThis as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor }).OfflineAudioContext
      ?? (globalThis as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext
    if (!Ctx) return null
    const res = await fetch(toPlayablePreviewMediaUrl(url))
    if (!res.ok) return null
    const bytes = await res.arrayBuffer()
    const buf = await new Ctx(2, RATE, RATE).decodeAudioData(bytes) // resampled to 48 kHz by the browser
    if (buf.duration > MAX_SECONDS) return null
    const channels: Float32Array[] = []
    for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) channels.push(new Float32Array(buf.getChannelData(c)))
    return { channels, sampleRate: buf.sampleRate }
  })().catch(() => null)
  cache.set(url, p)
  // A failed decode must not stick: allow a later retry.
  void p.then((v) => { if (!v) cache.delete(url) })
  return p
}

/**
 * Loudness as the listener gets it: the export is stereo, so a mono clip is played to both sides, which BS.1770 counts as two
 * channels (+3 LU over the same samples measured as a single channel).
 */
export function measureAsDelivered(audio: DecodedChannelSet): LoudnessReading {
  const ch = audio.channels.length === 1 ? [audio.channels[0], audio.channels[0]] : audio.channels
  return measureLoudness(ch, audio.sampleRate)
}

export function toTrackLoudness(r: LoudnessReading): TrackLoudness {
  const f = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : -120)
  return {
    lufs: f(r.integratedLufs), truePeakDb: f(r.truePeakDb), samplePeakDb: f(r.samplePeakDb), clippedSamples: r.clippedSamples,
    silenceRatio: Math.round(r.silenceRatio * 1000) / 1000,
    activity: r.activity.slice(0, 400).map((a) => ({ startSec: Math.round(a.startSec * 100) / 100, endSec: Math.round(a.endSec * 100) / 100 })),
  }
}

/** Measures one track's file (before any gain). null when it cannot be decoded. */
export async function measureTrackLoudness(url: string): Promise<TrackLoudness | null> {
  const audio = await decodeForMix(url)
  if (!audio) return null
  return toTrackLoudness(measureAsDelivered(audio))
}

type MixFor = AudioMixSettings & { fps: number; durationInFrames: number; audio?: import('../../preview/types').PreviewAudioSelection | null }
export type MixPlanResult = LimiterResult & { notes: string[]; tracks: AudioTrack[] }

/**
 * The limiter plan for the mix as it will play, with every voiceover measured (so music ducking follows the pauses between
 * sentences). Returns null when no audio could be read (the mix is then unchanged, never silenced). `videoUrl` adds the footage's
 * own sound to the sum when it is audible.
 */
export async function buildMixLimiterPlan(settings: MixFor, videoUrl?: string | null, legacyAudioUrl?: string | null): Promise<MixPlanResult | null> {
  const tracks = effectiveTracks(settings, legacyAudioUrl)
  const notes: string[] = []
  const decoded: Array<{ track: AudioTrack; audio: DecodedChannelSet }> = []
  for (const original of tracks) {
    const audio = await decodeForMix(original.url)
    if (!audio) { notes.push(`Could not read "${original.name}" for the limiter.`); continue }
    const track = original.kind === 'voiceover' && !original.loudness ? { ...original, loudness: toTrackLoudness(measureAsDelivered(audio)) } : original
    decoded.push({ track, audio })
  }
  let video: DecodedChannelSet | null = null
  const videoAudible = (settings.videoVolume ?? 1) > 0 && settings.videoMuted !== true && (!settings.audioSolo || settings.audioSolo === 'video')
  if (videoAudible && videoUrl) {
    video = await decodeForMix(videoUrl)
    if (!video) notes.push("The video's own sound could not be read for the limiter.")
  }
  if (!decoded.length && !video) return null
  const enriched = decoded.map((d) => d.track)
  const r = planMixLimiter({ ...settings, audioTracks: enriched }, { tracks: decoded, video: video ?? undefined })
  return { ...r, notes, tracks: enriched }
}

/**
 * Settings ready to play or render: voiceovers measured, and the limiter plan attached when the mix would pass the ceiling.
 * Never throws; on any failure the settings come back unchanged.
 */
export async function withMixLimiter<S extends MixFor>(settings: S, videoUrl?: string | null, legacyAudioUrl?: string | null): Promise<{ settings: S; result: MixPlanResult | null }> {
  const result = await buildMixLimiterPlan(settings, videoUrl, legacyAudioUrl).catch(() => null)
  if (!result) return { settings, result }
  const out: S = { ...settings }
  if (settings.audioTracks?.length) out.audioTracks = result.tracks
  if (result.limitedFrames) out.mixLimiter = result.plan as MixLimiterPlan
  return { settings: out, result }
}
