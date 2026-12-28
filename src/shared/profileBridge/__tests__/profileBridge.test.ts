// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { beamToVideoPages, videoPagesToBeam, mergeBeamProfiles, brandKitFromBeam } from '../profileBridge'
import { findSavedProfile, savedProfilesFor, saveProfileToClients, importForVideoPages, describeAge, claimDeviceLocalProfile, DEVICE_LOCAL_LABEL } from '../savedProfileStore'
import { outreachContextFor, outreachBusinessesFor } from '../../../lib/outreach/profileContext'
import { approveProfile, setTestimonialPermission, hashId } from '../../../lib/landingPages/enhance/businessProfile.js'
import { sanitizeSavedProfile } from '../../../lib/landingPages/enhance/savedProfile.js'
import { createClient, loadClients } from '../../../features/personalization/shared/personalization/clientProfile'
import { restoreProfile } from '../../../features/personalization/shared/personalization/savedProfile'

const S = 'https://acme.example/about'
const beam: any = {
  name: 'Acme Plumbing', category: 'Plumber', address: '1 Main St', phone: { value: '+1 555 010 2030', source_url: S }, email: { value: 'hi@acme.example' },
  about_text: 'Family plumbers since 1999.', about_source_url: S, brand: { slogan: 'Fast fixes' },
  products: [{ name: 'Faucet', price: '$49', source_url: S, method: 'structured-data', confidence: 0.9 }, { name: 'Pipe', price: 'from $1 to $9', source_url: 'http://acme.example/p' }],
  services: [{ name: 'Drain cleaning', source_url: S }],
  offers: [{ text: '20% off', valid_until: '2027-01-01', source_url: S }],
  testimonials: [{ text: 'Great work', author: 'Ann', source_url: S }],
  ctas: [{ text: 'Book', url: 'https://acme.example/book', intent: 'booking', source_url: S }],
  opening_hours: [{ day: 'monday', open: '09:00', close: '17:00', source_url: S }],
  locations: [{ location_id: 'l1', name: 'Downtown', address: '1 Main St', source_url: S }],
  videos: ['https://acme.example/v.mp4', 'javascript:alert(1)'],
}
const OPTS = { website: 'https://www.acme.example', savedAt: '2026-12-01T00:00:00.000Z' }

describe('beamToVideoPages', () => {
  it('imports facts with provenance and nothing approved', () => {
    const p = beamToVideoPages(beam, OPTS)!
    expect(p.website).toBe('https://www.acme.example')
    expect(p.business.name.value).toBe('Acme Plumbing')
    expect(p.business.name.sourceUrl).toBe('https://www.acme.example')
    expect(p.business.description.sourceUrl).toBe(S)
    expect(p.business.hours.value).toBe('Mon 09:00–17:00')
    const faucet = p.products.find((x: any) => x.name === 'Faucet')
    expect(faucet).toMatchObject({ price: 49, approved: false })
    expect(faucet.provenance).toMatchObject({ sourceUrl: S, method: 'structured-data', confidence: 0.9 })
    const pipe = p.products.find((x: any) => x.name === 'Pipe')
    expect(pipe.price).toBeNull()                       // a range is words, not a number
    expect(pipe.description).toMatch(/from \$1 to \$9/)
    expect(pipe.provenance.sourceUrl).toBe('https://www.acme.example')   // http source is not kept
    expect(p.offers[0]).toMatchObject({ endsAt: '2027-01-01', approved: false })
    expect(p.approvedFields).toEqual([])
    expect([...p.products, ...p.services, ...p.offers, ...p.locations, ...p.testimonials].every((i: any) => i.approved === false)).toBe(true)
    expect(p.assets.map((a: any) => a.url)).toEqual(['https://acme.example/v.mp4'])
    expect(p.assets[0]).toMatchObject({ rights: 'unreviewed', approved: false })
  })
  it('never gives a quote permission, even when the source says granted', () => {
    const t = beamToVideoPages({ ...beam, testimonials: [{ text: 'Great', permission: 'granted', approved: true, source_url: S }] }, OPTS)!.testimonials[0]
    expect(t.permission).toBe('unconfirmed'); expect(t.approved).toBe(false)
  })
  it('treats extension approvals and rights as untrusted, but keeps a rejection', () => {
    const ext = { assets: [{ url: 'https://acme.example/a.jpg', rights: 'owned', approved: true }, { url: 'https://acme.example/b.jpg', rights: 'rejected' }], approvedFields: ['business.name'] }
    const p = beamToVideoPages({ ...beam, video_pages: ext }, OPTS)!
    expect(p.assets.find((a: any) => a.url.endsWith('a.jpg'))).toMatchObject({ rights: 'unreviewed', approved: false })
    expect(p.assets.find((a: any) => a.url.endsWith('b.jpg'))).toMatchObject({ rights: 'rejected', rejected: true })
    expect(p.approvedFields).toEqual([])
  })
  it('re-validates: https only, no secrets, clipped, no credentials', () => {
    const p = beamToVideoPages({ ...beam, name: 'x'.repeat(500), video_pages: { assets: [
      { url: 'https://acme.example/a.jpg?token=abc' }, { url: 'https://u:p@acme.example/a.jpg' }, { url: 'http://acme.example/a.jpg' }, { url: 'https://acme.example/ok.jpg' }] } }, OPTS)!
    expect(p.business.name.value.length).toBe(120)
    expect(p.assets.map((a: any) => a.url).filter((u: string) => u.includes('acme.example/'))).toEqual(expect.arrayContaining(['https://acme.example/ok.jpg']))
    expect(JSON.stringify(p)).not.toMatch(/token=|u:p@|http:\/\//)
  })
  it('refuses a missing or private website and empty input', () => {
    expect(beamToVideoPages(beam, { website: '' })).toBeNull()
    expect(beamToVideoPages(beam, { website: 'http://localhost' })).toBeNull()
    expect(beamToVideoPages(null, OPTS)).toBeNull()
  })
  it('is idempotent with stable ids', () => {
    const a = beamToVideoPages(beam, OPTS)!; const b = beamToVideoPages(beam, OPTS)!
    expect(b).toEqual(a)
    expect(sanitizeSavedProfile(a)).toEqual(a)
    expect(a.products[0].id).toBe(`prod-${hashId('prod:faucet')}`)   // the same id a direct crawl gives the same product
  })
})

describe('videoPagesToBeam', () => {
  const reviewed = () => {
    let p: any = beamToVideoPages(beam, OPTS)!
    p = approveProfile(p, ['business.name', 'business.phone', p.products[0].id, p.offers[0].id, p.testimonials[0].id, p.assets[0].id])
    return p
  }
  it('hands over only approved facts', () => {
    const b: any = videoPagesToBeam(reviewed())!
    expect(b.name).toBe('Acme Plumbing'); expect(b.phone.value).toBe('+1 555 010 2030')
    expect(b.email).toBeUndefined(); expect(b.category).toBeUndefined()
    expect(b.products.map((x: any) => x.name)).toEqual(['Faucet'])
    expect(b.services).toEqual([])
    expect(b.offers[0]).toMatchObject({ text: '20% off', source_url: S })
  })
  it('hands over a quote only when approved AND permitted', () => {
    expect((videoPagesToBeam(reviewed()) as any).testimonials).toEqual([])
    const ok = setTestimonialPermission(reviewed(), reviewed().testimonials[0].id, true)
    expect((videoPagesToBeam(ok) as any).testimonials[0]).toMatchObject({ text: 'Great work', author: 'Ann' })
  })
  it('keeps rights, approval and rejection in the extension and drops text around a rejected picture', () => {
    let p: any = reviewed()
    p = { ...p, assets: p.assets.map((a: any) => ({ ...a, rights: 'owned', alt: 'secret alt' })) }
    p = { ...p, assets: [...p.assets, { ...p.assets[0], id: 'a-rej', url: 'https://acme.example/r.jpg', rights: 'rejected', rejected: true, approved: false, alt: 'private' }] }
    const ext = (videoPagesToBeam(p) as any).video_pages
    expect(ext.assets.find((a: any) => a.id === p.assets[0].id)).toMatchObject({ rights: 'owned', approved: true })
    const rej = ext.assets.find((a: any) => a.id === 'a-rej')
    expect(rej).toMatchObject({ rejected: true, rights: 'rejected' }); expect(rej.alt).toBeUndefined()
    expect(JSON.stringify(ext)).not.toMatch(/private/)
  })
  it('passes the Personalization saved-profile check and is idempotent', () => {
    const b: any = videoPagesToBeam(reviewed())!
    const snap = { schemaVersion: 1, savedAt: OPTS.savedAt, depth: 'deep', host: 'acme.example', profile: b }
    expect(restoreProfile(snap, 'acme.example')?.products).toHaveLength(1)
    expect(videoPagesToBeam(reviewed(), { existing: b })).toEqual(b)
  })
  it('round-trips without granting anything: back in, everything is unreviewed again', () => {
    const back = beamToVideoPages(videoPagesToBeam(reviewed()), OPTS)!
    expect(back.approvedFields).toEqual([])
    expect(back.products.every((x: any) => !x.approved)).toBe(true)
    expect(back.assets.every((a: any) => a.rights === 'unreviewed' && !a.approved)).toBe(true)
  })
  it('returns null for an empty or hostile profile', () => {
    expect(videoPagesToBeam(null)).toBeNull(); expect(videoPagesToBeam({ website: 'ftp://x' })).toBeNull()
  })
})

describe('mergeBeamProfiles / brand', () => {
  it('keeps what the existing client knows and de-duplicates', () => {
    const next: any = { name: 'Acme', products: [{ name: 'faucet', source_url: S }, { name: 'Tap', source_url: S }] }
    const m: any = mergeBeamProfiles(beam, next)!
    expect(m.ctas).toHaveLength(1); expect(m.name).toBe('Acme')
    expect(m.products.map((x: any) => x.name)).toEqual(['Faucet', 'Pipe', 'Tap'])
    expect(mergeBeamProfiles(m, next)).toEqual(m)
  })
  it('brand kit carries colours, fonts, logo and tagline from the extension and re-validates', () => {
    const k = brandKitFromBeam({ ...beam, video_pages: { brand: { colors: ['#FF0000', 'red', '#00ff00'], fonts: ['Inter'], logoUrl: 'http://x.example/l.png', tone: 'friendly' } } }, { website: 'acme.example' })!
    expect(k).toMatchObject({ colors: ['#ff0000', '#00ff00'], fonts: ['Inter'], logoUrl: '', tagline: 'Fast fixes', tone: 'friendly' })
  })
})

describe('privacy: saved clients are per user, per host, explicit', () => {
  beforeEach(() => localStorage.clear())
  const reviewed = () => { const p: any = beamToVideoPages(beam, OPTS)!; return approveProfile(p, ['business.name', p.offers[0].id]) }

  it('saves to my clients, stamped with the owner, in the existing client storage', () => {
    const r = saveProfileToClients('user_1', reviewed())
    expect(r).toMatchObject({ ok: true, created: true })
    const c = loadClients()[0] as any
    expect(Object.keys(JSON.parse(localStorage.getItem('smartvideo_clients')!))).toEqual([c.id])   // same key, no new key
    expect(c.savedProfile).toMatchObject({ host: 'acme.example', ownerId: 'user_1', origin: 'video-pages', schemaVersion: 1 })
    expect(restoreProfile(c.savedProfile, 'acme.example')).toBeTruthy()
    expect(saveProfileToClients('user_1', reviewed())).toMatchObject({ ok: true, created: false })
    expect(loadClients()).toHaveLength(1)
  })
  it('another user sees nothing; no user sees nothing', () => {
    saveProfileToClients('user_1', reviewed())
    expect(findSavedProfile('user_2', 'acme.example', { includeDeviceLocal: true })).toBeNull()
    expect(savedProfilesFor('user_2', { includeDeviceLocal: true })).toEqual([])
    expect(savedProfilesFor('', { includeDeviceLocal: true })).toEqual([])
    expect(savedProfilesFor(null)).toEqual([])
    expect(findSavedProfile('user_1', 'acme.example')).toMatchObject({ clientName: 'Acme Plumbing', origin: 'video-pages', deviceLocal: false })
  })
  it('a different website host is never restored onto another business', () => {
    saveProfileToClients('user_1', reviewed())
    expect(findSavedProfile('user_1', 'https://acme.example.evil.com')).toBeNull()
    expect(findSavedProfile('user_1', 'other.example')).toBeNull()
    expect(findSavedProfile('user_1', 'https://www.ACME.example/pricing')).toBeTruthy()
  })
  it('does not overwrite another owner\'s client or a device-local one; creates its own', () => {
    saveProfileToClients('user_1', reviewed())
    saveProfileToClients('user_2', reviewed())
    expect(loadClients()).toHaveLength(2)
    const owners = loadClients().map((c: any) => c.savedProfile.ownerId).sort()
    expect(owners).toEqual(['user_1', 'user_2'])
    // device-local (no owner)
    localStorage.clear()
    createClient({ businessName: 'Acme', website: 'acme.example', savedProfile: { schemaVersion: 1, savedAt: OPTS.savedAt, depth: 'deep', host: 'acme.example', profile: { name: 'Acme', products: [{ name: 'x', source_url: S }] } as any } })
    expect(findSavedProfile('user_1', 'acme.example')).toBeNull()                                   // strict by default
    expect(findSavedProfile('user_1', 'acme.example', { includeDeviceLocal: true })).toMatchObject({ deviceLocal: true })
    saveProfileToClients('user_1', reviewed())
    expect(loadClients()).toHaveLength(2)                                                           // the device-local client is left alone
    expect(loadClients().filter((c: any) => !c.savedProfile.ownerId)).toHaveLength(1)
  })
  it('tampered storage: bad schema, host mismatch, hostile URLs are ignored or cleaned', () => {
    saveProfileToClients('user_1', reviewed())
    const raw = JSON.parse(localStorage.getItem('smartvideo_clients')!); const id = Object.keys(raw)[0]
    raw[id].savedProfile.host = 'other.example'
    localStorage.setItem('smartvideo_clients', JSON.stringify(raw))
    expect(savedProfilesFor('user_1', { includeDeviceLocal: true })).toEqual([])
    raw[id].savedProfile.host = 'acme.example'; raw[id].savedProfile.schemaVersion = 9
    localStorage.setItem('smartvideo_clients', JSON.stringify(raw))
    expect(savedProfilesFor('user_1', { includeDeviceLocal: true })).toEqual([])
  })
  it('import for Video Pages: no network, review-only, age shown', () => {
    saveProfileToClients('user_1', reviewed(), { now: new Date('2026-12-01T00:00:00Z') })
    const e = findSavedProfile('user_1', 'acme.example', { now: new Date('2026-12-09T00:00:00Z') })!
    expect(e.stale).toBe(true); expect(describeAge(e)).toMatch(/8 days ago.*out of date/)
    const r = importForVideoPages(e)!
    expect(r.profile.approvedFields).toEqual([]); expect(r.profile.offers.every((o: any) => !o.approved)).toBe(true)
    expect(r.profile.business.name.value).toBe('Acme Plumbing')
  })
  it('reading never writes', () => {
    saveProfileToClients('user_1', reviewed())
    const before = localStorage.getItem('smartvideo_clients')
    findSavedProfile('user_1', 'acme.example'); savedProfilesFor('user_1', { includeDeviceLocal: true }); outreachBusinessesFor('user_1'); outreachContextFor('user_1', 'acme.example')
    expect(localStorage.getItem('smartvideo_clients')).toBe(before)
  })
  it('hand-off writes only approved facts, so unapproved text never leaves the page', () => {
    saveProfileToClients('user_1', reviewed())
    const s = JSON.stringify(loadClients()[0])
    expect(s).toMatch(/Acme Plumbing/)
    expect(s).not.toMatch(/Family plumbers|hi@acme|Great work|Drain cleaning/)
  })
})

describe('Video Outreach adapter', () => {
  beforeEach(() => localStorage.clear())
  it('returns sender business context for this user only, approved offers only, never quotes', () => {
    let p: any = beamToVideoPages(beam, OPTS)!
    p = approveProfile(p, ['business.name', 'business.industry', p.offers[0].id])
    p = { ...p, business: { ...p.business, industry: p.business.industry } }
    saveProfileToClients('user_1', p)
    const c = outreachContextFor('user_1', 'https://acme.example/x')!
    expect(c.fields).toMatchObject({ my_company: 'Acme Plumbing', my_website: expect.stringContaining('acme.example') })
    expect(c.offers).toEqual(['20% off'])
    expect(JSON.stringify(c)).not.toMatch(/Great work/)
    expect(outreachContextFor('user_2', 'acme.example')).toBeNull()
    expect(outreachContextFor('user_1', 'other.example')).toBeNull()
    expect(outreachBusinessesFor('user_1')).toHaveLength(1); expect(outreachBusinessesFor('user_2')).toEqual([])
  })
  it('offers from a crawler that the owner never approved are not returned', () => {
    createClient({ businessName: 'Acme', website: 'acme.example', savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'acme.example', ownerId: 'u', profile: { name: 'Acme', offers: [{ text: '50% off', source_url: S }] } as any } })
    expect(outreachContextFor('u', 'acme.example')!.offers).toEqual([])
  })
})

describe('nothing from the profile reaches a public page', () => {
  it('an imported profile is removed from the public view of a page', async () => {
    const { publicRow } = await import('../../../lib/landingPages/server/pages.js')
    const p = beamToVideoPages(beam, OPTS)!
    const row = publicRow({ id: 'p1', config: { puck: {}, businessProfile: p, imports: { profile: p } } }) as any
    expect(JSON.stringify(row)).not.toMatch(/Acme Plumbing|Great work|hi@acme/)
  })
  it('the bridge only touches the saved-client storage key', () => {
    localStorage.clear()
    const spy = (localStorage.setItem as any); spy.mockClear?.()
    saveProfileToClients('user_1', beamToVideoPages(beam, OPTS))
    const keys = new Set(spy.mock.calls.map((c) => c[0]))
    expect([...keys]).toEqual(['smartvideo_clients'])
  })
})

describe('strict saved-profile mode: device-local profiles can be claimed, other owners never', () => {
  beforeEach(() => localStorage.clear())
  const snap = (extra: Record<string, unknown> = {}) => ({ schemaVersion: 1, savedAt: OPTS.savedAt, depth: 'deep', host: 'acme.example', profile: { name: 'Acme', products: [{ name: 'x', source_url: S }] } as any, ...extra })
  const seedClient = (extra: Record<string, unknown> = {}) => createClient({ businessName: 'Acme', website: 'acme.example', savedProfile: snap(extra) as any })

  it('is strict by default: a profile with no owner is not offered, and with the option it is labelled device-local', () => {
    seedClient()
    expect(savedProfilesFor('user_1')).toEqual([])
    expect(savedProfilesFor('user_1', { includeDeviceLocal: true })[0]).toMatchObject({ deviceLocal: true })
    expect(DEVICE_LOCAL_LABEL).toBe('Saved on this device (not synced)')
  })
  it('claim stamps ownerId, keeps the content and time, and the profile is then offered strictly with no device label', () => {
    const c = seedClient()
    expect(claimDeviceLocalProfile('user_1', c.id)).toEqual({ ok: true, claimed: true })
    const saved = (loadClients().find((x) => x.id === c.id) as any).savedProfile
    expect(saved).toMatchObject({ ownerId: 'user_1', savedAt: OPTS.savedAt, host: 'acme.example', depth: 'deep' })
    expect(saved.profile).toEqual(snap().profile)
    expect(savedProfilesFor('user_1')[0]).toMatchObject({ clientId: c.id, deviceLocal: false })
    expect(claimDeviceLocalProfile('user_1', c.id)).toEqual({ ok: true, claimed: false })   // claiming twice changes nothing
  })
  it('never claims or offers a profile stamped for a different owner', () => {
    const c = seedClient({ ownerId: 'user_2' })
    expect(claimDeviceLocalProfile('user_1', c.id)).toEqual({ ok: false, reason: 'other-owner' })
    expect((loadClients()[0] as any).savedProfile.ownerId).toBe('user_2')
    expect(savedProfilesFor('user_1', { includeDeviceLocal: true })).toEqual([])
    expect(findSavedProfile('user_1', 'acme.example', { includeDeviceLocal: true })).toBeNull()
  })
  it('claim needs a signed-in user and an existing saved profile', () => {
    const c = seedClient()
    expect(claimDeviceLocalProfile('', c.id)).toEqual({ ok: false, reason: 'no-user' })
    expect(claimDeviceLocalProfile(null, c.id)).toEqual({ ok: false, reason: 'no-user' })
    expect(claimDeviceLocalProfile('user_1', 'client-missing')).toEqual({ ok: false, reason: 'not-found' })
    const bare = createClient({ businessName: 'No profile', website: 'other.example' })
    expect(claimDeviceLocalProfile('user_1', bare.id)).toEqual({ ok: false, reason: 'not-found' })
    expect((loadClients().find((x) => x.id === c.id) as any).savedProfile.ownerId).toBeUndefined()
  })
})
