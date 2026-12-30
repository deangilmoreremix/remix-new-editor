/**
 * Matching a spoken line to the picture or footage that fits its MEANING (not its exact words).
 *
 * Two methods, both on this device, and the result always says which one produced it:
 *  - 'picture': the CLIP model (the same one "Which scene fits a line?" uses in Analyze video) scores each picture against the sentence.
 *    Needs the model (downloaded once, after a yes) and pictures the browser may read.
 *  - 'words': what each picture is called (name, tags, on-screen text) is compared with the sentence by word stems and trigrams
 *    (matchSemantic). Used when the model was not agreed to, or a picture cannot be read.
 * A weak fit is reported as "no match", never forced; a near tie is reported as a tie. Nothing here changes a project: it ranks, the person chooses.
 */
import { matchSemantic } from './sceneMatch'
import { bandOf, relevanceOf, toFrame, type SceneMatch } from '../analysis/sceneMatch'
import type { FrameImage } from '../engine'

export interface MeaningItem { id: string; /** what it is called or shows: name, tags, text on screen */ label: string; imageUrl?: string }
export interface MeaningRow { id: string; label: string; rank: number; score: number; relevance: number; band: SceneMatch['band']; method: 'picture' | 'words' }
export interface MeaningResult {
  method: 'picture' | 'words' | 'none'
  rows: MeaningRow[]
  best: MeaningRow | null
  /** Why there is no best match, or what was left out. */
  reason?: string
  /** Pictures that could not be read and were compared by name instead. */
  unreadable: string[]
}

export interface MeaningDeps {
  /** Reads one picture address into pixels. Rejects when the browser may not read it. */
  loadFrame: (url: string) => Promise<FrameImage>
  /** CLIP similarity of each frame with the sentence. */
  score: (frames: FrameImage[], text: string) => Promise<number[]>
}

/** CLIP cosine margin under which two pictures are called equally good. */
export const PICTURE_TIE = 0.01

export async function loadFrameFromUrl(url: string): Promise<FrameImage> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return toFrame(await res.blob())
}

const round2 = (n: number) => Math.round(n * 100) / 100

export async function rankByMeaning(line: string, items: readonly MeaningItem[], o: { pictures: boolean; deps?: MeaningDeps; signal?: AbortSignal }): Promise<MeaningResult> {
  const text = line.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!text) return { method: 'none', rows: [], best: null, reason: 'There is no sentence to match.', unreadable: [] }
  if (!items.length) return { method: 'none', rows: [], best: null, reason: 'There is nothing to choose from.', unreadable: [] }
  const words = matchSemantic(text, items.map((i) => ({ id: i.id, text: i.label })))
  const byWords = (list: ReadonlyArray<{ id: string; score: number }>, start = 0): MeaningRow[] => list.map((r, k) => {
    const it = items.find((i) => i.id === r.id)!
    return { id: r.id, label: it.label, rank: start + k + 1, score: round2(r.score), relevance: round2(Math.min(1, r.score / 0.6)), band: r.score >= 0.4 ? 'strong' : r.score >= 0.15 ? 'possible' : 'weak', method: 'words' }
  })
  const wordsResult = (unreadable: string[]): MeaningResult => ({ method: 'words', rows: byWords(words.ranked), best: words.best ? byWords(words.ranked).find((r) => r.id === words.best!.id) ?? null : null, reason: words.reason, unreadable })
  const withPicture = items.filter((i) => i.imageUrl)
  if (!o.pictures || !o.deps || !withPicture.length) return wordsResult([])

  const loaded: Array<{ item: MeaningItem; frame: FrameImage }> = []
  const unreadable: string[] = []
  for (const item of withPicture) {
    try { loaded.push({ item, frame: await o.deps.loadFrame(item.imageUrl!) }) } catch { unreadable.push(item.label) }
  }
  if (!loaded.length) return { ...wordsResult(unreadable), reason: `${unreadable.length} picture${unreadable.length === 1 ? '' : 's'} could not be read by the browser (the website does not allow it), so they were compared by name. ${words.reason ?? ''}`.trim() }
  const cos = await o.deps.score(loaded.map((l) => l.frame), text)
  const order = loaded.map((l, i) => ({ l, cos: cos[i] ?? 0 })).sort((a, b) => b.cos - a.cos)
  const pictureRows: MeaningRow[] = order.map(({ l, cos: c }, k) => ({ id: l.item.id, label: l.item.label, rank: k + 1, score: Math.round(c * 1000) / 1000, relevance: round2(relevanceOf(c)), band: bandOf(c), method: 'picture' }))
  const rest = items.filter((i) => !loaded.some((l) => l.item.id === i.id))
  const restRows = byWords(words.ranked.filter((r) => rest.some((i) => i.id === r.id)), pictureRows.length)
  const top = pictureRows[0], next = pictureRows[1]
  let best: MeaningRow | null = top
  let reason: string | undefined
  if (top.band === 'weak') { best = null; reason = 'No picture looks like this sentence.' }
  else if (next && top.score - next.score < PICTURE_TIE) { best = null; reason = `Two pictures fit about equally well (${top.score.toFixed(3)} and ${next.score.toFixed(3)}); choose one.` }
  if (unreadable.length) reason = `${reason ? `${reason} ` : ''}${unreadable.length} picture${unreadable.length === 1 ? '' : 's'} could not be read and ${unreadable.length === 1 ? 'was' : 'were'} not compared by picture.`
  return { method: 'picture', rows: [...pictureRows, ...restRows], best, reason, unreadable }
}
