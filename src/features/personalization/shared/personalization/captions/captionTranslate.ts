/**
 * Caption translation that keeps what matters: every caption stays on screen for the SAME time, the original is kept as a
 * variant the customer can switch back to, and word highlighting still works (words are re-timed inside the caption's window
 * in proportion to their length, since a translation has different words). Pure and testable; the translating itself is elsewhere.
 */
import type { CaptionCue, CaptionSettings, CaptionVariant } from '../preview/captions'
import type { StudioCaptions } from './studioCaptions'
import { MAX_STUDIO_TOKEN_TEXT, MAX_TOKENS_PER_PAGE } from './studioCaptions'

export interface TranslatableUnit { text: string; startMs: number; endMs: number }

const pageText = (p: StudioCaptions['pages'][number]) => p.tokens.map((t) => t.text).join('').replace(/\s+/g, ' ').trim()

/** The lines to translate, in order: Studio pages when the captions have them (they are what is drawn), otherwise the cues. */
export function translatableUnits(c: Pick<CaptionSettings, 'cues' | 'studio'>): TranslatableUnit[] {
  if (c.studio?.pages.length) return c.studio.pages.map((p) => ({ text: pageText(p), startMs: p.startMs, endMs: p.startMs + p.durationMs }))
  return c.cues.map((q) => ({ text: q.text, startMs: Math.round(q.start * 1000), endMs: Math.round(q.end * 1000) }))
}

/** Splits `text` into words and times them across [startMs, endMs] by length. */
export function retimeWords(text: string, startMs: number, endMs: number): { text: string; fromMs: number; toMs: number }[] {
  let words = text.split(/\s+/).filter(Boolean)
  if (!words.length) return []
  // More words than a page may hold: pack neighbours together rather than dropping any.
  if (words.length > MAX_TOKENS_PER_PAGE) {
    const per = Math.ceil(words.length / MAX_TOKENS_PER_PAGE)
    words = Array.from({ length: Math.ceil(words.length / per) }, (_, i) => words.slice(i * per, (i + 1) * per).join(' '))
  }
  const total = words.reduce((n, w) => n + w.length + 1, 0)
  const span = Math.max(1, endMs - startMs)
  let at = startMs
  return words.map((w, i) => {
    const to = i === words.length - 1 ? endMs : at + Math.round((span * (w.length + 1)) / total)
    const t = { text: (i ? ' ' : '') + w.slice(0, MAX_STUDIO_TOKEN_TEXT), fromMs: at, toMs: Math.max(at, to) }
    at = to
    return t
  })
}

/**
 * The captions in another language. Same timing for every line; `texts[i]` replaces unit i. Lines whose translation came back empty
 * keep their original words (never a blank caption). The previous version is parked under `variants`.
 */
export function applyTranslation(c: CaptionSettings, texts: string[], lang: string): CaptionSettings {
  const units = translatableUnits(c)
  const clean = units.map((u, i) => (texts[i] ?? '').replace(/\s+/g, ' ').trim() || u.text)
  const cues: CaptionCue[] = []
  if (c.studio?.pages.length) {
    // Cues for the list and the downloads follow the pages.
    units.forEach((u, i) => cues.push({ id: `cue_${i}`, start: u.startMs / 1000, end: u.endMs / 1000, text: clean[i]!, words: retimeWords(clean[i]!, u.startMs, u.endMs).map((t) => ({ text: t.text.trim(), start: t.fromMs / 1000, end: t.toMs / 1000 })) }))
  } else {
    c.cues.forEach((q, i) => cues.push({ ...q, text: clean[i]!, words: retimeWords(clean[i]!, q.start * 1000, q.end * 1000).map((t) => ({ text: t.text.trim(), start: t.fromMs / 1000, end: t.toMs / 1000 })) }))
  }
  const studio: StudioCaptions | undefined = c.studio?.pages.length
    ? { ...c.studio, pages: c.studio.pages.map((p, i) => ({ ...p, tokens: retimeWords(clean[i]!, p.startMs, p.startMs + p.durationMs) })) }
    : undefined
  // The version being replaced is parked (as the original when it has no language of its own), and the new one is stored too,
  // so switching back and forth loses nothing.
  const parked: CaptionVariant = { cues: c.cues, ...(c.studio ? { studio: c.studio } : {}) }
  const variants: Record<string, CaptionVariant> = { ...(c.variants ?? {}), [c.language ?? 'original']: parked }
  variants[lang] = { cues, ...(studio ? { studio } : {}) }
  return { ...c, cues, ...(studio ? { studio } : {}), language: lang, variants }
}

/** Shows another stored version (including the original). Nothing is lost: the version on screen is stored first. */
export function switchCaptionLanguage(c: CaptionSettings, key: string): CaptionSettings {
  const target = c.variants?.[key]
  if (!target) return c
  const here = c.language ?? 'original'
  const variants = { ...(c.variants ?? {}), [here]: { cues: c.cues, ...(c.studio ? { studio: c.studio } : {}) } }
  const { studio: _drop, ...rest } = c
  const next: CaptionSettings = { ...rest, cues: target.cues, ...(target.studio ? { studio: target.studio } : {}), variants }
  if (key === 'original') { delete (next as { language?: string }).language; return next }
  return { ...next, language: key }
}

export const variantLabel = (key: string, names: Record<string, string>): string => (key === 'original' ? 'Original' : names[key] ?? key)

/** Languages offered (ISO codes the on-device models understand). */
export const CAPTION_LANGUAGES: [string, string][] = [['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['pl', 'Polish'], ['ru', 'Russian'], ['tr', 'Turkish'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['vi', 'Vietnamese'], ['id', 'Indonesian'], ['en', 'English']]
