import { trackWindow, type AudioTrack } from '../preview/audioMix'

/**
 * The speech laid out the way the video plays it. Lip sync matches the lips to an audio file from time zero, so a voiceover that starts
 * later in the video, skips the front of its file, or stops early must be handed over as it PLAYS, not as the raw file. Otherwise the
 * mouth moves to speech that is somewhere else in the preview and the export.
 */
export interface PlaybackWindow {
  /** Seconds into the video where the speech begins. */
  startSec: number
  /** Seconds of the file skipped. */
  trimSec: number
  /** Seconds played; undefined = to the end of the file (or of the video). */
  lengthSec?: number
}

/** The window the preview plays a track through (the same frame arithmetic as the mix, so the two cannot drift). */
export function windowOfTrack(track: Pick<AudioTrack, 'start' | 'trimStart' | 'length'>, fps: number, durationInFrames: number): PlaybackWindow {
  const f = Math.max(1, fps)
  // A saved track always has numbers here; a missing or invalid one means "from the beginning" rather than NaN frames.
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  const length = typeof track.length === 'number' && Number.isFinite(track.length) ? track.length : undefined
  const w = trackWindow({ start: num(track.start), trimStart: num(track.trimStart), length } as AudioTrack, f, durationInFrames)
  return {
    startSec: w.startFrame / f,
    trimSec: w.trimFrames / f,
    ...(w.endFrame !== undefined ? { lengthSec: Math.max(0, w.endFrame - w.startFrame) / f } : {}),
  }
}

/** True when the track plays its whole file from the first frame: the raw file is already what the video plays. */
export const isWholeFile = (w: PlaybackWindow): boolean => w.startSec <= 0 && w.trimSec <= 0 && w.lengthSec === undefined

/**
 * Silence for the start delay, then the file from the trim point for the length (or to its end), cut at the end of the video when that is known.
 * Returns an empty array when nothing of the speech plays inside the video.
 */
export function windowSamples(samples: Float32Array, sampleRate: number, w: PlaybackWindow, videoSec?: number | null): Float32Array {
  const startIdx = Math.max(0, Math.round(w.startSec * sampleRate))
  const trimIdx = Math.min(samples.length, Math.max(0, Math.round(w.trimSec * sampleRate)))
  const fileEnd = w.lengthSec !== undefined ? Math.min(samples.length, trimIdx + Math.max(0, Math.round(w.lengthSec * sampleRate))) : samples.length
  const piece = samples.subarray(trimIdx, fileEnd)
  const cap = videoSec != null && videoSec > 0 ? Math.round(videoSec * sampleRate) : Number.POSITIVE_INFINITY
  const room = Math.min(piece.length, cap - startIdx)
  if (room <= 0) return new Float32Array(0)
  const out = new Float32Array(startIdx + room)
  out.set(piece.subarray(0, room), startIdx)
  return out
}
