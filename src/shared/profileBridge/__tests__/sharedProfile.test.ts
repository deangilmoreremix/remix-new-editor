// @vitest-environment jsdom
// Task 04 (VP-012): the shared business profile. Owner A/B and business A/B isolation, stripping, mapping, conflicts.
import { beforeEach, describe, expect, it } from 'vitest'
import { buildSharedPayload, contactRecordFrom, previewSave } from '../sharedProfile'
import { sharedPayloadFor, saveProfileToClients, previewSaveToClients } from '../savedProfileStore'
import { loadClients, saveClient } from '../../../features/personalization/shared/personalization/clientProfile'
import { normalizeDiscovery, approveProfile, setTestimonialPermission } from '../../../lib/landingPages/enhance/businessProfile.js'
import { editLocation } from '../../../lib/landingPages/enhance/locations.js'
import { validateSharedPayload, readSharedProfile, contactFieldsFrom } from '../../../lib/landingPages/enhance/sharedProfileContract.js'

const setAssetRights = (p: any, id: string, rights: string) => ({ ...p, assets: p.assets.map((a: any) => (a.id === id ? { ...a, rights } : a)) })
const mk = (host: string, name: string) => {
  const S = `https://${host}/`
  return normalizeDiscovery({
    discoveredAssets: [
      { source_url: `${S}logo.png`, preview_url: `${S}logo.png`, category: 'logo', width: 200, height: 80 },
      { source_url: `${S}shop.jpg`, preview_url: `${S}shop.jpg`, category: 'product', width: 800, height: 600 },
    ],
    business_profile: {
      website: S, name, about_text: `About ${name}`, extracted_at: '2026-12-01T09:00:00Z', city: 'Austin',
      phone: { value: '555.234.5678', source_url: S, method: 'json-ld', confidence: 0.9 }, email: { value: `info@${host}`, source_url: S, method: 'mailto', confidence: 0.8 },
      locations: [
        { name: 'Austin', address: '9 Congress Ave, Austin, TX 78701', phone: '+1 512 555 0111', source_url: S + 'a', method: 'json-ld', confidence: 0.9 },
        { name: 'Dallas', address: '4 Elm St, Dallas, TX 75001', phone: '+1 214 555 0122', source_url: S + 'd', method: 'json-ld', confidence: 0.9 },
      ],
      testimonials: [
        { text: `Brilliant service from ${name} OKQUOTE`, author: 'Jane Roe', source_url: S, method: 'blockquote', confidence: 0.8 },
        { text: 'Needs no permission SECRETQUOTE', author: 'Bob', source_url: S, method: 'blockquote', confidence: 0.8 },
        { text: 'Loved it GOOGLEQUOTE', author: 'G', platform: 'google', source_url: S, method: 'json-ld', confidence: 0.8 },
      ],
    },
  }, { websiteUrl: S, now: '2026-12-01T10:00:00.000Z' })
}
const reviewed = (host = 'acme.example', name = 'Acme') => {
  let p: any = mk(host, name)
  const loc = p.locations.find((l: any) => l.name === 'Austin'); const ok = p.testimonials.find((t: any) => /OKQUOTE/.test(t.quote)); const g = p.testimonials.find((t: any) => /GOOGLEQUOTE/.test(t.quote))
  const logo = p.assets.find((a: any) => a.category === 'logo'); const pic = p.assets.find((a: any) => a.category === 'product')
  p = approveProfile(p, [loc.id, ok.id, g.id, logo.id, pic.id, 'business.name'])
  p = setTestimonialPermission(p, ok.id, true); p = setTestimonialPermission(p, g.id, true)
  p = setAssetRights(p, logo.id, 'owned'); p = setAssetRights(p, pic.id, 'unreviewed')
  return p
}
beforeEach(() => localStorage.clear())

describe('shared payload', () => {
  it('carries only approved, rights-cleared items and no discovery-only fields', () => {
    saveProfileToClients('user_a', reviewed())
    const p: any = sharedPayloadFor('user_a', 'https://www.acme.example/pricing')
    expect(p.business.name).toBe('Acme')
    expect(p.locations.map((l: any) => l.name)).toEqual(['Austin'])
    const quotes = p.testimonials.map((t: any) => t.quote).join('|')
    expect(quotes).toMatch(/OKQUOTE/); expect(quotes).not.toMatch(/SECRETQUOTE/); expect(quotes).not.toMatch(/GOOGLEQUOTE/)   // google quote lacks the platform permission
    expect(p.assets.map((a: any) => a.category)).toEqual(['logo'])   // the product picture has no rights decision
    expect(JSON.stringify(p)).not.toMatch(/provenance|confidence|dismissed|unconfirmed|manual|rejected|ownConfirmed/)
  })
  it('a validator drops anything unapproved or unlicensed even if a payload claims it', () => {
    const base: any = sharedPayloadFor('user_a', 'acme.example') ?? (saveProfileToClients('user_a', reviewed()), sharedPayloadFor('user_a', 'acme.example'))
    const dirty = { ...base, locations: [...base.locations, { name: 'Ghost', address: '1 Hidden St', approved: false }], testimonials: [...base.testimonials, { quote: 'x y z', by: 'no', permission: 'unconfirmed' }], assets: [...base.assets, { url: 'https://acme.example/z.jpg', category: 'product', rights: 'unreviewed' }], extra: 'drop-me' }
    const v: any = validateSharedPayload(dirty)
    expect(v.locations.map((l: any) => l.name)).toEqual(['Austin']); expect(v.assets).toHaveLength(1); expect(v.extra).toBeUndefined()
    expect(validateSharedPayload({ ...base, kind: 'other' })).toBeNull()
    expect(validateSharedPayload(null)).toBeNull()
  })
  it('maps to a contact record: the branch matching the prospect city is primary, no destinations', () => {
    const rec: any = buildSharedPayload({ ...reviewed(), locations: reviewed().locations.map((l: any) => ({ ...l, approved: true })) })
    const f: any = contactRecordFrom(rec, { city: 'Dallas' })
    expect(f.locationName).toBe('Dallas'); expect(f.isPrimaryBranch).toBe(true)
    expect(contactRecordFrom(rec, { city: 'Nowhere' })?.isPrimaryBranch).toBe(false)
    expect(Object.keys(f)).not.toContain('cta'); expect(Object.keys(f)).not.toContain('ctaUrl')
  })
})

describe('isolation', () => {
  it('owner A and owner B never see each other, and nobody signed out sees anything', () => {
    saveProfileToClients('user_a', reviewed())
    expect(sharedPayloadFor('user_b', 'acme.example')).toBeNull()
    expect(sharedPayloadFor('', 'acme.example')).toBeNull(); expect(sharedPayloadFor(null, 'acme.example')).toBeNull()
    saveProfileToClients('user_b', reviewed('acme.example', 'Acme (B version)'))
    expect((sharedPayloadFor('user_a', 'acme.example') as any).business.name).toBe('Acme')
    expect((sharedPayloadFor('user_b', 'acme.example') as any).business.name).toBe('Acme (B version)')
  })
  it('business A never answers for business B', () => {
    saveProfileToClients('user_a', reviewed('alpha.example', 'Alpha')); saveProfileToClients('user_a', reviewed('beta.example', 'Beta'))
    expect((sharedPayloadFor('user_a', 'https://alpha.example') as any).business.name).toBe('Alpha')
    expect((sharedPayloadFor('user_a', 'beta.example') as any).business.name).toBe('Beta')
    expect(sharedPayloadFor('user_a', 'alpha.example.evil.com')).toBeNull(); expect(sharedPayloadFor('user_a', 'gamma.example')).toBeNull()
    expect(readSharedProfile('beta.example', { __ovSharedProfile: () => sharedPayloadFor('user_a', 'alpha.example') } as any)).toBeNull()   // a host that answers with the wrong business is refused
  })
  it('a snapshot with no owner (device-local) is never shared', () => {
    saveProfileToClients('user_a', reviewed())
    const c: any = loadClients()[0]; delete c.savedProfile.ownerId; saveClient(c)
    expect(sharedPayloadFor('user_a', 'acme.example')).toBeNull()
  })
  it('Outreach contact fields come from the validated payload only', () => {
    saveProfileToClients('user_a', reviewed())
    const f: any = contactFieldsFrom(sharedPayloadFor('user_a', 'acme.example'), { city: 'Austin' })
    expect(f.company).toBe('Acme'); expect(f.logoUrl).toMatch(/logo\.png/); expect(f.productImageUrl).toBe('')
  })
})

describe('conflicts: both sides edited', () => {
  const phoneOf = (name: string) => (sharedPayloadFor('user_a', 'acme.example') as any).locations.find((l: any) => l.name === name)?.phone
  const otherSideEdit = () => {
    const c: any = loadClients()[0]
    const snap = c.savedProfile
    snap.profile.locations = snap.profile.locations.map((l: any) => (l.name === 'Austin' ? { ...l, phone: '+1 512 555 0999' } : l))
    snap.savedAt = new Date(Date.parse(snap.savedAt) + 60_000).toISOString()
    saveClient(c)
  }
  it('first save is new, an identical second save is the same', () => {
    expect(previewSaveToClients('user_a', reviewed())?.status).toBe('new')
    saveProfileToClients('user_a', reviewed())
    expect(previewSaveToClients('user_a', reviewed())?.status).toBe('same')
  })
  it('previewSave: a hand-typed value beats a newer one; without a hand edit the newer wins; an unchanged field is no change', () => {
    const ex: any = { name: 'Acme', phone: { value: '1' }, locations: [] }
    const inc: any = { name: 'Acme Ltd', phone: { value: '1' }, locations: [] }
    const manual = previewSave(ex, inc, { mineManual: ['business.name'], otherEditedAfter: true, mineUpdatedAt: '2026-01-01', theirsUpdatedAt: '2026-02-01' })
    expect(manual.status).toBe('conflict'); expect(manual.changes[0]).toMatchObject({ path: 'business.name', winner: 'mine', why: 'manual-edit' })
    const auto = previewSave(ex, inc, { mineManual: [], otherEditedAfter: true, mineUpdatedAt: '2026-01-01', theirsUpdatedAt: '2026-02-01' })
    expect(auto.changes[0]).toMatchObject({ winner: 'theirs', why: 'newer' })
    expect(previewSave(ex, ex, {}).status).toBe('same')
  })
  it('when both sides changed the same field nothing is written until the owner chooses; then the choice is honoured', () => {
    saveProfileToClients('user_a', reviewed())
    otherSideEdit()
    let mine: any = reviewed()
    mine = editLocation(mine, mine.locations.find((l: any) => l.name === 'Austin').id, { phone: '+1 512 555 0777' }).profile
    const before = localStorage.getItem('smartvideo_clients')
    const r: any = saveProfileToClients('user_a', mine)
    expect(r.reason).toBe('conflict'); expect(r.changes.length).toBeGreaterThan(0)
    expect(localStorage.getItem('smartvideo_clients')).toBe(before)
    expect(saveProfileToClients('user_a', mine, { resolve: 'theirs' })).toMatchObject({ ok: true })
    expect(phoneOf('Austin')).toMatch(/0999/)   // the shared payload agrees with the winner
    otherSideEdit()
    expect(saveProfileToClients('user_a', mine, { resolve: 'mine' })).toMatchObject({ ok: true })
    expect(phoneOf('Austin')).toMatch(/0777/)
  })
})
