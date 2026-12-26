/**
 * Pure helpers behind the cut-list timeline strip: waveform peaks from decoded audio, and edits to the `videoSegments` list
 * (split, move an edge, move a piece). No React and no network, so the strip, the tests and the saved data agree.
 */
import { MAX_VIDEO_SEGMENTS, MIN_SEGMENT_SECONDS, type VideoSegment } from './videoTiming'

const round2 = (n: number) => Math.round(n * 100) / 100

/** `buckets` peak values (0..1, loudest sample per bucket across all channels), normalised so the loudest bucket is 1. */
export function waveformPeaks(channels: ArrayLike<number>[], buckets: number): number[] {
  const n = Math.max(1, Math.floor(buckets))
  const peaks = new Array<number>(n).fill(0)
  const len = channels.length ? Math.min(...channels.map((c) => c.length)) : 0
  if (len === 0) return peaks
  const per = len / n
  for (const ch of channels) {
    for (let b = 0; b < n; b++) {
      const from = Math.floor(b * per)
      const to = Math.max(from + 1, Math.min(len, Math.floor((b + 1) * per)))
      // Sample at most ~256 points per bucket: enough for a drawn peak and cheap on long clips.
      const step = Math.max(1, Math.floor((to - from) / 256))
      let m = peaks[b]
      for (let i = from; i < to; i += step) { const v = Math.abs(ch[i]); if (v > m) m = v }
      peaks[b] = m
    }
  }
  const top = Math.max(...peaks)
  return top > 0 ? peaks.map((p) => round2(p / top)) : peaks
}

/** Split the piece that contains source time `t` in two at `t`. With no pieces, the whole clip (0..total) is split. Null when `t` is too close to an edge. */
export function splitSegmentsAt(segments: VideoSegment[], t: number, total: number): VideoSegment[] | null {
  if (segments.length >= MAX_VIDEO_SEGMENTS) return null
  const base: VideoSegment[] = segments.length ? segments : [{ start: 0, end: round2(total) }]
  const i = base.findIndex((s) => t > s.start + MIN_SEGMENT_SECONDS && t < s.end - MIN_SEGMENT_SECONDS)
  if (i < 0) return null
  const at = round2(t)
  return [...base.slice(0, i), { ...base[i], end: at }, { ...base[i], start: at }, ...base.slice(i + 1)]
}

/** Move one edge of piece `i` to source time `t`, keeping the piece at least the minimum length and inside 0..total. */
export function moveSegmentEdge(segments: VideoSegment[], i: number, edge: 'start' | 'end', t: number, total: number): VideoSegment[] {
  return segments.map((s, j) => {
    if (j !== i) return s
    if (edge === 'start') return { ...s, start: round2(Math.max(0, Math.min(t, s.end - MIN_SEGMENT_SECONDS))) }
    return { ...s, end: round2(Math.min(total, Math.max(t, s.start + MIN_SEGMENT_SECONDS))) }
  })
}

/** Slide piece `i` along the source by `delta` seconds, keeping its length and staying inside 0..total. */
export function moveSegmentBy(segments: VideoSegment[], i: number, delta: number, total: number): VideoSegment[] {
  return segments.map((s, j) => {
    if (j !== i) return s
    const len = s.end - s.start
    const start = Math.max(0, Math.min(total - len, s.start + delta))
    return { ...s, start: round2(start), end: round2(start + len) }
  })
}

/** Largest file the strip will decode for a waveform (bytes): decoding holds the whole clip's audio in memory. */
export const MAX_WAVEFORM_BYTES = 80 * 1024 * 1024

/**
 * Decode the audio of `url` in the browser (WebAudio) into peaks. Reads the file the page already plays (a blob from this tab,
 * or the same address the video uses); nothing is sent anywhere. Null when the clip has no audio, is too big, is not readable
 * from this page, or the browser cannot decode it.
 */
export async function decodeWaveform(url: string, buckets: number, signal?: { aborted: boolean }): Promise<number[] | null> {
  try {
    if (typeof window === 'undefined') return null
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    const res = await fetch(url)
    if (!res.ok) return null
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_WAVEFORM_BYTES) return null
    const buf = await res.arrayBuffer()
    if (signal?.aborted || buf.byteLength > MAX_WAVEFORM_BYTES) return null
    const ctx = new Ctor()
    try {
      const audio = await ctx.decodeAudioData(buf)
      if (signal?.aborted) return null
      const chans: Float32Array[] = []
      for (let c = 0; c < audio.numberOfChannels; c++) chans.push(audio.getChannelData(c))
      return waveformPeaks(chans, buckets)
    } finally {
      void ctx.close?.()
    }
  } catch {
    return null
  }
}
