import type { Shot } from './shots'

/** One thing read from the video, with where and how sure. Provenance says which tool produced it, so nothing is presented as known fact. */
export interface TextBox { x: number; y: number; w: number; h: number }
export interface OnScreenText { text: string; startSec: number; endSec: number; confidence: number; kind: 'headline' | 'caption' | 'offer' | 'cta' | 'other'; /** where the line sits in the picture (fractions 0..1), when known */ box?: TextBox; /** typed in by the person instead of read from the picture */ manual?: boolean }
/** What a vision model recognised in a scene. Always a suggestion; `source` names the model. */
export interface VisualTag { label: string; score: number; source: 'detr' | 'clip'; count?: number }
export interface SceneVisual { objects: VisualTag[]; products: VisualTag[]; services: VisualTag[]; activities: VisualTag[] }
export interface SpokenWord { word: string; startSec: number; endSec: number }
export interface SceneInfo extends Shot {
  thumbnailUrl?: string
  /** What a vision model said it sees; absent when no model was run. Never used as a business fact. */
  description?: string
  descriptionSource?: 'florence-2' | 'clip' | 'manual'
  labels: Array<{ label: string; score: number }>
  onScreenText: OnScreenText[]
  speech: { hasSpeech: boolean; text: string }
  silent: boolean
  kind: 'title' | 'speaking' | 'product' | 'text' | 'b-roll' | 'unknown'
  /** absent when the recogniser was not run */
  visual?: SceneVisual
  /** the person changed the type, the text or the recognised items of this scene */
  corrected?: boolean
  summary: string
  narrationHint: string
  manual?: boolean
}
export interface VideoContentIndex {
  version: 1
  sourceKey: string
  durationSec: number
  width: number
  height: number
  hasAudio: boolean
  scenes: SceneInfo[]
  /** which tools contributed, so the UI can say what the index is made of */
  sources: string[]
}

const CTA = /\b(call|book|schedule|visit|shop|order|buy|sign up|subscribe|get started|learn more|contact|claim|download|try)\b/i
const OFFER = /(\d+\s?%|\$\s?\d|free|save|discount|off\b|sale|deal)/i
export function classifyText(text: string, index: number): OnScreenText['kind'] {
  if (CTA.test(text)) return 'cta'
  if (OFFER.test(text)) return 'offer'
  return index === 0 && text.length <= 60 ? 'headline' : 'other'
}

/**
 * Headline or caption from WHERE and HOW BIG the line is drawn: a caption is a smaller line in the lower third (subtitle position), a
 * headline is the largest line in the upper two thirds. Offers and calls to action keep their own kind. Without a position the older
 * rule (first line of the first scene) applies.
 */
export function classifyByLayout(text: string, box: TextBox | undefined, peers: ReadonlyArray<{ box?: TextBox }>, fallbackIndex: number): OnScreenText['kind'] {
  if (CTA.test(text)) return 'cta'
  if (OFFER.test(text)) return 'offer'
  if (!box) return classifyText(text, fallbackIndex)
  const centre = box.y + box.h / 2
  const tallest = Math.max(box.h, ...peers.map((p) => p.box?.h ?? 0))
  if (centre >= 0.68) return box.h < tallest * 0.95 || peers.filter((p) => p.box).length <= 1 ? 'caption' : 'other'
  return box.h >= tallest * 0.75 && box.h >= 0.06 && text.length <= 80 ? 'headline' : 'other'
}

export interface BuildInput {
  sourceKey: string
  durationSec: number
  width: number
  height: number
  hasAudio: boolean
  shots: readonly Shot[]
  thumbnails?: Record<number, string>
  ocr?: Array<{ text: string; startSec: number; endSec: number; confidence: number; box?: TextBox; manual?: boolean }>
  /** recognised objects, products, services and activities per scene index */
  visual?: Record<number, SceneVisual>
  words?: readonly SpokenWord[]
  descriptions?: Record<number, { text: string; source: 'florence-2' | 'clip'; labels?: Array<{ label: string; score: number }> }>
  /** seconds of audio below the speech threshold, from the silence detector */
  silences?: Array<{ startSec: number; endSec: number }>
}

function overlap(a0: number, a1: number, b0: number, b1: number): number { return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) }

/**
 * Turns the raw pieces (shots, OCR, transcript, optional vision descriptions) into one reusable index. Each scene is classified and given a
 * deterministic narration hint built only from what was read: on-screen words and the original speech, never invented claims.
 */
export function buildVideoContentIndex(i: BuildInput): VideoContentIndex {
  const sources = ['shot-detection']
  if (i.ocr) sources.push('ocr')
  if (i.words) sources.push('speech-recognition')
  if (i.visual) sources.push('visual-recognition')
  if (i.descriptions) sources.push(...new Set(Object.values(i.descriptions).map((d) => d.source)))
  const scenes: SceneInfo[] = i.shots.map((s) => {
    const inScene = (i.ocr ?? []).filter((o) => overlap(o.startSec, o.endSec, s.startSec, s.endSec) > 0.05 && o.text.trim())
    const text = inScene.map((o, k) => ({ ...o, text: o.text.trim(), kind: o.manual ? 'other' as const : classifyByLayout(o.text, o.box, inScene, s.index + k) }))
    const spoken = (i.words ?? []).filter((w) => w.startSec >= s.startSec && w.startSec < s.endSec)
    const speechText = spoken.map((w) => w.word).join(' ').replace(/\s+/g, ' ').trim()
    const dur = s.endSec - s.startSec
    const silentSec = (i.silences ?? []).reduce((a, q) => a + overlap(q.startSec, q.endSec, s.startSec, s.endSec), 0)
    const silent = !i.hasAudio || silentSec >= dur * 0.9
    const desc = i.descriptions?.[s.index]
    const visual = i.visual?.[s.index]
    const seen = visual ? [...visual.products, ...visual.services, ...visual.objects].map((t) => t.label) : []
    const kind: SceneInfo['kind'] = speechText ? 'speaking' : text.some((t) => t.kind === 'offer' || t.kind === 'cta') ? 'text' : text.length ? 'title' : visual?.products.length ? 'product' : desc || seen.length ? 'b-roll' : 'unknown'
    const shown = text.map((t) => t.text).slice(0, 3).join(' / ')
    const summary = [shown && `Text on screen: ${shown}`, speechText && `Says: ${speechText.slice(0, 120)}`, desc && `Looks like: ${desc.text}`, !desc && seen.length && `Recognised: ${seen.slice(0, 4).join(', ')}`].filter(Boolean).join('. ') || 'No text, speech or description was found.'
    // the hint only restates what was read, so approving a script built from it cannot introduce a claim the video does not make
    const narrationHint = shown ? `Say what the screen says: ${shown}.` : !desc && seen.length ? `Describe what is shown: ${seen.slice(0, 3).join(', ')}.` : desc ? `Describe the scene: ${desc.text}.` : speechText ? 'Replace or keep the original line.' : 'Add a short line that introduces this scene.'
    return { ...s, thumbnailUrl: i.thumbnails?.[s.index], description: desc?.text, descriptionSource: desc?.source, labels: desc?.labels ?? [], ...(visual ? { visual } : {}), onScreenText: text, speech: { hasSpeech: !!speechText, text: speechText }, silent, kind, summary, narrationHint }
  })
  return { version: 1, sourceKey: i.sourceKey, durationSec: i.durationSec, width: i.width, height: i.height, hasAudio: i.hasAudio, scenes, sources }
}

/** Which scene a time falls in (the last scene for a time past the end). */
export function sceneAt(index: VideoContentIndex, sec: number): SceneInfo | undefined {
  return index.scenes.find((s) => sec >= s.startSec && sec < s.endSec) ?? index.scenes.at(-1)
}

export interface ScriptScene { sceneIndex: number; startSec: number; endSec: number; text: string; source: 'on-screen-text' | 'original-speech' | 'description' | 'placeholder' }

/**
 * Low-resource script: one line per scene from what the video itself shows or says. Scenes with nothing to go on get a short placeholder
 * the person edits; nothing about the business is invented. Tokens pass through untouched.
 */
export function templateScript(index: VideoContentIndex, opts: { wordsPerSec?: number } = {}): ScriptScene[] {
  const wps = opts.wordsPerSec ?? 2.5
  return index.scenes.map((s) => {
    const dur = s.endSec - s.startSec
    const budget = Math.max(2, Math.floor(dur * wps))
    const clip = (t: string) => t.split(/\s+/).slice(0, budget).join(' ')
    const onScreen = s.onScreenText.map((t) => t.text).join('. ')
    if (onScreen) return { sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, text: clip(onScreen), source: 'on-screen-text' as const }
    if (s.speech.text) return { sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, text: clip(s.speech.text), source: 'original-speech' as const }
    if (s.description) return { sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, text: clip(s.description[0].toUpperCase() + s.description.slice(1)), source: 'description' as const }
    return { sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, text: '', source: 'placeholder' as const }
  })
}
