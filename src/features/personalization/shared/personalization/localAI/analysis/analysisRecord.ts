import { mergeShot, splitShot, type Shot } from './shots'
import { buildVideoContentIndex, type SceneInfo, type SpokenWord, type TextBox, type VideoContentIndex } from './videoContentIndex'
import { visualOf, type TagPiece } from './visualTags'

/**
 * What the analyser read from one video, kept as TIME-ANCHORED pieces. Scenes are derived from these, so a manual split or merge
 * re-derives text, speech and silence for the new scenes without reading the video again. Stored in IndexedDB per source hash.
 */
export interface OcrPiece { text: string; startSec: number; endSec: number; confidence: number; box?: TextBox }
/** A hand correction of one scene, anchored to its key frame so it survives later splits and merges. */
export interface SceneCorrection { atSec: number; kind?: SceneInfo['kind']; /** replaces the text read from the picture (one entry per line) */ texts?: string[]; /** recognised items the person said are wrong (group:label) */ removedTags?: string[] }
export interface DescPiece { atSec: number; text: string; source: 'florence-2' | 'clip' | 'manual'; labels?: Array<{ label: string; score: number }> }
export interface ThumbPiece { atSec: number; url: string }
export interface RawAnalysis {
  shots: Shot[]
  thumbs: ThumbPiece[]
  silences: Array<{ startSec: number; endSec: number }>
  /** null = that reader was not run (so the index does not claim it was) */
  ocr: OcrPiece[] | null
  words: SpokenWord[] | null
  descriptions: DescPiece[] | null
  /** which description model was run (even if it found nothing), so it is not run again */
  describedBy?: 'clip' | 'florence' | null
  /** objects, products, services and activities recognised per scene; null = the recogniser was not run */
  tags?: TagPiece[] | null
  corrections?: SceneCorrection[]
  framesSampled: number
  /** how the frames were read: a Web Worker with WebCodecs, or the slower <video> element fallback */
  engine?: 'webcodecs-worker' | 'video-element'
  /** boundaries were changed by hand */
  edited: boolean
}
export interface StoredAnalysis {
  version: 1
  sourceKey: string
  savedAt: number
  name?: string
  durationSec: number
  width: number
  height: number
  hasAudio: boolean
  raw: RawAnalysis
  index: VideoContentIndex
}
export type VideoMeta = Pick<StoredAnalysis, 'sourceKey' | 'durationSec' | 'width' | 'height' | 'hasAudio'>

const within = (t: number, s: Shot) => t >= s.startSec && t < s.endSec

/** Picks the stored thumbnail closest to the scene's key frame, from inside the scene when there is one. */
export function thumbFor(raw: RawAnalysis, s: Shot): string | undefined {
  const inside = raw.thumbs.filter((t) => within(t.atSec, s))
  const pool = inside.length ? inside : []
  return pool.reduce<ThumbPiece | undefined>((best, t) => (!best || Math.abs(t.atSec - s.keyFrameSec) < Math.abs(best.atSec - s.keyFrameSec) ? t : best), undefined)?.url
}

/** Derives the scene index from the raw pieces. */
export function assembleIndex(meta: VideoMeta, raw: RawAnalysis): VideoContentIndex {
  const thumbnails: Record<number, string> = {}
  const descriptions: Record<number, { text: string; source: 'florence-2' | 'clip'; labels?: Array<{ label: string; score: number }> }> = {}
  const manual: Record<number, string> = {}
  for (const s of raw.shots) {
    const u = thumbFor(raw, s)
    if (u) thumbnails[s.index] = u
    const inScene = (raw.descriptions ?? []).filter((d) => within(d.atSec, s))
    const man = inScene.filter((d) => d.source === 'manual').pop()
    const auto = inScene.find((d) => d.source !== 'manual')
    if (auto) descriptions[s.index] = { text: auto.text, source: auto.source as 'florence-2' | 'clip', labels: auto.labels }
    if (man) manual[s.index] = man.text
  }
  const fixes = new Map<number, SceneCorrection>()
  const visual: Record<number, ReturnType<typeof visualOf>> = {}
  for (const s of raw.shots) {
    const fix = (raw.corrections ?? []).filter((c) => within(c.atSec, s)).pop()
    if (fix) fixes.set(s.index, fix)
    if (raw.tags) {
      const gone = new Set(fix?.removedTags ?? [])
      visual[s.index] = visualOf(raw.tags.filter((t) => within(t.atSec, s) && !gone.has(`${t.group}:${t.label}`)))
    }
  }
  // text typed by the person replaces what was read from the picture in that scene
  const ocr = raw.ocr || [...fixes.values()].some((f) => f.texts) ? [
    ...(raw.ocr ?? []).filter((o) => !raw.shots.some((s) => fixes.get(s.index)?.texts && o.startSec < s.endSec && o.endSec > s.startSec)),
    ...raw.shots.flatMap((s) => (fixes.get(s.index)?.texts ?? []).map((text) => ({ text, startSec: s.startSec, endSec: s.endSec, confidence: 1, manual: true }))),
  ] : undefined
  const index = buildVideoContentIndex({
    ...meta, shots: raw.shots, thumbnails, ocr, words: raw.words ?? undefined,
    descriptions: raw.descriptions ? descriptions : undefined, silences: raw.silences, visual: raw.tags ? visual : undefined,
  })
  index.scenes = index.scenes.map((s): SceneInfo => { const f = fixes.get(s.index); return f ? { ...s, corrected: true, ...(f.kind ? { kind: f.kind } : {}) } : s })
  if (!raw.ocr) index.sources = index.sources.filter((x) => x !== 'ocr')
  if (fixes.size && !index.sources.includes('manual')) index.sources.push('manual')
  // a hand-written description replaces the automatic one and is marked as such
  index.scenes = index.scenes.map((s): SceneInfo => manual[s.index]
    ? { ...s, description: manual[s.index], descriptionSource: 'manual', labels: [], kind: s.kind === 'unknown' ? 'b-roll' : s.kind, summary: `${s.summary === 'No text, speech or description was found.' ? '' : `${s.summary}. `}Looks like: ${manual[s.index]}`, narrationHint: s.onScreenText.length ? s.narrationHint : `Describe the scene: ${manual[s.index]}.` }
    : s)
  if (raw.descriptions && raw.descriptions.some((d) => d.source === 'manual') && !index.sources.includes('manual')) index.sources.push('manual')
  if (raw.edited) index.scenes = index.scenes.map((s) => ({ ...s, manual: true }))
  return index
}

export function makeRecord(meta: VideoMeta, raw: RawAnalysis, name?: string): StoredAnalysis {
  return { version: 1, ...meta, ...(name ? { name } : {}), savedAt: Date.now(), raw, index: assembleIndex(meta, raw) }
}

const rebuild = (rec: StoredAnalysis, raw: RawAnalysis): StoredAnalysis => ({ ...rec, savedAt: Date.now(), raw, index: assembleIndex(rec, raw) })

/** Splits the scene containing `atSec` (ignored when it is within 0.1 s of a boundary). */
export function splitSceneAt(rec: StoredAnalysis, atSec: number): StoredAnalysis {
  const shots = splitShot(rec.raw.shots, atSec)
  return shots.length === rec.raw.shots.length ? rec : rebuild(rec, { ...rec.raw, shots, edited: true })
}
/** Merges scene `index` into the one before it. */
export function mergeSceneInto(rec: StoredAnalysis, index: number): StoredAnalysis {
  if (index <= 0 || index >= rec.raw.shots.length) return rec
  return rebuild(rec, { ...rec.raw, shots: mergeShot(rec.raw.shots, index), edited: true })
}
/** Hand-written scene description (empty text removes it). Anchored to the scene's key frame, so it survives later splits and merges. */
export function describeSceneManually(rec: StoredAnalysis, index: number, text: string): StoredAnalysis {
  const s = rec.raw.shots[index]
  if (!s) return rec
  const rest = (rec.raw.descriptions ?? []).filter((d) => !(d.source === 'manual' && within(d.atSec, s)))
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 300)
  return rebuild(rec, { ...rec.raw, descriptions: clean ? [...rest, { atSec: s.keyFrameSec, text: clean, source: 'manual' }] : rest.length ? rest : null })
}
/** Hand correction of a scene: its type, the text on screen, and recognised items that are wrong. Passing an empty correction removes it. */
export function correctScene(rec: StoredAnalysis, index: number, fix: { kind?: SceneInfo['kind'] | null; texts?: string[] | null; removeTag?: string; restoreTags?: boolean }): StoredAnalysis {
  const s = rec.raw.shots[index]
  if (!s) return rec
  const old = (rec.raw.corrections ?? []).find((c) => within(c.atSec, s))
  const rest = (rec.raw.corrections ?? []).filter((c) => c !== old)
  const next: SceneCorrection = { atSec: old?.atSec ?? s.keyFrameSec, kind: old?.kind, texts: old?.texts, removedTags: old?.removedTags }
  if (fix.kind !== undefined) next.kind = fix.kind ?? undefined
  if (fix.texts !== undefined) next.texts = fix.texts ? fix.texts.map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 160)).filter(Boolean) : undefined
  if (fix.removeTag) next.removedTags = [...new Set([...(next.removedTags ?? []), fix.removeTag])]
  if (fix.restoreTags) next.removedTags = undefined
  const empty = !next.kind && next.texts === undefined && !next.removedTags?.length
  return rebuild(rec, { ...rec.raw, corrections: empty ? rest : [...rest, next] })
}
/** Adds a thumbnail (e.g. for a scene created by a split). */
export function withThumb(rec: StoredAnalysis, atSec: number, url: string): StoredAnalysis {
  return rebuild(rec, { ...rec.raw, thumbs: [...rec.raw.thumbs.filter((t) => Math.abs(t.atSec - atSec) > 0.01), { atSec, url }] })
}
/** Scenes that have no thumbnail of their own yet (after a split). */
export function scenesNeedingThumb(rec: StoredAnalysis): SceneInfo[] {
  return rec.index.scenes.filter((s) => !rec.raw.thumbs.some((t) => within(t.atSec, s)))
}
