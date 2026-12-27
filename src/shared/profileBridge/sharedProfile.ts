/**
 * The shared business profile (VP-012), host side. Pure and deterministic: no storage, no network.
 *
 *   buildSharedPayload(vpProfile)          the typed payload other tools may read: ONLY what the owner approved in Video Pages (facts, branches,
 *                                          quotes with permission, pictures with a rights decision), stripped of every discovery-only field.
 *                                          The same shape and rules are checked on the way in by validateSharedPayload (Video Outreach's own copy).
 *   contactRecordFrom(payload, contact)    the Personalization / Video Outreach contact fields for one prospect (name, phone, address, logo, a permitted quote ...)
 *   previewSave(existing, incoming, ...)   what saving would change in a profile that already exists, field by field, and who wins when both sides edited
 *
 * Conflict rule (both sides edited since the last hand-off): a field the owner typed by hand wins over one that was only read from a website; when neither
 * (or both) was typed, the newer write wins. Every decision is returned in the diff so the owner can see it before anything is written.
 */
import { approvedView } from '../../lib/landingPages/enhance/approvedView.js'
import { sanitizeSavedProfile, safeProfileUrl } from '../../lib/landingPages/enhance/savedProfile.js'
import { hostOf, validateSharedPayload, contactFieldsFrom, SHARED_KIND, SHARED_VERSION } from '../../lib/landingPages/enhance/sharedProfileContract.js'

type Rec = Record<string, any>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const val = (f: any): string => (f && typeof f === 'object' && typeof f.value === 'string' ? f.value : '')
const src = (prov: any) => ({ url: safeProfileUrl(rec(prov).sourceUrl), observedAt: typeof rec(prov).observedAt === 'string' ? rec(prov).observedAt : '' })

export { validateSharedPayload, SHARED_KIND, SHARED_VERSION }

/** Identity of a business for sharing: the normalised website host. Two spellings of one site match; two businesses never do. */
export const businessIdentity = (website: unknown): string => hostOf(typeof website === 'string' ? website : '')

/**
 * The typed payload from a Video Pages profile (the owner's reviewed copy). Returns null without a public website.
 * Everything unapproved, rejected, un-permitted or without a rights decision is left out here AND removed again by validateSharedPayload.
 */
export function buildSharedPayload(profileIn: unknown, opts: { now?: string } = {}): Rec | null {
  const clean = sanitizeSavedProfile(profileIn)
  if (!clean || !clean.website) return null
  const p = approvedView(clean) as Rec
  const biz = rec(p.business)
  const logoId = rec(p.brand).logoId
  const raw = {
    kind: SHARED_KIND, v: SHARED_VERSION, host: hostOf(clean.website), website: clean.website, revision: clean.revision, updatedAt: opts.now ?? new Date().toISOString(),
    business: { name: val(biz.name), industry: val(biz.industry), tagline: val(biz.tagline), description: val(biz.description), phone: val(biz.phone), email: val(biz.email), address: val(biz.address), hours: val(biz.hours) },
    locations: list(p.locations).map((l) => ({ ...l, source: src(l.provenance) })),
    testimonials: list(p.testimonials).map((t) => ({ id: t.id, quote: t.quote, approved: t.approved, permission: t.permission, platform: t.platform, platformPermission: t.platformPermission, by: t.by, role: t.authorRole, company: t.authorCompany, date: t.date, rating: t.rating, edited: t.edited, source: src(t.provenance) })),
    assets: list(p.assets).map((a) => ({ id: a.id, url: a.url, approved: a.approved, rights: a.rights, rejected: a.rejected, category: a.category, alt: a.alt, isLogo: a.id === logoId || a.isSiteLogo === true, source: src(a.provenance) })),
    offers: list(p.offers).map((o) => ({ id: o.id, name: o.name, approved: o.approved, endsAt: o.endsAt })),
    brand: { colors: rec(p.brand).colors, fonts: rec(p.brand).fonts, logoUrl: list(p.assets).find((a) => a.id === logoId)?.url, tagline: val(biz.tagline) },
  }
  return validateSharedPayload(raw)
}

/** The fields for one prospect's contact record (see contactFieldsFrom in Video Outreach's sharedProfile.js). Nothing here is a destination link. */
export const contactRecordFrom = (payload: unknown, contact: Rec = {}) => contactFieldsFrom(payload, contact)

// ---------------------------------------------------------------------------------------------------------------
// conflicts

export interface SaveChange { path: string; kind: 'added' | 'changed' | 'removed'; mine: string; theirs: string; winner: 'mine' | 'theirs'; why: 'manual-edit' | 'newer' | 'only-here' }


/**
 * What saving `incoming` (a Beam-shaped hand-off from Video Pages) over `existing` (the saved profile of the same business) would change, with the winner of
 * each clash. `mineManual` lists the Video Pages paths the owner typed by hand; `existingManual` the facts the other side marked as typed (method "manual").
 * `otherEditedAfter` tells whether the saved copy was written by the other side after Video Pages' last hand-off.
 */
export function previewSave(existingIn: unknown, incomingIn: unknown, opts: { mineManual?: string[]; otherEditedAfter?: boolean; mineUpdatedAt?: string; theirsUpdatedAt?: string } = {}): { status: 'new' | 'same' | 'update' | 'conflict'; changes: SaveChange[] } {
  const ex = rec(existingIn); const inc = rec(incomingIn)
  if (!Object.keys(ex).length) return { status: 'new', changes: [] }
  const manual = new Set(opts.mineManual || [])
  const newer = Date.parse(opts.mineUpdatedAt || '') >= Date.parse(opts.theirsUpdatedAt || '') ? 'mine' : 'theirs'
  const changes: SaveChange[] = []
  const compare = (path: string, theirs: string, mine: string, theirsManual: boolean, mineIsManual: boolean) => {
    if (theirs === mine) return
    if (!theirs) { changes.push({ path, kind: 'added', mine, theirs, winner: 'mine', why: 'only-here' }); return }
    if (!mine) { changes.push({ path, kind: 'removed', mine, theirs, winner: 'theirs', why: 'only-here' }); return }
    const winner = mineIsManual && !theirsManual ? 'mine' : theirsManual && !mineIsManual ? 'theirs' : newer
    changes.push({ path, kind: 'changed', mine, theirs, winner, why: mineIsManual !== theirsManual ? 'manual-edit' : 'newer' })
  }
  const scalar = (f: any) => (typeof f === 'string' ? f : val(f))
  const scalarKeys: [string, string][] = [['business.name', 'name'], ['business.industry', 'category'], ['business.address', 'address'], ['business.phone', 'phone'], ['business.email', 'email'], ['business.description', 'about_text']]
  for (const [path, key] of scalarKeys) compare(path, scalar(ex[key]), scalar(inc[key]), rec(ex[key]).method === 'manual', manual.has(path))
  const keyOf = (l: Rec) => String(l.location_id || l.address || l.name || '').toLowerCase()
  for (const section of ['locations'] as const) {
    const theirsMap = new Map(list(ex[section]).map((l) => [keyOf(l), l]))
    for (const l of list(inc[section])) {
      const t = theirsMap.get(keyOf(l))
      if (!t) { changes.push({ path: `${section}.${l.name || l.address}`, kind: 'added', mine: String(l.address || l.name), theirs: '', winner: 'mine', why: 'only-here' }); continue }
      for (const f of ['phone', 'address', 'hours', 'email'] as const) compare(`${section}.${l.name || l.address}.${f}`, String(t[f] || ''), String(l[f] || ''), false, manual.has(`${section}.${l.location_id}`))
    }
  }
  if (!changes.length) return { status: 'same', changes }
  const clash = changes.some((c) => c.kind === 'changed') && !!opts.otherEditedAfter
  return { status: clash ? 'conflict' : 'update', changes }
}

export type Resolve = 'auto' | 'mine' | 'theirs'

/**
 * Lay the decisions of previewSave over a merged Beam profile: with 'mine' every clash goes to Video Pages, with 'theirs' to the saved copy, with 'auto' each
 * clash goes to its winner. Only the fields previewSave compares are touched; everything else stays as the merge made it.
 */
export function applyResolution(mergedIn: unknown, existingIn: unknown, incomingIn: unknown, changes: SaveChange[], resolve: Resolve = 'auto'): Rec {
  const merged: Rec = { ...rec(mergedIn) }
  const ex = rec(existingIn); const inc = rec(incomingIn)
  const winnerOf = (c: SaveChange) => (resolve === 'auto' ? c.winner : resolve)
  const scalarMap: Record<string, string> = { 'business.name': 'name', 'business.industry': 'category', 'business.address': 'address', 'business.phone': 'phone', 'business.email': 'email', 'business.description': 'about_text' }
  for (const c of changes) {
    const key = scalarMap[c.path]
    if (!key || c.kind === 'added') continue
    merged[key] = winnerOf(c) === 'theirs' ? ex[key] : inc[key]
  }
  // Branches the owner changed in Video Pages replace the saved copy's version of the same branch (the merge alone keeps the older one).
  const keyOf = (l: Rec) => String(l.location_id || l.address || l.name || '').toLowerCase()
  const byKey = new Map(list(ex.locations).map((l) => [keyOf(l), l]))
  const hasChange = (l: Rec) => changes.some((c) => c.path.startsWith(`locations.${l.name || l.address}.`))
  const locs = list(merged.locations).map((l) => {
    const mine = list(inc.locations).find((m) => keyOf(m) === keyOf(l)); const theirs = byKey.get(keyOf(l))
    if (!mine || !theirs || !hasChange(mine)) return l
    const wins = changes.filter((c) => c.path.startsWith(`locations.${mine.name || mine.address}.`) && c.kind === 'changed').map(winnerOf)
    return wins.length && wins.every((w) => w === 'theirs') ? theirs : { ...theirs, ...mine }
  })
  if (locs.length) merged.locations = locs
  // The payload other tools read (video_pages.shared) must agree with the winners: where the saved copy won, its value is what is shared.
  const vp = rec(merged.video_pages); const sh = rec(vp.shared)
  if (Object.keys(sh).length) {
    const business: Rec = { ...rec(sh.business) }
    const sharedLocs = list(sh.locations).map((l) => ({ ...l }))
    for (const c of changes) {
      if (c.kind !== 'changed' || winnerOf(c) !== 'theirs') continue
      const m = /^business\.(name|industry|address|phone|email|description)$/.exec(c.path)
      if (m) { business[m[1]] = c.theirs; continue }
      const lm = /^locations\.(.+)\.(phone|address|hours|email)$/.exec(c.path)
      if (lm) for (const l of sharedLocs) if (String(l.name || l.address) === lm[1]) l[lm[2]] = c.theirs
    }
    merged.video_pages = { ...vp, shared: { ...sh, business, locations: sharedLocs } }
  }
  return merged
}
