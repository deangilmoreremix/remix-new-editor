// Task 04 (VP-010 locations, VP-011 testimonials): discovery -> review decisions -> approved view -> page proposals.
import { describe, it, expect } from 'vitest'
import { normalizeDiscovery, approveProfile, removeItem, mergeRefresh, setTestimonialPermission } from '../enhance/businessProfile.js'
import { addressKey, parseHours, openNow, cleanLocation, editLocation, addLocation, mergeLocations, choosePrimary, duplicateGroups } from '../enhance/locations.js'
import { cleanTestimonial, editTestimonial, addTestimonial, setPlatformPermission, aggregateShowable, isUsable, testimonialFlags } from '../enhance/testimonials.js'
import { approvedView } from '../enhance/approvedView.js'
import { sanitizeSavedProfile } from '../enhance/savedProfile.js'
import { buildProposals } from '../enhance/profilePatch.js'
import { defaultConfig } from '../templates.js'

const S = 'https://acme.example/'
const NOW = '2026-12-01T10:00:00.000Z'
const raw = (extra = {}) => ({
  discoveredAssets: [],
  business_profile: {
    website: S, name: 'Acme', extracted_at: '2026-12-01T09:00:00Z',
    locations: [
      { name: 'Round Rock', address: '1 Main St, Round Rock, TX 78664', phone: '+1 512 555 0111', hours: 'Mon-Fri 9am-5pm', timezone: 'America/Chicago', source_url: S + 'loc', method: 'json-ld', confidence: 0.9 },
      { name: 'Round Rock again', address: '1 Main Street, Round Rock, TX 78664', source_url: S, method: 'address-block', confidence: 0.5 },
      { name: 'Austin', address: '9 Congress Ave, Austin, TX 78701', phone: 'not a phone', email: 'bad', hours: 'By appointment', map_url: 'http://insecure.test/m', source_url: S + 'austin', method: 'address-block', confidence: 0.6 },
    ],
    testimonials: [
      { quote: 'Great work, would hire again, truly.', author: 'Jane Roe', source_url: S + 'r', method: 'blockquote', confidence: 0.8 },
      { quote: 'Loved it', author: 'A Google user', platform: 'google', source_url: S, method: 'json-ld', confidence: 0.7 },
      { quote: 'Great work, would hire again, truly.', author: 'Jane Roe', source_url: S + 'again', method: 'blockquote', confidence: 0.8 },
      { quote: 'No name here', author: '', source_url: S, method: 'blockquote', confidence: 0.5 },
    ],
    ...extra,
  },
})
const base = (extra) => normalizeDiscovery(raw(extra), { websiteUrl: S, now: NOW })
const byName = (list, n) => list.find((x) => (x.name || '') === n)
const byQuote = (list, q) => list.find((x) => x.quote.startsWith(q))

describe('locations: discovery', () => {
  it('dedupes the same normalised address and keeps invalid fields empty', () => {
    const p = base()
    expect(p.locations.map((l) => l.name).sort()).toEqual(['Austin', 'Round Rock'])
    const a = byName(p.locations, 'Austin')
    expect(a.phone).toBe(''); expect(a.email).toBe(''); expect(a.mapUrl).toBe('')
    expect(a.approved).toBe(false)
    expect(p.locations.every((l) => l.sourceUrl && l.provenance?.observedAt)).toBe(true)
  })
  it('addressKey ignores case, punctuation and street-type spelling', () => {
    expect(addressKey('1 Main St., Round Rock')).toBe(addressKey('1 main street round rock'))
    expect(addressKey('')).toBe('')
  })
  it('parses opening hours only when unambiguous, otherwise shows them as published', () => {
    expect(parseHours('Mon-Fri 9am-5pm')?.days).toHaveLength(5)
    expect(parseHours('By appointment')).toBeNull()
    expect(parseHours('9-5')).toBeNull()
    const p = base()
    expect(byName(p.locations, 'Austin').hoursStructured).toBeNull()
    expect(byName(p.locations, 'Austin').hours).toBe('By appointment')
  })
  it('never computes open-now without a published time zone', () => {
    const p = base()
    const rr = byName(p.locations, 'Round Rock'); const au = byName(p.locations, 'Austin')
    expect(openNow(au, new Date('2026-12-02T15:00:00Z')).known).toBe(false)
    expect(openNow({ ...rr, timezone: '' }, new Date('2026-12-02T15:00:00Z')).known).toBe(false)
    const r = openNow(rr, new Date('2026-12-02T15:00:00Z'))   // Wed 09:00 Chicago
    expect(r.known).toBe(true); expect(r.open).toBe(true)
    expect(openNow(rr, new Date('2026-12-06T18:00:00Z')).open).toBe(false)   // Sunday
  })
})

describe('locations: review actions', () => {
  it('edit validates, add starts approved and rejects a duplicate address, merge fills gaps', () => {
    let p = base()
    const rr = byName(p.locations, 'Round Rock')
    expect(editLocation(p, rr.id, { phone: 'abc' }).error).toBeTruthy()
    const e = editLocation(p, rr.id, { phone: '+1 512 555 0199', hours: 'Mon-Fri 8am-4pm' })
    expect(e.error).toBeUndefined(); p = e.profile
    expect(byName(p.locations, 'Round Rock').phone).toMatch(/0199/); expect(p.manual[`locations.${rr.id}`]).toBe(true)
    const add = addLocation(p, { name: 'Pflugerville', address: '5 Oak Rd, Pflugerville, TX' }, { now: NOW })
    expect(add.id).toBeTruthy(); p = add.profile
    expect(p.locations.find((l) => l.id === add.id).approved).toBe(true)
    expect(addLocation(p, { name: 'Twin', address: '5 Oak Road, Pflugerville, TX' }).error).toMatch(/already/)
    expect(duplicateGroups(p.locations)).toEqual([])
  })
  it('caps the list', () => {
    let p = base()
    for (let i = 0; i < 30; i++) p = addLocation(p, { name: `B${i}`, address: `${i + 100} Long Rd, Town${i}` }).profile
    expect(p.locations.length).toBeLessThanOrEqual(20)
  })
  it('a refresh keeps edits, approvals and removals', () => {
    let p = base()
    const rr = byName(p.locations, 'Round Rock'); const au = byName(p.locations, 'Austin')
    p = approveProfile(p, [rr.id])
    p = editLocation(p, rr.id, { phone: '+1 512 555 0188' }).profile
    p = removeItem(p, 'locations', au.id)
    const next = mergeRefresh(p, base())
    expect(byName(next.locations, 'Round Rock').phone).toMatch(/0188/)
    expect(byName(next.locations, 'Round Rock').approved).toBe(true)
    expect(next.locations.some((l) => l.name === 'Austin')).toBe(false)
  })
  it('only approved locations reach the approved view, and survive the sanitiser unchanged (idempotent)', () => {
    let p = base(); const rr = byName(p.locations, 'Round Rock')
    p = approveProfile(p, [rr.id])
    expect(approvedView(p).locations.map((l) => l.name)).toEqual(['Round Rock'])
    const once = sanitizeSavedProfile(p); const twice = sanitizeSavedProfile(once)
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once))
    expect(once.locations.find((l) => l.id === rr.id).timezone).toBe('America/Chicago')
  })
  it('choosePrimary prefers the chosen branch, else the city, else nothing', () => {
    const p = base()
    const list = p.locations
    expect(choosePrimary(list, { branch: 'Austin' }).primary.name).toBe('Austin')
    expect(choosePrimary(list, { city: 'Round Rock' }).primary?.name).toBe('Round Rock')
    expect(choosePrimary(list, {}).primary).toBeNull()
  })
  it('mergeLocations drops the duplicate and remembers it', () => {
    let p = base()
    const a = byName(p.locations, 'Round Rock')
    const b = addLocation({ ...p, locations: [] }, { name: 'Other', address: 'zzz' }).profile.locations[0]
    p = { ...p, locations: [...p.locations, b] }
    const m = mergeLocations(p, a.id, b.id)
    expect(m.locations.some((l) => l.id === b.id)).toBe(false)
  })
})

describe('testimonials', () => {
  it('discovers verbatim, dedupes, starts unapproved and unconfirmed, flags anonymous and third-party', () => {
    const p = base()
    expect(p.testimonials).toHaveLength(3)
    expect(p.testimonials.every((t) => t.approved === false && t.permission === 'unconfirmed')).toBe(true)
    expect(testimonialFlags(byQuote(p.testimonials, 'Loved'))).toContain('third_party')
    expect(testimonialFlags(byQuote(p.testimonials, 'No name'))).toContain('anonymous')
  })
  it('needs approval AND permission (and the platform permission for a third-party review)', () => {
    let p = base()
    const own = byQuote(p.testimonials, 'Great'); const g = byQuote(p.testimonials, 'Loved')
    p = approveProfile(p, [own.id, g.id])
    expect(approvedView(p).testimonials).toHaveLength(0)   // approved but no permission
    p = setTestimonialPermission(p, own.id, true); p = setTestimonialPermission(p, g.id, true)
    expect(approvedView(p).testimonials.map((t) => t.quote)).toEqual([own.quote])   // google review still needs the platform permission
    p = setPlatformPermission(p, g.id, true)
    expect(approvedView(p).testimonials).toHaveLength(2)
    p = setTestimonialPermission(p, own.id, false)
    expect(approvedView(p).testimonials.map((t) => t.id)).toEqual([g.id])
    expect(isUsable(p.testimonials.find((t) => t.id === own.id))).toBe(false)
  })
  it('a quote can only be shortened, is marked edited, keeps the original, and can never be reworded', () => {
    const p = base(); const t = byQuote(p.testimonials, 'Great')
    expect(editTestimonial(p, t.id, { quote: 'Fantastic work, hire them' }).error).toBeTruthy()
    const e = editTestimonial(p, t.id, { quote: 'Great work' }); expect(e.error).toBeUndefined()
    const s = e.profile.testimonials.find((x) => x.id === t.id)
    expect(s.quote).toBe('Great work'); expect(s.edited).toBe(true); expect(s.originalQuote).toBe(t.quote)
    const back = editTestimonial(e.profile, t.id, { quote: t.quote }).profile.testimonials.find((x) => x.id === t.id)
    expect(back.edited).toBeFalsy()
  })
  it('add starts unapproved, a refresh keeps edits and removals', () => {
    let p = base(); const t = byQuote(p.testimonials, 'Great'); const g = byQuote(p.testimonials, 'Loved')
    const add = addTestimonial(p, { quote: 'Typed by owner', by: 'Sam' }, { now: NOW }); p = add.profile
    const mine = p.testimonials.find((x) => x.id === add.id)
    expect(mine.approved).toBe(false); expect(mine.permission).toBe('unconfirmed')
    p = editTestimonial(p, t.id, { quote: 'Great work' }).profile
    p = removeItem(p, 'testimonials', g.id)
    const next = mergeRefresh(p, base())
    expect(byQuote(next.testimonials, 'Great work').edited).toBe(true)
    expect(next.testimonials.some((x) => x.quote === 'Loved it')).toBe(false)
    expect(next.testimonials.some((x) => x.quote === 'Typed by owner')).toBe(true)
  })
  it('caps the list', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ quote: `Quote number ${i} is long enough`, author: `P${i}`, source_url: S, method: 'blockquote', confidence: 0.5 }))
    expect(base({ testimonials: many }).testimonials.length).toBeLessThanOrEqual(12)
  })
  it('an aggregate rating is shown only with its count and source, as published', () => {
    expect(aggregateShowable({ value: 4.8, best: 5, reviewCount: 120, sourceName: 'Google' })).toBe(true)
    expect(aggregateShowable({ value: 4.8, best: 5, sourceName: 'Google' })).toBe(false)
    expect(aggregateShowable({ value: 4.8, best: 5, reviewCount: 10 })).toBe(false)
    expect(aggregateShowable({ value: 6, best: 5, reviewCount: 10, sourceName: 'X' })).toBe(false)
    let p = base({ ratings: [{ value: 4.8, best: 5, reviewCount: 120, sourceName: 'Google' }, { value: 5, best: 5, sourceName: 'Nowhere' }] })
    expect(p.ratings).toHaveLength(2)
    p = approveProfile(p, p.ratings.map((r) => r.id))
    expect(approvedView(p).ratings).toHaveLength(1)
    expect(approvedView(p).ratings[0].value).toBe(4.8)
  })
  it('cleanTestimonial drops invalid ratings and never invents an author', () => {
    const t = cleanTestimonial({ quote: 'Nice', by: '', rating: { value: 9, best: 5 } })
    expect(t.by).toBe(''); expect(t.rating).toBeNull()
  })
})

describe('old worker output', () => {
  it('maps a worker payload without the new fields', () => {
    const old = { business_profile: { website: S, name: 'Old Co', locations: [{ name: 'HQ', address: '2 Elm St, Dallas, TX', source_url: S, method: 'json-ld' }], testimonials: [{ quote: 'Fine', author: 'Al', source_url: S, method: 'blockquote' }] } }
    const p = normalizeDiscovery(old, { websiteUrl: S, now: NOW })
    expect(p.locations).toHaveLength(1); expect(p.testimonials).toHaveLength(1)
    expect(p.locations[0].hoursStructured).toBeNull()
  })
})

describe('page proposals', () => {
  const cfg = () => defaultConfig('editable-pb-agent', { title: 'Acme' })
  const full = () => {
    let p = base(); const rr = byName(p.locations, 'Round Rock'); const au = byName(p.locations, 'Austin'); const t = byQuote(p.testimonials, 'Great'); const g = byQuote(p.testimonials, 'Loved')
    p = approveProfile(p, [rr.id, t.id, g.id]); p = setTestimonialPermission(p, t.id, true); p = setTestimonialPermission(p, g.id, true)
    return { p, rr, au, t, g }
  }
  it('proposes only approved locations and usable quotes, and never writes a location contact into a sender destination', () => {
    const { p } = full()
    const r = buildProposals(approvedView(p), cfg().editor, { insert: true, prefer: { branch: 'Round Rock' } })
    const txt = JSON.stringify(r.proposals)
    expect(txt).toMatch(/Round Rock/); expect(txt).not.toMatch(/Austin|Loved it|A Google user/)
    expect(txt).toMatch(/Great work/); expect(txt).toMatch(/Our locations/)
    const sender = r.proposals.filter((x) => /CtaBar|ctaHref|"href"|mailto|tel:/.test(JSON.stringify(x.path || '') + JSON.stringify(x.target || '')))
    for (const x of sender) expect(JSON.stringify(x)).not.toMatch(/555 0111|555.0111/)
  })
})
