import type { ProbeResult } from './speechQa'
import { audioLevels, frameBrightness, type FrameStat } from './mediaStats'

/** Longest stretch of audio decoded for the level check (seconds); the file is still probed in full for its length. */
const MAX_AUDIO_SECONDS = 180

/**
 * Reads the finished file back (Mediabunny) and reports what it really contains: the container, which streams, which codecs, how long,
 * the brightness of the first, middle and last frames, and the level of the decoded audio. Returns null when the file cannot be read at
 * all, which the quality check treats as a failed export. Parts that cannot be decoded in this browser are left out (and reported as
 * "not checked"), never filled in.
 */
export async function probeExport(blob: Blob): Promise<ProbeResult | null> {
  try {
    const { ALL_FORMATS, BlobSource, Input, CanvasSink, AudioBufferSink } = await import('mediabunny')
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) })
    const video = await input.getPrimaryVideoTrack()
    const audio = await input.getPrimaryAudioTrack()
    const durationSec = await input.computeDuration()
    const videoDurationSec = video ? await video.computeDuration() : undefined
    const audioDurationSec = audio ? await audio.computeDuration() : undefined
    const result: ProbeResult = {
      hasVideo: !!video,
      hasAudio: !!audio,
      durationSec,
      videoDurationSec,
      audioDurationSec,
      videoCodec: video?.codec ?? undefined,
      audioCodec: audio?.codec ?? undefined,
      container: await input.getFormat().then((f) => f?.name).catch(() => undefined),
    }
    if (video && videoDurationSec && videoDurationSec > 0) {
      try {
        const first = await video.getFirstTimestamp()
        const sink = new CanvasSink(video, { width: 96, height: Math.max(2, Math.round(96 * ((video.displayHeight || 9) / (video.displayWidth || 16)))), fit: 'fill' })
        const marks: Array<[FrameStat['label'], number]> = [['start', first + 0.02], ['middle', first + videoDurationSec / 2], ['end', Math.max(first, first + videoDurationSec - 0.12)]]
        const frames: FrameStat[] = []
        for (const [label, at] of marks) {
          const wrapped = await sink.getCanvas(at)
          if (!wrapped) continue
          const c = wrapped.canvas
          const ctx = (c as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D | null
          if (!ctx) continue
          const px = ctx.getImageData(0, 0, c.width, c.height).data
          frames.push({ atSec: wrapped.timestamp, label, ...frameBrightness(px) })
        }
        if (frames.length) result.frames = frames
      } catch (e) { console.warn('[export-qa] frames could not be decoded:', e instanceof Error ? e.message : e) /* reported as not checked */ }
    }
    if (audio && audioDurationSec && audioDurationSec > 0) {
      try {
        const sink = new AudioBufferSink(audio)
        const chunks: Float32Array[] = []
        let rate = 0
        for await (const { buffer } of sink.buffers(0, Math.min(audioDurationSec, MAX_AUDIO_SECONDS))) {
          rate = buffer.sampleRate
          // the loudest channel per chunk: a file with one dead channel is still audible; mixing would hide clipping
          const ch = buffer.numberOfChannels
          if (ch === 1) chunks.push(buffer.getChannelData(0).slice())
          else {
            const mix = new Float32Array(buffer.length)
            for (let c = 0; c < ch; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < mix.length; i++) if (Math.abs(d[i]) > Math.abs(mix[i])) mix[i] = d[i] }
            chunks.push(mix)
          }
        }
        if (chunks.length && rate) result.audioLevels = audioLevels(chunks, rate)
      } catch (e) { console.warn('[export-qa] sound could not be decoded:', e instanceof Error ? e.message : e) /* reported as not checked */ }
    }
    return result
  } catch {
    return null
  }
}
