/**
 * Is the website we crawled really the business that was picked? Compares the searched business record (name, phone, address, city)
 * with what the website itself states. Pure and deterministic; it only ever says what matched, never guesses. "unknown" means the site
 * stated nothing to compare, which is different from a mismatch.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { isOwnedWebsite } from './websiteClassification'

export type IdentityVerdict = 'confirmed' | 'likely' | 'unknown' | 'mismatch'
export interface IdentitySignal { field: 'name' | 'phone' | 'address' | 'city'; result: 'match' | 'differs' | 'not_stated'; searched: string; found: string }
export interface IdentityCheck { verdict: IdentityVerdict; signals: IdentitySignal[]; summary: string }
export interface SearchedBusiness { name?: string | null; phone?: string | null; address?: string | null; city?: string | null }

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const words = (v: string): string[] => v.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1)
const digits = (v: string): string => v.replace(/\D/g, '')
const STOP = new Set(['the', 'and', 'inc', 'llc', 'ltd', 'co', 'company', 'corp', 'of', 'at'])

/** Two names match when every significant word of the shorter one appears in the other (word order and punctuation ignored). */
function sameName(a: string, b: string): boolean {
  const wa = words(a).filter((w) => !STOP.has(w)), wb = words(b).filter((w) => !STOP.has(w))
  if (!wa.length || !wb.length) return false
  const [short, long] = wa.length <= wb.length ? [wa, new Set(wb)] : [wb, new Set(wa)]
  return short.every((w) => long.has(w))
}

/** Phone numbers match on their last 7 digits so a country code or formatting does not matter. */
function samePhone(a: string, b: string): boolean {
  const da = digits(a), db = digits(b)
  return da.length >= 7 && db.length >= 7 && da.slice(-7) === db.slice(-7)
}

const signal = (field: IdentitySignal['field'], searched: string, found: string, ok: boolean): IdentitySignal =>
  !searched || !found ? { field, result: 'not_stated', searched, found } : { field, result: ok ? 'match' : 'differs', searched, found }

export function verifyBusinessIdentity(searched: SearchedBusiness | null | undefined, profile: BeamBusinessProfile | null | undefined): IdentityCheck {
  const s = { name: clean(searched?.name), phone: clean(searched?.phone), address: clean(searched?.address), city: clean(searched?.city) }
  const f = {
    name: clean(profile?.name),
    phone: clean(profile?.phone?.value) || clean(profile?.locations?.find((l) => clean(l.phone))?.phone),
    address: [clean(profile?.address), ...(profile?.locations ?? []).map((l) => clean(l.address))].filter(Boolean).join(' | '),
    city: [clean(profile?.address), ...(profile?.locations ?? []).map((l) => `${clean(l.city)} ${clean(l.address)}`)].join(' | '),
  }
  const signals: IdentitySignal[] = [
    signal('name', s.name, f.name, sameName(s.name, f.name)),
    signal('phone', s.phone, f.phone, samePhone(s.phone, f.phone)),
    signal('address', s.address, f.address, words(s.address).filter((w) => /\d/.test(w) || w.length > 3).slice(0, 4).every((w) => words(f.address).includes(w))),
    signal('city', s.city, f.city, words(f.city).includes(words(s.city).join(' ')) || words(s.city).every((w) => words(f.city).includes(w))),
  ]
  const match = signals.filter((x) => x.result === 'match').map((x) => x.field)
  const differs = signals.filter((x) => x.result === 'differs').map((x) => x.field)
  // A different name or phone is the strongest sign this is another business; a missing city or address on the site proves nothing.
  const verdict: IdentityVerdict =
    differs.includes('name') && (differs.includes('phone') || !match.length) ? 'mismatch'
    : match.includes('phone') && match.includes('name') ? 'confirmed'
    : match.length >= 2 && !differs.length ? 'confirmed'
    : match.length >= 1 && !differs.includes('name') ? 'likely'
    : differs.length && !match.length ? 'mismatch'
    : 'unknown'
  const say = (list: string[]) => list.join(' and ')
  const summary =
    verdict === 'confirmed' ? `The website matches the business you picked (${say(match)}).`
    : verdict === 'likely' ? `The website looks like the business you picked (${say(match)} match; the rest was not stated).`
    : verdict === 'mismatch' ? `The website may be a different business: ${say(differs)} do not match what you picked. Check the address before using it.`
    : 'The website did not state enough (name, phone, address) to check it against the business you picked.'
  return { verdict, signals, summary }
}

type Selected = SearchedBusiness & { id: string; website?: string | null; picked?: SearchedBusiness }

const host = (url: string | null | undefined): string => {
  try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(clean(url)) ? clean(url) : `https://${clean(url)}`).hostname.replace(/^www\./, '') } catch { return '' }
}

/** The search result that `website` belongs to, or undefined when the person typed a website of their own. A result with no site of its own takes any. */
export function pickForWebsite(selected: Selected | null | undefined, website: string): SearchedBusiness | undefined {
  if (!selected) return undefined
  const typed = selected.id.startsWith('url:')
  if ((typed || isOwnedWebsite(selected.website)) && host(selected.website) !== host(website)) return undefined
  if (typed) return selected.picked
  return { name: selected.name, phone: selected.phone, address: selected.address, city: selected.city }
}

/**
 * The check for the business that is selected now, or null when there is nothing to check. A record made from a typed website (`url:` id)
 * carries the web address as a placeholder name: nobody picked that name, so only a search result picked before it is compared.
 */
export function identityOfPick(selected: Selected | null | undefined, profile: BeamBusinessProfile | null | undefined): IdentityCheck | null {
  const picked = selected?.id.startsWith('url:') ? selected.picked : selected
  return picked && profile ? verifyBusinessIdentity(picked, profile) : null
}
