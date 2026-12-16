/**
 * REN-031: the narration on its own as a WAV, placed exactly where the preview and the render place it. Placement and gain come from the same
 * functions the player and the exporter read (`trackWindow`, `trackGainAt` in preview/audioMix.ts); this file only adds the samples together.
 * Pure (samples in, WAV bytes out) so the placement can be tested; `renderNarrationWav` is the browser wrapper that decodes the tracks.
 */
import { trackGainAt, trackWindow, type AudioMixSettings, type AudioTrack } from '../../preview/audioMix'
import type { DecodedChannelSet } from './mixLimiter'

export interface NarrationSettings extends AudioMixSettings { fps: number; durationInFrames: number }
export const NARRATION_RATE = 48000

export function mixNarration(tracks: Array<{ track: AudioTrack; audio: DecodedChannelSet }>, s: NarrationSettings, rate = NARRATION_RATE): { left: Float32Array; right: Float32Array } {
  const fps = Math.max(1, s.fps)
  const total = Math.max(1, Math.round((s.durationInFrames / fps) * rate))
  const left = new Float32Array(total), right = new Float32Array(total)
  for (const { track, audio } of tracks) {
    if (track.kind !== 'voiceover') continue
    const w = trackWindow(track, fps, s.durationInFrames)
    const startSample = Math.round((w.startFrame / fps) * rate)
    const trimSample = Math.round(track.trimStart * audio.sampleRate)
    const L = audio.channels[0], R = audio.channels[1] ?? audio.channels[0]
    const endSample = w.endFrame !== undefined ? Math.round((w.endFrame / fps) * rate) : total
    for (let i = startSample; i < Math.min(total, endSample); i++) {
      const src = trimSample + Math.round(((i - startSample) / rate) * audio.sampleRate)
      if (src >= L.length) break
      const g = trackGainAt(track, Math.floor((i / rate) * fps), fps, s.durationInFrames, s.audioSolo, s)
      if (g === 0) continue
      left[i] += L[src] * g; right[i] += R[src] * g
    }
  }
  return { left, right }
}

/** 16-bit PCM stereo WAV. */
export function encodeWav16(left: Float32Array, right: Float32Array, rate = NARRATION_RATE): Blob {
  const n = left.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf)
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true)
  const clip = (x: number) => Math.max(-1, Math.min(1, x))
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.round(clip(left[i]) * 32767), true); v.setInt16(46 + i * 4, Math.round(clip(right[i]) * 32767), true) }
  return new Blob([buf], { type: 'audio/wav' })
}

export async function renderNarrationWav(s: NarrationSettings & { audioTracks?: AudioTrack[] }): Promise<{ blob: Blob; tracks: number } | { error: string }> {
  const { decodeForMix } = await import('./mixPlan')
  const voice = (s.audioTracks ?? []).filter((t) => t.kind === 'voiceover' && !t.muted)
  if (!voice.length) return { error: 'There is no narration on this video yet.' }
  const decoded = await Promise.all(voice.map(async (track) => ({ track, audio: await decodeForMix(track.url) })))
  const ok = decoded.filter((d): d is { track: AudioTrack; audio: DecodedChannelSet } => !!d.audio)
  if (!ok.length) return { error: 'The narration could not be read back from this browser.' }
  const { left, right } = mixNarration(ok, s)
  return { blob: encodeWav16(left, right), tracks: ok.length }
}
