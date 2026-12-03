/**
 * Decode a media file's audio to mono Float32 at the track's own sample rate (not 16 kHz: this is the audio people will HEAR, so the
 * speech-recognition downsample used for Whisper is not reused). Browser-only; everything stays local.
 */
export interface DecodedAudio { samples: Float32Array; sampleRate: number; durationSec: number }

/** Refuse very long files up front: decoding a whole soundtrack holds it in memory (mono float32 = 4 bytes per sample). */
export const MAX_DECODE_SECONDS = 15 * 60

export async function decodeToMono(src: string, opts: { signal?: AbortSignal; maxSeconds?: number } = {}): Promise<DecodedAudio> {
  const res = await fetch(src, { signal: opts.signal })
  if (!res.ok) throw new Error(`Couldn't load the video's audio (HTTP ${res.status}).`)
  const buf = await res.arrayBuffer()
  const Ctx = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) throw new Error('This browser cannot decode audio.')
  const ctx = new Ctx()
  try {
    let audio: AudioBuffer
    try { audio = await ctx.decodeAudioData(buf) } catch { throw new Error('This video has no audio track the browser can decode.') }
    if (audio.duration > (opts.maxSeconds ?? MAX_DECODE_SECONDS)) throw new Error(`This video is ${Math.round(audio.duration / 60)} minutes long; audio replacement supports up to ${Math.round((opts.maxSeconds ?? MAX_DECODE_SECONDS) / 60)} minutes.`)
    const out = new Float32Array(audio.length)
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const ch = audio.getChannelData(c)
      for (let i = 0; i < out.length; i++) out[i] += ch[i] / audio.numberOfChannels
    }
    return { samples: out, sampleRate: audio.sampleRate, durationSec: audio.duration }
  } finally {
    void ctx.close().catch(() => undefined)
  }
}
