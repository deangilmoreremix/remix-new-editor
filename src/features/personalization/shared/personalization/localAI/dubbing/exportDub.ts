/**
 * Writes the dubbed MP4. The fast path keeps the original video stream as it is (its encoded frames are copied, not re-encoded, so there is no quality
 * loss and it takes seconds) and only encodes the new audio track: AAC in MP4, Opus in WebM. Mediabunny does the muxing in the browser.
 * It is used only when the video's codec can be carried by the output container as is. Otherwise the result says so (`ok: false`) and the caller offers the app's own
 * export instead; nothing is silently re-encoded.
 */
export interface DubExportOk { ok: true; blob: Blob; mime: string; extension: 'mp4' | 'webm'; videoCopied: true; audioCodec: string; videoCodec: string; ms: number }
export interface DubExportNo { ok: false; reason: 'no-video' | 'video-not-copyable' | 'no-encoder' | 'failed' | 'cancelled'; message: string }

export async function exportDubbedVideo(source: Blob, channels: readonly Float32Array[], sampleRate: number, o: { signal?: AbortSignal; onProgress?: (f: number) => void } = {}): Promise<DubExportOk | DubExportNo> {
  const t0 = performance.now()
  try {
    const mb = await import('mediabunny')
    const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(source) })
    const video = await input.getPrimaryVideoTrack()
    if (!video) return { ok: false, reason: 'no-video', message: 'This file has no video picture to carry the dubbed sound.' }
    const codec = video.codec
    const mp4 = new mb.Mp4OutputFormat()
    const webm = new mb.WebMOutputFormat()
    const useMp4 = !!codec && mp4.getSupportedVideoCodecs().includes(codec)
    const useWebm = !useMp4 && !!codec && webm.getSupportedVideoCodecs().includes(codec)
    if (!useMp4 && !useWebm) return { ok: false, reason: 'video-not-copyable', message: `The video uses ${codec ?? 'an unknown codec'}, which cannot be copied into an MP4 or WebM unchanged.` }
    const audioCodec = useMp4 ? 'aac' : 'opus'
    if (!(await mb.canEncodeAudio(audioCodec))) {
      if (audioCodec === 'aac') { const { registerAacEncoder } = await import('@mediabunny/aac-encoder'); registerAacEncoder() }
      if (!(await mb.canEncodeAudio(audioCodec))) return { ok: false, reason: 'no-encoder', message: `This browser cannot encode ${audioCodec.toUpperCase()} audio.` }
    }
    const n = channels[0].length
    const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: n, sampleRate })
    channels.forEach((ch, c) => buffer.copyToChannel(ch as Float32Array<ArrayBuffer>, c))
    const output = new mb.Output({ format: useMp4 ? mp4 : webm, target: new mb.BufferTarget() })
    // A silent source (no audio track: most AI-generated and screen clips) has no audio samples for the conversion to replace, so the picture packets
    // are copied by hand and the new sound is added as a fresh audio track. Same result: the video stream is not re-encoded.
    if (!(await input.getPrimaryAudioTrack())) {
      const vSource = new mb.EncodedVideoPacketSource(codec as never)
      output.addVideoTrack(vSource)
      const aSource = new mb.AudioBufferSource({ codec: audioCodec as never, bitrate: 128_000 })
      output.addAudioTrack(aSource)
      await output.start()
      const decoderConfig = await video.getDecoderConfig()
      const total = await input.computeDuration()
      const sink = new mb.EncodedPacketSink(video)
      let first = true
      for await (const packet of sink.packets()) {
        if (o.signal?.aborted) { await output.cancel?.(); return { ok: false, reason: 'cancelled', message: 'Cancelled.' } }
        await vSource.add(packet, first ? { decoderConfig: decoderConfig ?? undefined } : undefined)
        first = false
        o.onProgress?.(Math.min(0.95, total > 0 ? packet.timestamp / total : 0))
      }
      await aSource.add(buffer)
      aSource.close()
      vSource.close()
      await output.finalize()
      const buf0 = (output.target as { buffer: ArrayBuffer | null }).buffer
      if (!buf0) return { ok: false, reason: 'failed', message: 'The export produced no file.' }
      o.onProgress?.(1)
      return { ok: true, blob: new Blob([buf0], { type: useMp4 ? 'video/mp4' : 'video/webm' }), mime: useMp4 ? 'video/mp4' : 'video/webm', extension: useMp4 ? 'mp4' : 'webm', videoCopied: true, audioCodec, videoCodec: String(codec), ms: Math.round(performance.now() - t0) }
    }
    let emitted = false
    const conversion = await mb.Conversion.init({
      input, output,
      audio: {
        codec: audioCodec,
        process: (sample: { close?: () => void }) => { sample.close?.(); if (emitted) return null; emitted = true; return mb.AudioSample.fromAudioBuffer(buffer, 0) },
        processedNumberOfChannels: channels.length, processedSampleRate: sampleRate,
      },
    } as never)
    if (!conversion.isValid) return { ok: false, reason: 'failed', message: 'The browser could not build the dubbed file from this video.' }
    conversion.onProgress = (p: number) => o.onProgress?.(p)
    const abort = () => { void conversion.cancel() }
    o.signal?.addEventListener('abort', abort, { once: true })
    try { await conversion.execute() } finally { o.signal?.removeEventListener('abort', abort) }
    const buf = (output.target as { buffer: ArrayBuffer | null }).buffer
    if (!buf) return { ok: false, reason: 'failed', message: 'The export produced no file.' }
    return { ok: true, blob: new Blob([buf], { type: useMp4 ? 'video/mp4' : 'video/webm' }), mime: useMp4 ? 'video/mp4' : 'video/webm', extension: useMp4 ? 'mp4' : 'webm', videoCopied: true, audioCodec, videoCodec: String(codec), ms: Math.round(performance.now() - t0) }
  } catch (e) {
    if (o.signal?.aborted || (e as Error)?.name === 'ConversionCanceledError') return { ok: false, reason: 'cancelled', message: 'Cancelled.' }
    return { ok: false, reason: 'failed', message: (e as Error)?.message || 'The export failed.' }
  }
}
