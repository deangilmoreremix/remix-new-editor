// @vitest-environment jsdom
// VP-012 two-way sync: Modal <-> Video Pages <-> Outreach. Owner isolation, stale handling, approvals kept, nothing unapproved crosses.
import { beforeEach, describe, expect, it } from 'vitest'
import { saveProfileToClients, findSavedProfile, sharedPayloadFor, savedProfilesFor } from '../savedProfileStore'
import { beamToVideoPages } from '../profileBridge'
import { planSavedImport, finishSavedImport, assetRefsFromVideoPages, carryVideoPagesExtension } from '../profileSync'
import { createClient, loadClients, saveClient } from '../../../features/personalization/shared/personalization/clientProfile'
import { snapshotProfile, restoreAssetRefs } from '../../../features/personalization/shared/personalization/savedProfile'
import { approveProfile, setTestimonialPermission } from '../../../lib/landingPages/enhance/businessProfile.js'

const S = 'https://acme.example/'
const vp = (extra: any = {}) => {
  let p: any = beamToVideoPages({ name: 'Acme Plumbing', phone: { value: '+1 512 555 0100', source_url: S }, products: [{ name: 'Faucet', description: 'Chrome', source_url: S }],
    video_pages: { assets: [
      { id: 'logo1', url: S + 'logo.png', category: 'logo', rights: 'owned' }, { id: 'pic1', url: S + 'a.jpg', category: 'product', rights: 'owned' },
      { id: 'pic2', url: S + 'b.jpg', category: 'product', rights: 'unreviewed' }, { id: 'pic3', url: S + 'c.jpg', category: 'product', rights: 'rejected', rejected: true },
    ], brand: { logoUrl: S + 'logo.png' } } }, { website: 'acme.example', ...extra })!
  const own = (id: string) => ({ ...p, assets: p.assets.map((a: any) => (a.id === id ? { ...a, rights: 'owned' } : a)) })
  p = own('logo1'); p = own('pic1')
  return approveProfile(p, ['business.name', p.products[0].id, 'logo1', 'pic1', 'pic2', 'pic3'])
}
beforeEach(() => localStorage.clear())

describe('Video Pages -> Modal (C)', () => {
  it('writes only approved, rights-cleared, non-rejected pictures as the Modal photo references', () => {
    const refs = assetRefsFromVideoPages(vp())
    expect(refs.map((r) => r.id).sort()).toEqual(['logo1', 'pic1'])
    expect(refs.find((r) => r.id === 'logo1')!.category).toBe('logo')
    expect(saveProfileToClients('u1', vp()).ok).toBe(true)
    const e = findSavedProfile('u1', 'acme.example')!
    expect(restoreAssetRefs(loadClients()[0].savedProfile, 'acme.example').map((r) => r.id).sort()).toEqual(['logo1', 'pic1'])
    expect(e.profile.products?.[0].name).toBe('Faucet')
    expect(findSavedProfile('u2', 'acme.example')).toBeNull()
  })
  it('a Modal save over a Video Pages snapshot keeps the approvals and shared payload', () => {
    saveProfileToClients('u1', vp())
    const prev = loadClients()[0].savedProfile!
    const fresh = snapshotProfile({ name: 'Acme Plumbing', source_url: S } as any, 'deep', 'acme.example', new Date(Date.now() + 5000), null, null, 'u1')!
    const kept = carryVideoPagesExtension(prev, fresh)!
    expect((kept.profile as any).video_pages.shared.business.name).toBe('Acme Plumbing')
    expect((kept.profile as any).video_pages.assets.length).toBeGreaterThan(0)
    expect(kept.assets?.map((r) => r.id).sort()).toEqual(['logo1', 'pic1'])
  })
})

describe('Modal -> Video Pages (B)', () => {
  const modalSaved = (owner = 'u1', savedAt = new Date().toISOString()) => createClient({ businessName: 'Acme Plumbing', website: 'acme.example', phone: '+1 512 555 0100', savedProfile: {
    schemaVersion: 1, savedAt, depth: 'deep', host: 'acme.example', ownerId: owner,
    profile: { name: 'Acme Plumbing Co', products: [{ name: 'Faucet', description: 'Brushed nickel', source_url: S }, { name: 'Sink', source_url: S }] } as any } })
  it('shows field differences, keeps approvals and typed values, re-approves what the saved copy changed, never approves imports', () => {
    const local: any = { ...vp(), manual: { 'business.name': true } }
    modalSaved('u1', new Date(Date.now() + 60_000).toISOString())
    const plan = planSavedImport(local, findSavedProfile('u1', 'acme.example'))
    expect(plan.status).toBe('changes')
    const paths = plan.changes.map((c: any) => `${c.kind}:${c.path}`)
    expect(paths).toContain('kept:business.name')            // typed value is kept, shown
    expect(paths.some((p: string) => p.startsWith('added:products.'))).toBe(true)
    const out = finishSavedImport(local, plan.next)
    expect(out.business.name.value).toBe('Acme Plumbing')
    expect(out.approvedFields).toContain('business.name')
    const sink = out.products.find((p: any) => p.name === 'Sink'); expect(sink.approved).toBe(false)
    expect(out.products.find((p: any) => p.name === 'Faucet').approved).toBe(false)   // description changed -> approve again
    expect(out.assets.find((a: any) => a.id === 'pic3').rejected).toBe(true)
    expect(out.assets.find((a: any) => a.id === 'pic3').approved).toBe(false)
    expect(out.assets.find((a: any) => a.id === 'pic1')).toMatchObject({ approved: true, rights: 'owned' })
    expect(out.revision).toBeGreaterThan(local.revision)
  })
  it('a stale saved copy never overwrites a newer page profile', () => {
    const local: any = { ...vp(), revision: 7, discoveredAt: new Date().toISOString() }
    modalSaved('u1', new Date(Date.now() - 86_400_000 * 3).toISOString())
    const plan = planSavedImport(local, findSavedProfile('u1', 'acme.example'))
    expect(plan.status).toBe('stale'); expect(plan.next).toBeNull()
  })
  it('another owner or another business is never offered', () => {
    modalSaved('u2')
    expect(findSavedProfile('u1', 'acme.example', { includeDeviceLocal: false })).toBeNull()
    expect(savedProfilesFor('u1')).toHaveLength(0)
    expect(planSavedImport(vp(), null).status).toBe('none')
  })
})

describe('Modal -> Outreach (D)', () => {
  const save = (owner: string | undefined, name: string, website: string) => createClient({ businessName: name, website, phone: '+1 512 555 0199', industry: 'Plumbing', savedProfile: {
    schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: website.replace(/^www\./, ''), ...(owner ? { ownerId: owner } : {}),
    profile: { name, source_url: 'https://' + website + '/', products: [{ name: 'X', source_url: 'https://' + website + '/' }] } as any } })
  it('answers by owner and normalised website with the saved business facts only', () => {
    save('u1', 'Acme', 'acme.example')
    const p = sharedPayloadFor('u1', 'https://www.Acme.example/about')!
    expect(p.business.name).toBe('Acme'); expect(p.business.phone).toBe('+1 512 555 0199'); expect(p.business.industry).toBe('Plumbing')
    expect(p.assets).toEqual([]); expect(p.testimonials).toEqual([]); expect(p.offers).toEqual([])
  })
  it('never crosses owners, businesses, or device-local profiles', () => {
    save('u1', 'Acme', 'acme.example'); save('u2', 'Beta', 'beta.example'); save(undefined, 'Gamma', 'gamma.example')
    expect(sharedPayloadFor('u2', 'acme.example')).toBeNull()
    expect(sharedPayloadFor('u1', 'beta.example')).toBeNull()
    expect(sharedPayloadFor('u1', 'gamma.example')).toBeNull()
    expect(sharedPayloadFor(null, 'acme.example')).toBeNull()
  })
  it('a Modal edit made after the Video Pages hand-off wins the business facts, approved lists stay Video Pages', () => {
    const p = vp(); saveProfileToClients('u1', p, { now: new Date(Date.now() - 60_000) })
    const c = loadClients()[0]; saveClient({ ...c, phone: '+1 512 555 0777', savedProfile: { ...c.savedProfile!, origin: undefined, savedAt: new Date().toISOString() } })
    const out = sharedPayloadFor('u1', 'acme.example')!
    expect(out.business.phone).toBe('+1 512 555 0777')
    expect(out.assets.every((a: any) => a.approved && ['owned', 'licensed'].includes(a.rights))).toBe(true)
  })
})
void setTestimonialPermission
