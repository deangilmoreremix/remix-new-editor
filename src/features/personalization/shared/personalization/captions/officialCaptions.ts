/**
 * The official `@remotion/captions` package, used where this editor's plain caption lines meet the Studio's pages (CAPT-009).
 *
 * The Caption Studio already builds its pages with `createTikTokStyleCaptions` (src/lib/editor/remotion/captions.js); a Studio page is exactly an official `TikTokPage`.
 * Plain caption lines (typed, imported from SRT / WebVTT, or made on this device) had no way to be drawn in that look without a video to transcribe. This builds the
 * same pages from the lines with the same official call, so "Draw these lines in the Studio look" works on any lines, and what is drawn is the official page grouping.
 *
 * Lines stay the source of truth for text and word times (`captionsToStudioInput`); the official package makes the pages. A line is never merged into the next one
 * (`pageBreakAfter` on its last word), and a long line is cut into pages of at most `WORDS_PER_PAGE` words because a saved Studio page keeps 24 words at most.
 */
import { createTikTokStyleCaptions, type Caption } from '@remotion/captions'
import { captionsToStudioInput } from '../preview/captionsFromStudio'
import type { CaptionSettings } from '../preview/captions'
import { cleanStudioCaptions, MAX_TOKENS_PER_PAGE, type StudioCaptions } from './studioCaptions'

export const WORDS_PER_PAGE = Math.min(8, MAX_TOKENS_PER_PAGE)

/** The lines as official `Caption` words (the first word of the whole text has no leading space, every later one has one, the package's own convention). */
export function plainCaptionsToOfficial(settings: CaptionSettings): Caption[] {
  const out: Caption[] = []
  for (const cue of settings.cues) {
    const { words } = captionsToStudioInput({ ...settings, cues: [cue] })
    words.forEach((w, i) => {
      out.push({
        text: (out.length ? ' ' : '') + w.text, startMs: w.startMs, endMs: Math.max(w.endMs, w.startMs + 1),
        timestampMs: Math.round((w.startMs + w.endMs) / 2), confidence: null,
        ...(i === words.length - 1 || (i + 1) % WORDS_PER_PAGE === 0 ? { pageBreakAfter: true } : {}),
      })
    })
  }
  return out
}

/** Studio pages for plain caption lines, made by the official page maker, in the look of the lines' own style. Undefined when there is nothing to draw. */
export function studioFromPlainCaptions(settings: CaptionSettings, combineMs = 900): StudioCaptions | undefined {
  const captions = plainCaptionsToOfficial(settings)
  if (!captions.length) return undefined
  const { pages } = createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: Math.max(100, combineMs) })
  const style = captionsToStudioInput(settings).style
  return cleanStudioCaptions({ pages: pages.map((p) => ({ startMs: p.startMs, durationMs: p.durationMs, tokens: p.tokens.map((t) => ({ text: t.text, fromMs: t.fromMs, toMs: t.toMs })) })), style: { ...style, combineMs } })
}
