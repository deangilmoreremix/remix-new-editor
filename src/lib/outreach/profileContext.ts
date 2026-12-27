/**
 * Video Outreach: what a campaign for one business can pick up from that business's saved profile, with no new crawl.
 * A thin read-only adapter over the profile bridge: it never writes, never sends anything to a server and never
 * reaches the public side. Only what the owner stands behind is returned: the identity and brand facts, plus offers
 * the owner approved in Video Pages. Customer quotes are never returned. The values are about the SENDER's own
 * business, so they are named `my_*` and never collide with the recipient merge tags (company, firstname ... in ./merge.ts).
 */
import { findSavedProfile, savedProfilesFor, describeAge, type SavedProfileEntry, type ListOptions } from '../../shared/profileBridge/savedProfileStore'
import { brandKitFromBeam } from '../../shared/profileBridge/profileBridge'
import { hashId } from '../landingPages/enhance/businessProfile.js'

export interface OutreachBusinessContext {
  host: string
  website: string
  /** ready-made values about the sender's business: my_company, my_website, my_industry, my_phone, my_email */
  fields: Record<string, string>
  brand: { colors: string[]; logoUrl: string; tagline: string }
  /** Offers the owner approved (Video Pages hand-off only). */
  offers: string[]
  /** Selling points the owner approved in Video Pages (hand-off only; never what a crawler found and nobody checked). */
  sellingPoints: string[]
  /** Calls to action (links the business itself uses) the owner approved in Video Pages. */
  ctas: { text: string; url: string; intent: string }[]
  freshness: string
  /** ISO date the profile was saved (lets the studio judge freshness itself). */
  savedAt: string
  stale: boolean
  /** Saved on this device before owners were recorded. */
  deviceLocal: boolean
}

const trim = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')

export function outreachContextFrom(entry: SavedProfileEntry): OutreachBusinessContext {
  const p = entry.profile as any
  const kit = brandKitFromBeam(p, { website: entry.website })
  const approvedItems = new Set<string>(Array.isArray(p?.video_pages?.approvedItems) ? p.video_pages.approvedItems : [])
  const fields: Record<string, string> = {}
  const put = (k: string, v: string) => { if (v) fields[k] = v }
  put('my_company', trim(p?.name, 120) || entry.clientName)
  put('my_website', entry.website)
  put('my_industry', trim(p?.category, 80))
  put('my_phone', trim(p?.phone?.value, 40))
  put('my_email', trim(p?.email?.value, 254))
  // Offers reach a campaign only when the owner approved them in Video Pages (an offer found by a crawler may be expired or not theirs).
  const offers = (Array.isArray(p?.offers) ? p.offers : [])
    .filter((o: any) => o?.text && approvedItems.has(`offer-${hashOffer(o.text)}`))
    .map((o: any) => trim(o.text, 120)).slice(0, 5)
  const sellingPoints = (Array.isArray(p?.selling_points) ? p.selling_points : [])
    .filter((x: any) => x?.text && approvedItems.has(`sell-${hashId(trim(x.text, 180).toLowerCase())}`))
    .map((x: any) => trim(x.text, 180)).slice(0, 5)
  const ctas = (Array.isArray(p?.ctas) ? p.ctas : [])
    .filter((x: any) => typeof x?.url === 'string' && /^https:\/\//i.test(x.url) && approvedItems.has(`cta-${hashId(x.url)}`))
    .map((x: any) => ({ text: trim(x.text, 80), url: x.url, intent: trim(x.intent, 20) || 'other' })).slice(0, 3)
  return {
    host: entry.host, website: entry.website, fields,
    brand: { colors: kit?.colors || [], logoUrl: kit?.logoUrl || '', tagline: kit?.tagline || '' },
    offers, sellingPoints, ctas, freshness: describeAge(entry), savedAt: entry.savedAt, stale: entry.stale, deviceLocal: entry.deviceLocal,
  }
}

const hashOffer = (text: string) => hashId(`offer:${trim(text, 120).toLowerCase()}`)

/** The saved business for this user and website, for a campaign about that business. */
export function outreachContextFor(ownerId: string | null | undefined, website: string, opts: ListOptions = { includeDeviceLocal: true }): OutreachBusinessContext | null {
  const e = findSavedProfile(ownerId, website, opts)
  return e ? outreachContextFrom(e) : null
}

/** Every saved business this user can start a campaign from. */
export function outreachBusinessesFor(ownerId: string | null | undefined, opts: ListOptions = { includeDeviceLocal: true }): OutreachBusinessContext[] {
  return savedProfilesFor(ownerId, opts).map(outreachContextFrom)
}
