import { detectShots, type SampledFrame, type Shot } from './shots'
import { buildVideoContentIndex, type SpokenWord, type VideoContentIndex } from './videoContentIndex'
import { silentRanges } from './silences'

export interface AnalyzeOptions {
  /** seconds between sampled frames (default 0.5), at most `maxFrames` samples in all */
  intervalSec?: number
  maxFrames?: number
  signal?: AbortSignal
  onProgress?: (p: { stage: 'frames' | 'audio' | 'speech' | 'text' | 'describe'; progress: number }) => void
  /** Optional readers; each is used only when given, and the index records which ones contributed. */
  transcribe?: (url: string, signal?: AbortSignal) => Promise<SpokenWord[]>
  ocr?: (canvas: HTMLCanvasElement) => Promise<{ text: string; confidence: number } | null>
  describe?: (canvas: HTMLCanvasElement) => Promise<{ text: string; source: 'florence-2' | 'clip'; labels?: Array<{ label: string; score: number }> } | null>
}

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video')
    v.muted = true
    v.preload = 'auto'
    v.crossOrigin = 'anonymous'
    v.onloadeddata = () => resolve(v)
    v.onerror = () => reject(new Error('The video could not be opened for analysis.'))
    v.src = url
  })
}
const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = Math.min(t, Math.max(0, v.duration - 0.01)) })

/** Reads the whole video once (frames, audio levels, optional speech / on-screen text / descriptions) into a reusable index. */
export async function analyzeVideo(url: string, sourceKey: string, o: AnalyzeOptions = {}): Promise<VideoContentIndex> {
  const video = await loadVideo(url)
  const duration = video.duration
  const interval = Math.max(o.intervalSec ?? 0.5, duration / (o.maxFrames ?? 240))
  const small = document.createElement('canvas'); small.width = 64; small.height = 36
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  const frames: SampledFrame[] = []
  const times: number[] = []
  for (let t = 0; t < duration; t += interval) times.push(t)
  for (let i = 0; i < times.length; i++) {
    if (o.signal?.aborted) throw abort()
    await seek(video, times[i])
    sctx.drawImage(video, 0, 0, small.width, small.height)
    const d = sctx.getImageData(0, 0, small.width, small.height)
    frames.push({ t: times[i], width: small.width, height: small.height, data: d.data })
    o.onProgress?.({ stage: 'frames', progress: (i + 1) / times.length })
  }
  const shots: Shot[] = detectShots(frames, duration)

  // one thumbnail (and optional OCR / description) per shot, taken at its key frame
  const thumbnails: Record<number, string> = {}
  const ocr: Array<{ text: string; startSec: number; endSec: number; confidence: number }> = []
  const descriptions: Record<number, { text: string; source: 'florence-2' | 'clip'; labels?: Array<{ label: string; score: number }> }> = {}
  const full = document.createElement('canvas'); full.width = Math.min(video.videoWidth, 640); full.height = Math.round(full.width * (video.videoHeight / video.videoWidth))
  const fctx = full.getContext('2d')!
  for (const s of shots) {
    if (o.signal?.aborted) throw abort()
    await seek(video, s.keyFrameSec)
    fctx.drawImage(video, 0, 0, full.width, full.height)
    const th = document.createElement('canvas'); th.width = 160; th.height = Math.round(160 * full.height / full.width)
    th.getContext('2d')!.drawImage(full, 0, 0, th.width, th.height)
    thumbnails[s.index] = th.toDataURL('image/jpeg', 0.7)
    if (o.ocr) { const r = await o.ocr(full).catch(() => null); if (r?.text.trim()) ocr.push({ text: r.text, startSec: s.startSec, endSec: s.endSec, confidence: r.confidence }); o.onProgress?.({ stage: 'text', progress: (s.index + 1) / shots.length }) }
    if (o.describe) { const r = await o.describe(full).catch(() => null); if (r) descriptions[s.index] = r; o.onProgress?.({ stage: 'describe', progress: (s.index + 1) / shots.length }) }
  }

  // audio: where it is quiet, and (when a transcriber is given) what is said
  let hasAudio = false
  let silences: Array<{ startSec: number; endSec: number }> = []
  try {
    const Ctx = globalThis.AudioContext || (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctx) {
      const ctx = new Ctx()
      try {
        const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())
        hasAudio = buf.length > 0
        silences = silentRanges(buf.getChannelData(0), buf.sampleRate)
      } finally { ctx.close?.() }
    }
  } catch { hasAudio = false }
  o.onProgress?.({ stage: 'audio', progress: 1 })
  const words = hasAudio && o.transcribe ? await o.transcribe(url, o.signal).catch(() => undefined) : undefined
  o.onProgress?.({ stage: 'speech', progress: 1 })

  return buildVideoContentIndex({
    sourceKey, durationSec: duration, width: video.videoWidth, height: video.videoHeight, hasAudio, shots, thumbnails,
    ocr: o.ocr ? ocr : undefined, words, descriptions: o.describe ? descriptions : undefined, silences,
  })
}
