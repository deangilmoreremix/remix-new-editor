/**
 * Published reviews, quotes and success stories, made safe to use in a video.
 *
 * Only what the business published on its own site is here. A customer's words are used only when a person says
 * they have permission, and always with who said it and where it came from. A rating is the site's own number,
 * quoted as the site states it. Nothing is invented, averaged, rounded up or given an author it did not have.
 */
import type { BeamBusinessProfile, ProfileTestimonial } from './beamProfileContent'

export type ReviewKind = 'review' | 'success_story' | 'quote'

export interface ReviewRecord {
  /** Stable across runs: the same text from the same page is the same id, so a permission stays with it. */
  id: string
  kind: ReviewKind
  text: string
  author?: string
  rating?: number
  date?: string
  /** Product or service it is about, when the page said. */
  about?: string
  sourceUrl: string
  /** Whether a named person or source stands behind it (required before it can be applied). */
  attributed: boolean
}

const clean = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()
const norm = (v: string | null | undefined): string => clean(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** A short, stable hash (djb2) so ids survive reloads and re-discovery without storing the quote twice. */
function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export const reviewId = (t: Pick<ProfileTestimonial, 'text' | 'source_url'>): string => `rv_${hash(`${norm(t.text)}|${t.source_url}`)}`

const hostOf = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

/** Every published review, quote and success story, normalised. Items with no usable text are dropped. */
export function reviewRecords(profile: BeamBusinessProfile | null | undefined): ReviewRecord[] {
  const seen = new Set<string>()
  const out: ReviewRecord[] = []
  for (const t of profile?.testimonials ?? []) {
    const text = clean(t.text)
    if (!text || !/^https?:\/\//i.test(t.source_url ?? '')) continue
    const id = reviewId({ text, source_url: t.source_url })
    if (seen.has(id)) continue
    seen.add(id)
    const author = clean(t.author) || undefined
    const kind: ReviewKind = t.kind === 'success_story' ? 'success_story' : t.kind === 'review' ? 'review' : 'quote'
    out.push({
      id, kind, text, author,
      rating: typeof t.rating === 'number' && Number.isFinite(t.rating) ? t.rating : undefined,
      date: clean(t.date) || undefined, about: clean(t.about) || undefined, sourceUrl: t.source_url,
      // A success story is attributed to the page it appears on; a quote or review needs a named author.
      attributed: kind === 'success_story' ? true : Boolean(author),
    })
  }
  return out
}

/** Reviews that are about a named product or service (the page said so), grouped by that item. */
export function reviewsAbout(records: readonly ReviewRecord[], names: readonly string[]): ReviewRecord[] {
  const want = new Set(names.map(norm).filter(Boolean))
  return records.filter((r) => r.about && want.has(norm(r.about)))
}

/** Who to credit: the author, or the page a success story came from. */
export function attribution(r: ReviewRecord): string {
  return r.author ?? `case study on ${hostOf(r.sourceUrl)}`
}

/** The words as published, cut at a sentence end (or marked with an ellipsis) if too long. Never reworded. */
export function excerpt(text: string, max = 140): string {
  const t = clean(text)
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  if (stop >= 20) return cut.slice(0, stop + 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : max).replace(/[,;:\s]+$/, '')}…`
}

/** "“Fresh and grassy.” — Ana" (plus the rating only when the review published one, with no scale assumed). Null when it cannot be credited. */
export function reviewLine(r: ReviewRecord, max = 140): string | null {
  if (!r.attributed) return null
  const rating = typeof r.rating === 'number' ? ` (rated ${r.rating})` : ''
  return `“${excerpt(r.text, max)}” — ${attribution(r)}${rating}`
}

/** The site's own published average, worded as the site states it and credited to the site. Null when none is published. */
export function ratingLine(profile: BeamBusinessProfile | null | undefined): string | null {
  const r = profile?.rating_summary
  if (!r || typeof r.value !== 'number' || !/^https?:\/\//i.test(r.source_url ?? '')) return null
  const best = r.best ? ` out of ${r.best}` : ''
  const count = r.count ? ` from ${r.count} reviews` : ''
  return `Rated ${r.value}${best}${count}, as published on ${hostOf(r.source_url)}`
}

export const permissionLabel = (r: ReviewRecord): string => (r.kind === 'success_story' ? 'I have permission to use this customer story' : 'I have permission to quote this')
