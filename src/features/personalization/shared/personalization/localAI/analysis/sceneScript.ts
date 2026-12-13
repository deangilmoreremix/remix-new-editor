import { classifyOcrLines, type OcrLine } from '../../intelligence/ocrIntel'
import type { SceneInfo, VideoContentIndex } from './videoContentIndex'

/** Business facts the person already confirmed in the modal's profile. They are the ONLY business statements a generated line may contain. */
export interface VerifiedFacts { businessName?: string; location?: string; phone?: string; website?: string; cta?: string }

export type NarrationSource = 'on-screen-text' | 'original-speech' | 'description' | 'business-facts' | 'placeholder'
export interface Recommendation { action: 'keep-original' | 'replace' | 'add' | 'skip' | 'unknown'; reason: string }
export interface SceneNarration {
  sceneIndex: number
  startSec: number
  endSec: number
  /** about how many words fit at a comfortable pace */
  wordBudget: number
  text: string
  source: NarrationSource
  /** One plain sentence saying where the text came from (shown next to it). */
  basis: string
  recommendation: Recommendation
  /** On-screen lines read from the picture that look like a price, offer or claim: never added automatically, the person decides. */
  needsConfirmation: string[]
}

const WORDS_PER_SEC = 2.5
const clip = (t: string, n: number) => t.split(/\s+/).filter(Boolean).slice(0, n).join(' ')
const sentence = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`)

/** What to do with the voice in this scene, from what was found in it. Deterministic, no model. */
export function recommend(s: SceneInfo, isFirst: boolean, isLast: boolean, speechRead = true): Recommendation {
  const dur = s.endSec - s.startSec
  if (dur < 1.5) return { action: 'skip', reason: 'Too short for a spoken line; it would run over the next scene.' }
  if (!speechRead && !s.silent) return { action: 'unknown', reason: 'This scene has sound, but the speech was not transcribed, so it is not known whether someone talks. Turn on “Transcribe what is said”, or listen to it, before narrating over it.' }
  if (s.speech.hasSpeech) return { action: 'keep-original', reason: 'Someone speaks here. Keep the original, or replace it only if you also mute that audio (the new voice would talk over it).' }
  if (s.silent) return { action: 'add', reason: isFirst ? 'Quiet opening: a good place to introduce the business.' : isLast ? 'Quiet ending: a good place for the call to action.' : 'No sound in this scene, so narration will not clash with anything.' }
  return { action: 'replace', reason: 'There is sound but no speech detected (music or noise). Narration can sit on top; lower the music in the audio mix.' }
}

/**
 * Low-resource script: one deterministic line per scene from what the video itself shows, and from facts the person already
 * verified. Nothing is invented: a scene with nothing to go on gets an empty line to fill in.
 */
export function narrationForScenes(index: VideoContentIndex, facts: VerifiedFacts = {}): SceneNarration[] {
  const n = index.scenes.length
  const speechRead = index.sources.includes('speech-recognition')
  return index.scenes.map((s, i) => {
    const budget = Math.max(2, Math.floor((s.endSec - s.startSec) * WORDS_PER_SEC))
    const lines: OcrLine[] = classifyOcrLines(s.onScreenText.map((t) => ({ text: t.text, confidence: 100 })), 55)
    const safe = lines.filter((l) => !l.needsConfirm).map((l) => l.text)
    const held = lines.filter((l) => l.needsConfirm).map((l) => l.text)
    const rec = recommend(s, i === 0, i === n - 1, speechRead)
    const base = { sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, wordBudget: budget, recommendation: rec, needsConfirmation: held }
    const name = facts.businessName?.trim()
    const closing = [facts.cta?.trim(), facts.website?.trim() && `Visit ${facts.website.trim()}`, facts.phone?.trim() && `Call ${facts.phone.trim()}`].filter(Boolean).map((x) => sentence(String(x))).join(' ')
    if (rec.action === 'skip') return { ...base, text: '', source: 'placeholder', basis: 'Scene is too short for a line.' }
    if (safe.length) return { ...base, text: clip(safe.map(sentence).join(' '), budget), source: 'on-screen-text', basis: 'Read from the text on screen automatically. Check it against the video.' }
    if (s.speech.text) return { ...base, text: clip(s.speech.text, budget), source: 'original-speech', basis: 'The original speaker’s words from the automatic transcript, to re-voice or translate. Check them.' }
    if (i === 0 && name) return { ...base, text: clip(sentence(`Welcome to ${name}${facts.location?.trim() ? ` in ${facts.location.trim()}` : ''}`), budget), source: 'business-facts', basis: 'From the business name in your profile.' }
    if (i === n - 1 && n > 1 && closing) return { ...base, text: clip(closing, budget), source: 'business-facts', basis: 'From the call to action, website and phone in your profile.' }
    if (s.description) return { ...base, text: clip(sentence(s.description[0].toUpperCase() + s.description.slice(1)), budget), source: 'description', basis: s.descriptionSource === 'manual' ? 'Your own description of the scene.' : 'Automatic suggestion from a vision model: check that it is true before using it.' }
    return { ...base, text: '', source: 'placeholder', basis: 'Nothing was found in this scene to build a line from. Write one, or describe the scene.' }
  })
}
