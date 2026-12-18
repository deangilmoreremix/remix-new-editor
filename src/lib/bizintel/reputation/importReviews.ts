/**
 * Reviews a person pastes or loads from a CSV. Parsed in the browser; nothing here uploads anything.
 */
import type { ReviewItem } from './reputationIntel'

export const MAX_IMPORTED_REVIEWS = 500
export const MAX_REVIEW_CHARS = 2000

const clean = (v: string): string => v.replace(/\s+/g, ' ').trim()

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export const importedId = (text: string, n: number): string => `imp_${hash(clean(text).toLowerCase())}_${n}`

/** RFC 4180 style CSV: quoted fields, doubled quotes, commas and line breaks inside quotes, CRLF, and a BOM. */
export function parseCsv(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  if (!text.trim()) return []
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = delimiter ?? (['\t', ';', ','].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0])
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1 } else inQuotes = false
      } else field += c
    } else if (c === '"' && field === '') inQuotes = true
    else if (c === delim) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1
      row.push(field); field = ''
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows
}

const TEXT_HEADS = ['review', 'review text', 'text', 'comment', 'comments', 'content', 'body', 'feedback', 'message', 'testimonial', 'description']
const RATING_HEADS = ['rating', 'stars', 'star rating', 'score']
const AUTHOR_HEADS = ['author', 'name', 'reviewer', 'customer', 'user', 'reviewer name']
const DATE_HEADS = ['date', 'created', 'created at', 'time', 'reviewed at', 'published']

const findCol = (header: string[], names: string[]): number => {
  const h = header.map((x) => x.trim().toLowerCase())
  for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i }
  return -1
}

const toRating = (v: string | undefined): number | undefined => {
  if (!v) return undefined
  const m = /(\d+(?:[.,]\d+)?)/.exec(v)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : undefined
}

export interface ImportResult {
  reviews: ReviewItem[]
  skipped: number
  truncated: boolean
  notes: string[]
}

function finish(items: Array<Omit<ReviewItem, 'id' | 'source'>>, notes: string[]): ImportResult {
  const seen = new Set<string>()
  const reviews: ReviewItem[] = []
  let skipped = 0
  for (const it of items) {
    const text = clean(it.text).slice(0, MAX_REVIEW_CHARS)
    const key = text.toLowerCase()
    if (!text || seen.has(key)) { skipped += 1; continue }
    seen.add(key)
    reviews.push({ ...it, text, id: importedId(text, reviews.length), source: 'imported' })
  }
  const truncated = reviews.length > MAX_IMPORTED_REVIEWS
  if (truncated) notes.push(`Only the first ${MAX_IMPORTED_REVIEWS} reviews were kept.`)
  return { reviews: reviews.slice(0, MAX_IMPORTED_REVIEWS), skipped, truncated, notes }
}

/** A CSV with a header row is mapped by column name; without a header the longest column is taken as the review text. */
export function importCsvReviews(csv: string): ImportResult {
  const rows = parseCsv(csv)
  if (!rows.length) return { reviews: [], skipped: 0, truncated: false, notes: ['The file is empty.'] }
  const notes: string[] = []
  const tCol = findCol(rows[0], TEXT_HEADS)
  const hasHeader = tCol >= 0
  let textCol = tCol
  const body = hasHeader ? rows.slice(1) : rows
  if (!hasHeader) {
    const widths = new Map<number, number>()
    for (const r of body.slice(0, 50)) r.forEach((f, i) => widths.set(i, (widths.get(i) ?? 0) + f.length))
    textCol = [...widths.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
    notes.push('No header row with a review column was found, so the longest column was used as the review text.')
  }
  const rCol = hasHeader ? findCol(rows[0], RATING_HEADS) : -1
  const aCol = hasHeader ? findCol(rows[0], AUTHOR_HEADS) : -1
  const dCol = hasHeader ? findCol(rows[0], DATE_HEADS) : -1
  return finish(
    body.map((r) => ({
      text: r[textCol] ?? '',
      rating: toRating(rCol >= 0 ? r[rCol] : undefined),
      author: aCol >= 0 ? clean(r[aCol] ?? '') || undefined : undefined,
      date: dCol >= 0 ? clean(r[dCol] ?? '') || undefined : undefined,
    })),
    notes,
  )
}

/** Pasted text: blocks separated by a blank line, or one review per line. "5 stars - Great" and "Ana: Great" prefixes are read. */
export function importPastedReviews(paste: string): ImportResult {
  const text = paste.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (!text) return { reviews: [], skipped: 0, truncated: false, notes: ['Nothing was pasted.'] }
  const blocks = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split('\n')
  const items = blocks.map((b) => {
    let t = b.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()
    let rating: number | undefined
    const r = /^(\d(?:\.\d)?)\s*(?:\/\s*5|stars?|★+)?\s*[-–—:]\s+/i.exec(t) ?? /^(★{1,5})\s*[-–—:]?\s+/.exec(t)
    if (r) {
      rating = r[1].startsWith('★') ? r[1].length : toRating(r[1])
      t = t.slice(r[0].length)
    }
    let author: string | undefined
    const a = /^([A-Z][\p{L}'.-]*(?: [A-Z][\p{L}'.-]*){0,2}):\s+([\s\S]{10,})$/u.exec(t)
    if (a) { author = a[1]; t = a[2] }
    return { text: t, rating, author }
  })
  return finish(items, [])
}
