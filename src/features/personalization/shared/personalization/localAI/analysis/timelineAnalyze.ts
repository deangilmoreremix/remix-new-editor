import { analyzeVideoSource, type PipelineDeps, type PipelineProgress } from './analysisPipeline'
import { makeRecord, type OcrPiece, type RawAnalysis, type StoredAnalysis } from './analysisRecord'
import type { AnalysisStore } from './indexCache'
import type { Shot } from './shots'
import type { TimelineClip } from './timelineIndex'
import type { VideoContentIndex } from './videoContentIndex'

/**
 * The Timeline Editor's video analyzer. The Personalization Modal reads the video it is showing (VideoAnalyzerView); the Timeline Editor
 * has no such panel, so "From the video" / "Scene by scene" only knew the clips and the titles. This reuses the SAME reader
 * (analyzeVideoSource: scene detection in a Web Worker with WebCodecs, optional on-screen text) on the uploaded clip's file, and maps what
 * it found from the file's own time onto the timeline (trim and speed applied), so each detected scene is a scene of the sequence.
 *
 * Nothing here downloads on its own: scene detection needs no model; the text reader (Tesseract, about 7 MB) is only run when the caller
 * says the person agreed. A result is cached per file hash (IndexedDB), shared with the Personalization Modal's analyses.
 */
export interface TimelineVideoClip {
  id: string
  name?: string
  /** where the clip sits on the timeline, seconds */
  startTime: number
  /** how long it plays on the timeline, seconds */
  duration: number
  /** seconds cut from the start of the source file */
  trimStart: number
  speed?: number
}

const rateOf = (c: TimelineVideoClip) => (c.speed && c.speed > 0 ? c.speed : 1)
/** Source seconds -> timeline seconds for this clip, clamped to the part of the file that is visible. */
export const toTimeline = (c: TimelineVideoClip, srcSec: number) => c.startTime + (srcSec - c.trimStart) / rateOf(c)

/**
 * What the file's analysis looks like on the timeline: scenes cut to the visible part of the clip, times in timeline seconds, text
 * pieces mapped the same way. Pieces entirely outside the visible part are dropped, never stretched.
 */
export function mapRawToTimeline(raw: RawAnalysis, clip: TimelineVideoClip): RawAnalysis {
  const srcFrom = clip.trimStart, srcTo = clip.trimStart + clip.duration * rateOf(clip)
  const keep = (a: number, b: number) => Math.min(b, srcTo) - Math.max(a, srcFrom) > 0.05
  const clamp = (v: number) => Math.min(srcTo, Math.max(srcFrom, v))
  const tl = (v: number) => Number(toTimeline(clip, clamp(v)).toFixed(3))
  const shots: Shot[] = raw.shots.filter((s) => keep(s.startSec, s.endSec)).map((s, i) => ({ ...s, index: i, startSec: tl(s.startSec), endSec: tl(s.endSec), keyFrameSec: tl(Math.min(srcTo - 0.01, Math.max(srcFrom, s.keyFrameSec))) }))
  const ocr: OcrPiece[] | null = raw.ocr ? raw.ocr.filter((o) => keep(o.startSec, o.endSec)).map((o) => ({ ...o, startSec: tl(o.startSec), endSec: tl(o.endSec) })) : null
  return {
    ...raw, shots, ocr,
    thumbs: raw.thumbs.filter((t) => t.atSec >= srcFrom && t.atSec <= srcTo).map((t) => ({ ...t, atSec: tl(t.atSec) })),
    silences: raw.silences.filter((s) => keep(s.startSec, s.endSec)).map((s) => ({ startSec: tl(s.startSec), endSec: tl(s.endSec) })),
    words: raw.words ? raw.words.filter((w) => keep(w.startSec, w.endSec)).map((w) => ({ ...w, startSec: tl(w.startSec), endSec: tl(w.endSec) })) : null,
    descriptions: raw.descriptions ? raw.descriptions.filter((d) => d.atSec >= srcFrom && d.atSec <= srcTo).map((d) => ({ ...d, atSec: tl(d.atSec) })) : null,
  }
}

export interface TimelineAnalysis {
  index: VideoContentIndex | null
  /** the analysed clip's scenes read from the picture; others are whole-clip scenes */
  analysedClipId: string
  scenesFromPicture: number
  textRead: boolean
  reused: boolean
  framesSampled: number
  engine?: string
}

/**
 * One index for the whole sequence: the analysed clip contributes the scenes detected in its picture (and the text read from them);
 * every other visual clip is one scene; titles are on-screen text as before. All in timeline seconds.
 */
export function combineTimelineIndex(analysed: { clip: TimelineVideoClip; record: StoredAnalysis }, others: readonly TimelineClip[], titles: readonly TimelineClip[], durationSec: number): VideoContentIndex | null {
  const mapped = mapRawToTimeline(analysed.record.raw, analysed.clip)
  const ownShots = mapped.shots
  const rest = others.filter((c) => c.endSec - c.startSec >= 0.2 && String(c.id ?? '') !== analysed.clip.id)
  const all: Array<{ startSec: number; endSec: number; from: 'picture' | 'clip' }> = [
    ...(ownShots.length ? ownShots.map((s) => ({ startSec: s.startSec, endSec: s.endSec, from: 'picture' as const })) : [{ startSec: analysed.clip.startTime, endSec: analysed.clip.startTime + analysed.clip.duration, from: 'clip' as const }]),
    ...rest.map((c) => ({ startSec: c.startSec, endSec: c.endSec, from: 'clip' as const })),
  ].sort((a, b) => a.startSec - b.startSec)
  if (!all.length) return null
  const shots: Shot[] = all.map((s, i) => ({ index: i, startSec: s.startSec, endSec: s.endSec, keyFrameSec: (s.startSec + s.endSec) / 2, confidence: s.from === 'picture' ? (ownShots.find((o) => o.startSec === s.startSec)?.confidence ?? 1) : 1 }))
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
  const titleOcr = titles.filter((t) => t.text?.trim()).map((t) => ({ text: t.text!.trim(), startSec: t.startSec, endSec: t.endSec, confidence: 100 })).filter((o) => shots.some((s) => overlap(o.startSec, o.endSec, s.startSec, s.endSec) > 0.05))
  const pictureOcr = (mapped.ocr ?? []).map((o) => ({ text: o.text, startSec: o.startSec, endSec: o.endSec, confidence: Math.round(o.confidence * 100) }))
  const record = makeRecord({ sourceKey: `timeline+${analysed.record.sourceKey}`, durationSec, width: analysed.record.width, height: analysed.record.height, hasAudio: false }, {
    shots, thumbs: [], silences: [{ startSec: 0, endSec: durationSec }], ocr: [...pictureOcr, ...titleOcr], words: null, descriptions: null, framesSampled: analysed.record.raw.framesSampled, engine: analysed.record.raw.engine, edited: false,
  })
  const idx = record.index
  idx.sources = ['timeline-clips', 'scene-detection', ...(analysed.record.raw.ocr ? ['on-screen-text'] : [])]
  return idx
}

export interface AnalyzeTimelineOptions {
  /** the uploaded clip's file */
  file: Blob
  clip: TimelineVideoClip
  otherClips: readonly TimelineClip[]
  titles: readonly TimelineClip[]
  durationSec: number
  /** read the text on screen (downloads the Tesseract engine and English data, about 7 MB, only when true) */
  ocr: boolean
  store: AnalysisStore
  signal?: AbortSignal
  onProgress?: (p: PipelineProgress) => void
  deps?: PipelineDeps
  /** a precomputed content key (tests); normally derived from the file */
  sourceKey?: string
}

export async function analyzeTimelineClip(o: AnalyzeTimelineOptions): Promise<TimelineAnalysis> {
  const { record, reused } = await analyzeVideoSource(o.file, { name: o.clip.name, stages: { ocr: o.ocr, speech: false, describe: false }, store: o.store, signal: o.signal, onProgress: o.onProgress, deps: o.deps, sourceKey: o.sourceKey })
  const index = combineTimelineIndex({ clip: o.clip, record }, o.otherClips, o.titles, o.durationSec)
  const mapped = mapRawToTimeline(record.raw, o.clip)
  return { index, analysedClipId: o.clip.id, scenesFromPicture: mapped.shots.length, textRead: record.raw.ocr !== null, reused, framesSampled: record.raw.framesSampled, engine: record.raw.engine }
}
