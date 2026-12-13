/**
 * Put the personalized speech on the chosen video, in the browser, with the existing free tools (mediabunny + Web Audio). The picture is copied through
 * untouched when the browser allows it (no re-encode, no quality loss); only the sound is replaced. The result is one ordinary MP4 that the premium dubbing
 * step can take like any other video.
 *
 * This is the "dub an already personalized video" path: the premium dubbing model accepts only a video and a language, so the personalized words have to be
 * IN the video before it is sent. Nothing here calls a provider or spends credits.
 */
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, getFirstEncodableAudioCodec } from 'mediabunny'

export type MuxResult = { blob: Blob; mimeType: string; audioCodec: string; durationSec: number }

export class MuxError extends Error {
  constructor(message: string) { super(message); this.name = 'MuxError' }
}

/** Decodes a WAV (or any browser-decodable audio) blob into an AudioBuffer. */
export async function decodeAudioBlob(audio: Blob): Promise<AudioBuffer> {
  const Ctx = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) throw new MuxError('This browser cannot decode audio, so the speech cannot be put on the video here.')
  const ctx = new Ctx()
  try { return await ctx.decodeAudioData(await audio.arrayBuffer()) } catch { throw new MuxError('The speech audio could not be read.') } finally { void ctx.close().catch(() => undefined) }
}

/**
 * Replaces the whole soundtrack of `video` with `audio`. When the speech is shorter than the video the rest is silent; when it is longer the video's
 * picture ends first and the tail of the speech is cut at the video length by the provider, so callers should check `speechFitsVideo` before sending.
 */
export async function replaceVideoAudio(video: Blob, audio: Blob, opts: { signal?: AbortSignal; onProgress?: (p: number) => void } = {}): Promise<MuxResult> {
  const { signal, onProgress } = opts
  if (signal?.aborted) throw new MuxError('Stopped.')
  const buffer = await decodeAudioBlob(audio)
  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS })
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const codec = await getFirstEncodableAudioCodec(output.format.getSupportedAudioCodecs().filter((c) => c === 'aac' || c === 'opus'), { numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate })
  if (!codec) throw new MuxError('This browser cannot encode audio for an MP4, so the speech cannot be put on the video here.')
  const track = await input.getPrimaryVideoTrack()
  const videoCodec = track ? await track.getCodec() : null
  const config = track ? await track.getDecoderConfig() : null
  if (!track || !videoCodec || !config) throw new MuxError('This video could not be read in the browser (its format or codec is not supported here).')
  if (!output.format.getSupportedVideoCodecs().includes(videoCodec)) throw new MuxError(`An MP4 cannot hold ${videoCodec} video, so the speech cannot be put on this video here.`)
  const videoSource = new EncodedVideoPacketSource(videoCodec)
  output.addVideoTrack(videoSource, { rotation: await track.getRotation() })
  const audioSource = new AudioBufferSource({ codec, bitrate: 128_000 })
  output.addAudioTrack(audioSource)
  await output.start()
  try {
    const sink = new EncodedPacketSink(track)
    const total = Math.max(0.001, await track.computeDuration().catch(() => buffer.duration))
    let first = true
    for await (const packet of sink.packets()) {
      if (signal?.aborted) throw new MuxError('Stopped.')
      await videoSource.add(packet, first ? { decoderConfig: config } : undefined)
      first = false
      onProgress?.(Math.min(0.95, packet.timestamp / total))
    }
    videoSource.close()
    await audioSource.add(buffer)
    audioSource.close()
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => undefined)
    if (e instanceof MuxError) throw e
    throw new MuxError(e instanceof Error ? e.message : 'The speech could not be put on the video.')
  }
  onProgress?.(1)
  const bytes = (output.target as BufferTarget).buffer
  if (!bytes || !bytes.byteLength) throw new MuxError('Putting the speech on the video produced nothing.')
  return { blob: new Blob([bytes], { type: 'video/mp4' }), mimeType: 'video/mp4', audioCodec: codec, durationSec: await track.computeDuration().catch(() => buffer.duration) }
}
