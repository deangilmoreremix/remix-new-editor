/**
 * "Show when spoken" cues: any text layer or overlay item (shape, Lottie clip, video clip) starts at the word that introduces it.
 *
 * Kinds (what the person is syncing; the target decides what is drawn):
 *   price, testimonial, lowerThird  -> a text layer (a lower third also gets the lower-third entrance)
 *   motionGraphic, transition       -> a shape or Lottie clip (a transition gets the wipe entrance, so it sweeps in at the word)
 *   productDemo, pip                -> a video clip (picture-in-picture or a demonstration)
 *
 * The moment is the START OF THE MATCHED SPOKEN WORD from the verified word timing (the same `visualCues` matcher every other cue uses),
 * minus a small lead and plus the person's own correction in milliseconds (`offsetMs`, the manual cue correction). Estimated timing is never
 * used, a phrase that is not spoken is reported and its item is left alone, and the plan is pure: preview and export both read the patches.
 */
import type { PreviewLayer, PreviewAnimationId } from '../../preview/types'
import type { SpeechTrackInfo } from '../../preview/audioMix'
import { visualCues, type CueTrigger } from '../alignment/alignNarration'
import type { ItemSettings } from '../../preview/overlayItems'
import { listOverlayItems, patchOverlayItem } from '../../preview/overlayItems'

export type SpokenCueKind = 'price' | 'testimonial' | 'lowerThird' | 'motionGraphic' | 'transition' | 'productDemo' | 'pip'
export interface SpokenCue {
  id: string
  kind: SpokenCueKind
  /** A layer id (text kinds) or an overlay item id (shape / Lottie / video clip). */
  targetId: string
  /** The spoken words that introduce it (the first few are enough). */
  phrase: string
  /** Manual correction in milliseconds: positive = later, negative = earlier. */
  offsetMs?: number
  /** Text to show (text kinds); absent = the layer keeps its own text. */
  text?: string
}

export const SPOKEN_CUE_KINDS: Array<{ id: SpokenCueKind; label: string; target: 'text' | 'shape' | 'video' | 'item' }> = [
  { id: 'price', label: 'Price', target: 'text' },
  { id: 'testimonial', label: 'Approved testimonial', target: 'text' },
  { id: 'lowerThird', label: 'Lower third', target: 'text' },
  { id: 'motionGraphic', label: 'Motion graphic', target: 'item' },
  { id: 'transition', label: 'Transition', target: 'item' },
  { id: 'productDemo', label: 'Product demonstration clip', target: 'video' },
  { id: 'pip', label: 'Picture-in-picture clip', target: 'video' },
]
export const MAX_SPOKEN_CUES = 24
export const MAX_OFFSET_MS = 5000
const PHRASE_WORDS = 4
const TRANSITION_ENTRANCE: PreviewAnimationId = 'wipe'

export interface SpokenCueRow {
  id: string
  kind: SpokenCueKind
  targetId: string
  phrase: string
  /** The matched word's own start (composition seconds) and the cue's start after the lead, the correction and frame rounding. */
  wordStartSec: number
  startSec: number
  startFrame: number
  endFrame?: number
  offsetMs: number
  /** Cue start minus the word's start, in milliseconds: negative = the item is already there when the word begins. */
  deltaMs: number
  source: string
}
export interface SpokenCuePlan {
  rows: SpokenCueRow[]
  layerPatches: Array<{ layerId: string; patch: Partial<PreviewLayer> }>
  /** Settings patches for overlay items, in order (apply with Object.assign on top of the current settings, one after another). */
  itemTargets: Array<{ itemId: string; patch: { startFrame: number; endFrame?: number; visible: boolean }; entrance?: PreviewAnimationId }>
  missing: Array<{ id: string; reason: string }>
  skipped?: string
}

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[<>]/g, ' ').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/** Validates cues read from a saved project: unknown kinds, empty phrases and absurd offsets are dropped, the list is capped. */
export function normalizeSpokenCues(raw: unknown): SpokenCue[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const kinds = new Set(SPOKEN_CUE_KINDS.map((k) => k.id))
  const seen = new Set<string>()
  const out: SpokenCue[] = []
  for (const r of raw.slice(0, MAX_SPOKEN_CUES)) {
    if (typeof r !== 'object' || r === null) continue
    const c = r as Record<string, unknown>
    const id = clean(c.id, 40), targetId = clean(c.targetId, 80), phrase = clean(c.phrase, 120)
    if (!id || seen.has(id) || !targetId || !phrase || !kinds.has(c.kind as SpokenCueKind)) continue
    seen.add(id)
    const off = typeof c.offsetMs === 'number' && Number.isFinite(c.offsetMs) ? Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(c.offsetMs))) : 0
    const text = clean(c.text, 200)
    out.push({ id, kind: c.kind as SpokenCueKind, targetId, phrase, ...(off ? { offsetMs: off } : {}), ...(text ? { text } : {}) })
  }
  return out.length ? out : undefined
}

export function planSpokenCues(
  cues: readonly SpokenCue[],
  i: { layers: readonly PreviewLayer[]; items?: ItemSettings; info: SpeechTrackInfo; trackStartSec: number; fps: number; totalFrames?: number; cueSec?: number; leadSec?: number },
): SpokenCuePlan {
  const plan: SpokenCuePlan = { rows: [], layerPatches: [], itemTargets: [], missing: [] }
  if (!i.info.verified || i.info.source === 'estimated') { plan.skipped = 'The word timing is estimated, so nothing was placed at a spoken word. Verify the timing first.'; return plan }
  const items = new Map(listOverlayItems(i.items ?? {}).map((x) => [x.id, x]))
  const layers = new Map(i.layers.map((l) => [l.id, l]))
  const triggers: CueTrigger[] = []
  const usable: SpokenCue[] = []
  for (const c of cues) {
    const def = SPOKEN_CUE_KINDS.find((k) => k.id === c.kind)
    if (!def) { plan.missing.push({ id: c.id, reason: 'Unknown kind.' }); continue }
    const text = def.target === 'text'
    if (text ? !layers.has(c.targetId) : !items.has(c.targetId)) { plan.missing.push({ id: c.id, reason: `${text ? 'The layer' : 'The item'} "${c.targetId}" is not in this video.` }); continue }
    if (def.target === 'video' && items.get(c.targetId)?.source !== 'video') { plan.missing.push({ id: c.id, reason: 'This kind needs a video clip.' }); continue }
    if (c.kind === 'motionGraphic' && items.get(c.targetId)?.source === 'video') { plan.missing.push({ id: c.id, reason: 'A motion graphic is a shape or an animation, not a video clip.' }); continue }
    const phrase = c.phrase.trim().split(/\s+/).slice(0, PHRASE_WORDS).join(' ')
    triggers.push({ trigger: c.id, layerId: c.targetId, phrase })
    usable.push(c)
  }
  const { cues: heard, missing } = visualCues(i.info.words, triggers, i.info.language, i.info.source, Number.MAX_SAFE_INTEGER, i.leadSec ?? 0.08)
  for (const m of missing) plan.missing.push({ id: m, reason: 'Its words were not heard in the narration, so it was left where it was.' })
  const cap = i.totalFrames && i.totalFrames > 0 ? i.totalFrames : Number.MAX_SAFE_INTEGER
  for (const h of heard) {
    const c = usable.find((u) => u.id === h.trigger)!
    const off = c.offsetMs ?? 0
    const startFrame = Math.max(0, Math.round((i.trackStartSec + h.startSec + off / 1000) * i.fps))
    if (startFrame >= cap) { plan.missing.push({ id: c.id, reason: 'Its moment is after the end of the video.' }); continue }
    const endFrame = i.cueSec && i.cueSec > 0 ? Math.min(cap, startFrame + Math.max(1, Math.round(i.cueSec * i.fps))) : undefined
    // the matched word's own start: the cue start gets the lead taken off, so add it back (the lead is a constant)
    const wordStart = i.trackStartSec + h.startSec + (i.leadSec ?? 0.08)
    plan.rows.push({
      id: c.id, kind: c.kind, targetId: c.targetId, phrase: c.phrase, wordStartSec: Number(wordStart.toFixed(3)), startSec: Number((startFrame / i.fps).toFixed(3)), startFrame,
      ...(endFrame !== undefined ? { endFrame } : {}), offsetMs: off, deltaMs: Math.round((startFrame / i.fps - wordStart) * 1000), source: h.source,
    })
    const def = SPOKEN_CUE_KINDS.find((k) => k.id === c.kind)!
    if (def.target === 'text') {
      const layer = layers.get(c.targetId)!
      plan.layerPatches.push({ layerId: c.targetId, patch: {
        visible: true, startFrame, animationDelay: 0, ...(endFrame !== undefined ? { endFrame } : layer.endFrame !== undefined && layer.endFrame <= startFrame ? { endFrame: undefined } : {}),
        ...(c.text ? { text: c.text } : {}), ...(c.kind === 'lowerThird' ? { animation: 'lower-third' as const } : {}),
      } })
    } else {
      plan.itemTargets.push({ itemId: c.targetId, patch: { visible: true, startFrame, ...(endFrame !== undefined ? { endFrame } : {}) }, ...(c.kind === 'transition' ? { entrance: TRANSITION_ENTRANCE } : {}) })
    }
  }
  return plan
}

/** The composition patch for the item targets of a plan, applied in order on top of `settings` (so two cues on one item do not lose each other). */
export function itemPatchesFor(plan: SpokenCuePlan, settings: ItemSettings): Record<string, unknown> {
  let cur: ItemSettings = { ...settings }
  const out: Record<string, unknown> = {}
  for (const t of plan.itemTargets) {
    const p = patchOverlayItem(cur, t.itemId, t.patch)
    if (p) { Object.assign(out, p); cur = { ...cur, ...p } }
    if (t.entrance) {
      const set = (key: 'shapes' | 'lotties') => {
        const list = (cur[key] ?? []) as Array<{ id: string; animation?: PreviewAnimationId; animationDelay?: number }>
        if (!list.some((x) => x.id === t.itemId)) return
        const next = list.map((x) => (x.id === t.itemId ? { ...x, animation: t.entrance, animationDelay: 0 } : x))
        out[key] = next; cur = { ...cur, [key]: next } as ItemSettings
      }
      set('shapes'); set('lotties')
    }
  }
  return out
}

/** Manual correction: the same cue list with one cue moved by `deltaMs` (clamped), everything else untouched. */
export function correctSpokenCue(cues: readonly SpokenCue[], id: string, offsetMs: number): SpokenCue[] {
  const off = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(Number.isFinite(offsetMs) ? offsetMs : 0)))
  return cues.map((c) => { if (c.id !== id) return c; const { offsetMs: _drop, ...rest } = c; return off ? { ...rest, offsetMs: off } : rest })
}
