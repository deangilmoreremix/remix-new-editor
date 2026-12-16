/**
 * Manual corrections to what the website told us. A customer can fix a wrong price, product name, offer or slogan in the found
 * content, and that correction wins over the website's words, survives a refresh of the same website and is saved with the business.
 * Pure and deterministic. Each edit remembers the ORIGINAL wording it replaced, so applying the same edits to a fresh crawl of
 * the same site lands on the same rows; if the site changed the wording, the edit simply no longer matches and is left out.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { hostOf } from './savedProfile'

export type EditKind = 'about' | 'slogan' | 'headline' | 'product' | 'service' | 'offer' | 'selling_point' | 'cta' | 'faq_answer'
export interface ProfileEdit { kind: EditKind; /** The website's own wording (for a question and answer: the question). */ original: string; value: string }

const norm = (v: string): string => v.replace(/\s+/g, ' ').trim().toLowerCase()
const MAX_LEN = 600

export const editId = (e: Pick<ProfileEdit, 'kind' | 'original'>): string => `${e.kind}:${norm(e.original)}`

/** Add, replace or remove one edit. Putting the original wording back, or an empty value, removes it. */
export function upsertEdit(edits: readonly ProfileEdit[], next: ProfileEdit): ProfileEdit[] {
  const value = next.value.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN)
  const rest = edits.filter((e) => editId(e) !== editId(next))
  if (!value || norm(value) === norm(next.original)) return rest
  return [...rest, { kind: next.kind, original: next.original, value }]
}

type Edited = { edited?: boolean; edited_from?: string; method?: string }

/** `edited` rows say so, and keep the website's wording in `edited_from` so a second edit still targets the right row. */
function mark<T extends object>(item: T, from: string, patch: Partial<T>): T {
  return { ...item, ...patch, edited: true, edited_from: from, method: 'edited', confidence: 1 } as T & Edited
}

export function applyProfileEdits(profile: BeamBusinessProfile | null, edits: readonly ProfileEdit[]): BeamBusinessProfile | null {
  if (!profile || edits.length === 0) return profile
  const by = new Map(edits.map((e) => [editId(e), e]))
  const get = (kind: EditKind, original: string | null | undefined) => (original ? by.get(`${kind}:${norm(original)}`) : undefined)
  const next: BeamBusinessProfile = { ...profile }
  const edited: string[] = []
  const originals: { about?: string; slogan?: string; headline?: string } = {}

  const about = get('about', profile.about_text)
  if (about) { next.about_text = about.value; edited.push('about_text'); originals.about = about.original }
  if (profile.brand) {
    const slogan = get('slogan', profile.brand.slogan), headline = get('headline', profile.brand.headline)
    if (slogan || headline) {
      next.brand = { ...profile.brand, ...(slogan ? { slogan: slogan.value } : {}), ...(headline ? { headline: headline.value } : {}) }
      if (slogan) { edited.push('slogan'); originals.slogan = slogan.original }
      if (headline) { edited.push('headline'); originals.headline = headline.original }
    }
  }
  const items = <T extends { source_url: string }>(list: readonly T[] | null | undefined, kind: EditKind, text: (t: T) => string | null | undefined, put: (t: T, v: string) => Partial<T>): T[] | null | undefined =>
    list?.map((it) => { const from = (it as Edited).edited_from ?? text(it); const e = get(kind, from); return e ? mark(it, from ?? '', put(it, e.value)) : it })
  next.products = items(profile.products, 'product', (p) => p.name, (_p, v) => ({ name: v })) ?? profile.products
  next.services = items(profile.services, 'service', (p) => p.name, (_p, v) => ({ name: v })) ?? profile.services
  next.offers = items(profile.offers, 'offer', (o) => o.text, (_o, v) => ({ text: v })) ?? profile.offers
  next.selling_points = items(profile.selling_points, 'selling_point', (s) => s.text, (_s, v) => ({ text: v })) ?? profile.selling_points
  next.ctas = items(profile.ctas, 'cta', (c) => c.text, (_c, v) => ({ text: v })) ?? profile.ctas
  next.faqs = items(profile.faqs, 'faq_answer', (f) => f.question, (_f, v) => ({ answer: v })) ?? profile.faqs
  return edited.length ? { ...next, edited_fields: edited, edited_originals: originals } : next
}

/** The website's own wording for a row that may already be edited: edit against that, never against an earlier edit. */
export const originalOf = (row: { edited_from?: string | null }, shown: string): string => (row.edited_from ? row.edited_from : shown)

/** Edits belong to one website (its host, so www and the bare name are the same site): the profile's own website, else its name. Empty when there is nothing to tie them to. */
export const profileEditKey = (p: BeamBusinessProfile | null | undefined): string => hostOf(p?.website) || (p?.name || '').toString().trim().toLowerCase()
