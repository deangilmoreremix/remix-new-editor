import type { ProbeResult } from './speechQa'

/**
 * Reads the finished file back (Mediabunny) and reports what it really contains: which streams, which codecs, how long.
 * Returns null when the file cannot be read at all, which the quality check treats as a failed export.
 */
export async function probeExport(blob: Blob): Promise<ProbeResult | null> {
  try {
    const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny')
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) })
    const video = await input.getPrimaryVideoTrack()
    const audio = await input.getPrimaryAudioTrack()
    const durationSec = await input.computeDuration()
    const videoDurationSec = video ? await video.computeDuration() : undefined
    const audioDurationSec = audio ? await audio.computeDuration() : undefined
    return {
      hasVideo: !!video,
      hasAudio: !!audio,
      durationSec,
      videoDurationSec,
      audioDurationSec,
      videoCodec: video?.codec ?? undefined,
      audioCodec: audio?.codec ?? undefined,
    }
  } catch {
    return null
  }
}
