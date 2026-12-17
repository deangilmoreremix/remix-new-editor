/**
 * Combine what two discovery stages found about the same business (for example the quick free read and the deep
 * Scrapling run) into one profile, instead of throwing the first result away.
 *
 * Rules:
 *  - The first profile ("base") wins on any single value it already has; the second only fills gaps.
 *  - Lists are joined and de-duplicated by a normalized key. For a duplicate, the base item is kept and any detail it
 *    lacks (a price, a photo) is filled from the other, so no source or method is lost or invented.
 *  - Every item keeps its own source_url and method. Nothing is rewritten, so nothing can be fabricated here.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { cleanProfileTypes, hostOf } from './savedProfile'

type Obj = Record<string, unknown>
const norm = (v: unknown): string => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
const empty = (v: unknown): boolean => v == null || v === '' || (Array.isArray(v) && v.length === 0)

/** Which field makes two list items "the same fact". */
const KEY: Record<string, (i: Obj) => string> = {
  products: (i) => norm(i.name),
  services: (i) => norm(i.name),
  offers: (i) => norm(i.text),
  ctas: (i) => norm(i.url),
  testimonials: (i) => norm(i.text),
  selling_points: (i) => norm(i.text),
  faqs: (i) => norm(i.question),
  events: (i) => norm(i.name) + '|' + norm(i.start_date),
  opening_hours: (i) => norm(i.day),
  locations: (i) => norm(i.address) || norm(i.location_id),
  video_items: (i) => norm(i.url),
  history: (i) => norm(i.text),
  people: (i) => norm(i.name),
}

function fillGaps(base: Obj, extra: Obj): Obj {
  const out: Obj = { ...base }
  for (const [k, v] of Object.entries(extra)) if (empty(out[k]) && !empty(v)) out[k] = v
  return out
}

function mergeList(name: string, a: unknown, b: unknown): Obj[] | undefined {
  const keyOf = KEY[name]
  const left = (Array.isArray(a) ? a : []) as Obj[]
  const right = (Array.isArray(b) ? b : []) as Obj[]
  if (!left.length && !right.length) return undefined
  const out = new Map<string, Obj>()
  for (const item of left) if (item && keyOf(item)) out.set(keyOf(item), item)
  for (const item of right) {
    if (!item || !keyOf(item)) continue
    const k = keyOf(item)
    out.set(k, out.has(k) ? fillGaps(out.get(k)!, item) : item)
  }
  return [...out.values()]
}

const unique = (a: unknown, b: unknown): string[] | undefined => {
  const all = [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].filter((x): x is string => typeof x === 'string' && x.length > 0)
  return all.length ? [...new Set(all)] : undefined
}

export function mergeProfiles(
  base: BeamBusinessProfile | null | undefined,
  extra: BeamBusinessProfile | null | undefined,
): BeamBusinessProfile | null {
  if (!base && !extra) return null
  if (!base) return extra ?? null
  if (!extra) return base
  const out: Obj = fillGaps(base as Obj, extra as Obj)
  for (const name of Object.keys(KEY)) {
    const merged = mergeList(name, (base as Obj)[name], (extra as Obj)[name])
    if (merged) out[name] = merged
  }
  const videos = unique((base as Obj).videos, (extra as Obj).videos)
  if (videos) out.videos = videos
  const social = { ...((extra.social_profiles ?? {}) as Obj), ...((base.social_profiles ?? {}) as Obj) }
  if (Object.keys(social).length) out.social_profiles = social
  if (base.brand || extra.brand) {
    const b = fillGaps((base.brand ?? {}) as Obj, (extra.brand ?? {}) as Obj)
    for (const k of ['palette', 'logo_variants']) {
      const u = unique((base.brand as Obj | null | undefined)?.[k], (extra.brand as Obj | null | undefined)?.[k])
      if (u) b[k] = u
    }
    out.brand = b
  }
  return out as BeamBusinessProfile
}

/**
 * What a finished discovery run becomes when this website was already researched in this session (an earlier run, another
 * category choice, or the saved profile that was opened). The new run wins on any value it has; whatever it did not reach
 * is kept from before, so running again with a different choice of categories adds to the profile instead of replacing it.
 * A different website never mixes: the new profile is used as is.
 */
export function combineSameSite(
  previous: BeamBusinessProfile | null | undefined,
  fresh: BeamBusinessProfile | null | undefined,
): BeamBusinessProfile | null {
  if (!fresh) return null // a run that found no profile clears it, as before: it cannot be known which site the earlier one was for
  fresh = cleanProfileTypes(fresh) // a field of the wrong type is removed here, once, so no screen downstream has to guard against it
  if (!previous) return fresh
  const a = hostOf(previous.website)
  const b = hostOf(fresh.website)
  return a && a === b ? mergeProfiles(fresh, previous) : fresh
}
