/**
 * Reviewable spoken lines built from the business's published facts, and the maths for fitting speech into a video.
 * Pure and deterministic. Nothing here speaks anything: a line becomes audio only when a person presses Preview speech.
 * No fact is added that the website did not publish; a line whose variable is missing is not produced.
 */
import { toneContent, toneLabel, type ToneId } from './brandTone'

export interface SpeechScript { id: string; label: string; text: string }

export interface SpeechScriptInput {
  business?: string
  item?: string
  offer?: string
  website?: string
  location?: string
  phone?: string
  slogan?: string
  tone?: ToneId | null
}

const clean = (v: string | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()
const stop = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`)

/** Short, editable spoken lines. With no tone chosen the wording is neutral; a chosen tone changes the wording only. */
export function suggestSpeechScripts(input: SpeechScriptInput): { scripts: SpeechScript[]; wording: string } {
  const tone: ToneId = input.tone ?? 'professional'
  const tc = toneContent(tone, { business: input.business, item: input.item, offer: input.offer, website: input.website, location: input.location })
  const out: SpeechScript[] = []
  const add = (id: string, label: string, parts: Array<string | null | undefined>) => {
    const text = parts.map((p) => clean(p ?? '')).filter(Boolean).map(stop).join(' ')
    if (text && !out.some((o) => o.text === text)) out.push({ id, label, text })
  }
  add('intro', 'Introduction', [tc.intro[0]])
  add('item', 'Product or service', [tc.intro[0], input.item ? tc.headline.find((h) => h.includes(clean(input.item))) : undefined])
  add('offer', 'Offer', [tc.promo[0]])
  add('place', 'Where to find them', [input.business && input.location ? `Find ${clean(input.business)} in ${clean(input.location).split(',')[0]}` : undefined])
  add('slogan', 'Their slogan', [input.business && input.slogan ? `${clean(input.business)}. ${clean(input.slogan)}` : undefined])
  add('closing', 'Closing', [tc.closing[0]])
  add('full', 'Full script', [tc.script || undefined])
  return { scripts: out, wording: input.tone ? `${toneLabel(input.tone)} tone` : 'neutral wording (choose a tone in Prepare this video to change it)' }
}

export const MIN_SPEED = 0.6
export const MAX_SPEED = 1.5

export interface FitResult {
  /** The speech is no longer than the video. */
  fits: boolean
  overBySec: number
  /** A speed that would make it fit (rounded up to the panel's 0.05 step), or null when even the fastest speed is too slow. */
  speed: number | null
}

/** Whether speech of `speechSec` (made at `currentSpeed`) fits `videoSec`, and the speed that would fit it. */
export function fitSpeech(speechSec: number, videoSec: number | null | undefined, currentSpeed: number): FitResult {
  if (!videoSec || !Number.isFinite(videoSec) || videoSec <= 0 || !Number.isFinite(speechSec) || speechSec <= 0) return { fits: true, overBySec: 0, speed: currentSpeed }
  const over = speechSec - videoSec
  if (over <= 0.05) return { fits: true, overBySec: 0, speed: currentSpeed }
  const needed = Math.ceil(((currentSpeed * speechSec) / videoSec) * 20) / 20
  return { fits: false, overBySec: Math.round(over * 10) / 10, speed: needed <= MAX_SPEED ? Math.max(MIN_SPEED, needed) : null }
}
