/**
 * The final soundtrack of the project as one audio file: the same tracks, the same per-frame gains (volume, fades, mute and solo, ducking,
 * the video's own sound and the final-mix limiter) that the preview and the exported video use, summed in an OfflineAudioContext.
 *
 * Two uses:
 *  - "Hear the final soundtrack" plays this file, so the listener hears the exported mix without rendering the video;
 *  - "Download the soundtrack" saves it as WAV, MP3, M4A (AAC) or FLAC at a chosen sample rate and channel count (resampling and format conversion).
 * The gain of every frame comes from `trackGainAt` / `videoGainAt` in preview/audioMix.ts, the functions the Player and the web renderer call.
 */
import { effectiveTracks, isAudible, trackGainAt, trackWindow, videoGainAt, type AudioMixSettings } from '../../preview/audioMix'
import type { PreviewAudioSelection } from '../../preview/types'
import { decodeForMix, withMixLimiter } from './mixPlan'
import { encodeWav16Multi } from '../../../../../../lib/audio/wav.js'

export type SoundtrackFormat = 'wav' | 'mp3' | 'm4a' | 'flac'
export const SOUNDTRACK_RATES = [48000, 44100, 32000, 22050, 16000, 8000] as const
export interface SoundtrackOptions { sampleRate?: number; channels?: 1 | 2 }
type MixFor = AudioMixSettings & { fps: number; durationInFrames: number; audio?: PreviewAudioSelection | null }
export interface RenderedSoundtrack { channels: Float32Array[]; sampleRate: number; durationSec: number; notes: string[]; trackCount: number }

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext

export async function renderSoundtrack(settingsIn: MixFor, videoUrl: string | null, legacyAudioUrl: string | null, o: SoundtrackOptions = {}): Promise<RenderedSoundtrack> {
  const Ctx = (globalThis as { OfflineAudioContext?: OfflineCtor }).OfflineAudioContext
  if (!Ctx) throw new Error('This browser cannot render audio here.')
  const rate = o.sampleRate && SOUNDTRACK_RATES.includes(o.sampleRate as never) ? o.sampleRate : 48000
  const notes: string[] = []
  // the same limiter plan the preview and the export attach (it is part of every frame's gain)
  const { settings } = await withMixLimiter(settingsIn, videoUrl, legacyAudioUrl)
  const fps = Math.max(1, settings.fps), frames = Math.max(1, settings.durationInFrames), durationSec = frames / fps
  const ctx = new Ctx(2, Math.max(1, Math.ceil(durationSec * rate)), rate)
  let count = 0
  const place = (decoded: { channels: Float32Array[]; sampleRate: number }, startSec: number, offsetSec: number, playSec: number, gainAt: (frame: number) => number, firstFrame: number, lastFrame: number) => {
    const buf = ctx.createBuffer(decoded.channels.length, decoded.channels[0].length, decoded.sampleRate)
    decoded.channels.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i))
    const src = ctx.createBufferSource(); src.buffer = buf
    const g = ctx.createGain(); g.gain.value = 0
    let last = NaN
    for (let f = firstFrame; f < lastFrame; f++) { const v = gainAt(f); if (v !== last) { g.gain.setValueAtTime(v, f / fps); last = v } }
    g.gain.setValueAtTime(0, lastFrame / fps)
    src.connect(g); g.connect(ctx.destination)
    src.start(startSec, Math.max(0, offsetSec), Math.max(0.001, playSec))
    count++
  }
  for (const t of effectiveTracks(settings, legacyAudioUrl)) {
    if (!isAudible(t, settings.audioSolo)) continue
    const d = await decodeForMix(t.url)
    if (!d) { notes.push(`"${t.name}" could not be read, so it is not in the soundtrack.`); continue }
    const w = trackWindow(t, fps, frames)
    const end = w.endFrame ?? frames
    const fileLeft = d.channels[0].length / d.sampleRate - t.trimStart
    place(d, w.startFrame / fps, t.trimStart, Math.min(fileLeft, (end - w.startFrame) / fps), (f) => trackGainAt(t, f, fps, frames, settings.audioSolo, { ...settings, fps, durationInFrames: frames } as AudioMixSettings), w.startFrame, end)
  }
  if (videoUrl) {
    const v = await decodeForMix(videoUrl)
    if (v) place(v, 0, 0, durationSec, (f) => videoGainAt({ ...settings, fps, durationInFrames: frames }, f), 0, frames)
  }
  const out = await ctx.startRendering()
  let channels = [new Float32Array(out.getChannelData(0)), new Float32Array(out.getChannelData(1))]
  if (o.channels === 1) { const m = new Float32Array(channels[0].length); for (let i = 0; i < m.length; i++) m[i] = (channels[0][i] + channels[1][i]) / 2; channels = [m] }
  return { channels, sampleRate: rate, durationSec, notes, trackCount: count }
}

/** Encodes rendered channels as a file of the chosen format. */
export async function encodeSoundtrack(r: RenderedSoundtrack, format: SoundtrackFormat): Promise<{ blob: Blob; extension: string; mime: string; label: string }> {
  if (format === 'wav') return { blob: encodeWav16Multi(r.channels, r.sampleRate) as Blob, extension: 'wav', mime: 'audio/wav', label: `WAV 16-bit, ${r.sampleRate} Hz, ${r.channels.length === 1 ? 'mono' : 'stereo'}` }
  const mb = await import('mediabunny')
  const spec = { mp3: { codec: 'mp3', fmt: () => new mb.Mp3OutputFormat(), ext: 'mp3', mime: 'audio/mpeg', name: 'MP3' }, m4a: { codec: 'aac', fmt: () => new mb.Mp4OutputFormat(), ext: 'm4a', mime: 'audio/mp4', name: 'M4A (AAC)' }, flac: { codec: 'flac', fmt: () => new mb.FlacOutputFormat(), ext: 'flac', mime: 'audio/flac', name: 'FLAC' } }[format]
  if (!(await mb.canEncodeAudio(spec.codec as never))) {
    if (format === 'mp3') (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()
    else if (format === 'm4a') (await import('@mediabunny/aac-encoder')).registerAacEncoder()
    else (await import('@mediabunny/flac-encoder')).registerFlacEncoder()
  }
  if (!(await mb.canEncodeAudio(spec.codec as never))) throw new Error(`This browser cannot encode ${spec.name}.`)
  const buffer = new AudioBuffer({ numberOfChannels: r.channels.length, length: r.channels[0].length, sampleRate: r.sampleRate })
  r.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i))
  const output = new mb.Output({ format: spec.fmt() as never, target: new mb.BufferTarget() })
  const source = new mb.AudioBufferSource({ codec: spec.codec as never, bitrate: 192_000 })
  output.addAudioTrack(source)
  await output.start()
  await source.add(buffer)
  source.close()
  await output.finalize()
  const bytes = (output.target as { buffer: ArrayBuffer | null }).buffer
  if (!bytes) throw new Error('The encoder produced no file.')
  return { blob: new Blob([bytes], { type: spec.mime }), extension: spec.ext, mime: spec.mime, label: `${spec.name}, ${r.sampleRate} Hz, ${r.channels.length === 1 ? 'mono' : 'stereo'}` }
}
