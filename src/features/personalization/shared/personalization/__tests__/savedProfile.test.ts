import { describe, expect, it } from 'vitest'
import { coversRequest, diffProfiles, hostOf, isProfileStale, restoreProfile, sanitizeProfile, sanitizeScope, snapshotForSave, snapshotProfile } from '../savedProfile'

const src = { source_url: 'https://acme.example/p' }
const profile = { name: 'Acme', products: [{ name: 'Faucet', price: '$49', ...src }], offers: [{ text: '20% off', ...src }] }

describe('savedProfile', () => {
  it('normalizes hosts', () => {
    expect(hostOf('https://www.Acme.example/about')).toBe('acme.example')
    expect(hostOf('acme.example')).toBe('acme.example')
    expect(hostOf('')).toBe('')
  })
  it('does not snapshot quick runs, empty profiles, or profiles with no website', () => {
    expect(snapshotProfile(profile, 'quick', 'acme.example')).toBeNull()
    expect(snapshotProfile(null, 'deep', 'acme.example')).toBeNull()
    expect(snapshotProfile(profile, 'deep', '')).toBeNull()
  })
  it('round-trips for the same site and refuses another business or schema', () => {
    const snap = snapshotProfile(profile, 'complete_profile', 'https://www.acme.example')!
    expect(restoreProfile(snap, 'acme.example')?.name).toBe('Acme')
    expect(restoreProfile(snap, 'other.example')).toBeNull()
    expect(restoreProfile({ ...snap, schemaVersion: 99 }, 'acme.example')).toBeNull()
    expect(restoreProfile(null, 'acme.example')).toBeNull()
  })
  it('drops facts without an http(s) source page (tampered storage)', () => {
    const p = sanitizeProfile({ products: [{ name: 'x', source_url: 'javascript:alert(1)' }, { name: 'ok', ...src }], videos: ['javascript:x', 'https://v.example/a.mp4'] })!
    expect(p.products).toHaveLength(1)
    expect(p.videos).toEqual(['https://v.example/a.mp4'])
  })
  it('caps each section', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ name: `p${i}`, ...src }))
    expect(sanitizeProfile({ products: many })!.products).toHaveLength(60)
  })
  it('flags snapshots older than a week as stale', () => {
    const now = new Date('2026-12-09T00:00:00Z')
    expect(isProfileStale({ savedAt: '2026-12-05T00:00:00Z' }, now)).toBe(false)
    expect(isProfileStale({ savedAt: '2026-12-01T00:00:00Z' }, now)).toBe(true)
    expect(isProfileStale({ savedAt: 'garbage' }, now)).toBe(true)
  })
  it('diffs only changed sections', () => {
    const next = { ...profile, products: [{ name: 'Faucet', price: '$59', ...src }], offers: profile.offers }
    expect(diffProfiles(profile, next)).toEqual([{ section: 'products', added: 1, removed: 1 }])
    expect(diffProfiles(profile, profile)).toEqual([])
  })
})

describe('sanitizeProfile rating summary', () => {
  it('keeps a published average with a source and drops one without', async () => {
    const { sanitizeProfile } = await import('../savedProfile')
    expect(sanitizeProfile({ rating_summary: { value: 4.5, source_url: 'https://a.test/' } })?.rating_summary?.value).toBe(4.5)
    expect(sanitizeProfile({ rating_summary: { value: 4.5 } })?.rating_summary).toBeUndefined()
    expect(sanitizeProfile({ rating_summary: { value: 'lots', source_url: 'https://a.test/' } })?.rating_summary).toBeUndefined()
  })
})


describe('snapshotForSave', () => {
  const prof: any = { name: 'Bella', products: [{ name: 'Pizza', source_url: 'https://bella.com/p' }] }
  const old = snapshotProfile(prof, 'deep', 'https://bella.com', new Date('2026-01-01T00:00:00Z'))!

  it('keeps the snapshot (time and depth) of a profile that was only reopened from storage', () => {
    const reopened = restoreProfile(old, 'https://bella.com')!
    const saved = snapshotForSave(reopened, reopened, 'complete_profile', 'https://bella.com', old, new Date('2026-12-11T00:00:00Z'))
    expect(saved).toBe(old)
    expect(saved?.savedAt).toBe('2026-01-01T00:00:00.000Z')
    expect(saved?.depth).toBe('deep')
  })
  it('writes a new snapshot for a profile that was just discovered', () => {
    const reopened = restoreProfile(old, 'https://bella.com')!
    const fresh = { ...reopened }
    const saved = snapshotForSave(fresh, reopened, 'complete_profile', 'https://bella.com', old, new Date('2026-12-11T00:00:00Z'))
    expect(saved?.depth).toBe('complete_profile')
    expect(saved?.savedAt).toBe('2026-12-11T00:00:00.000Z')
  })
  it('keeps what was saved when there is no profile on screen', () => {
    expect(snapshotForSave(null, null, 'deep', 'https://bella.com', old)).toBe(old)
    expect(snapshotForSave(null, null, 'deep', 'https://bella.com', null)).toBeNull()
  })
})

describe('what a run asked for', () => {
  const photo = { id: 'a', category: 'product', url: 'https://bella.com/p.jpg', sourcePage: 'https://bella.com/' } as never
  it('is not recorded for a run that read everything, and is recorded for a filtered one', () => {
    const everything = snapshotProfile(profile, 'complete_profile', 'bella.com', new Date(), [photo], { sections: [], categories: [] })!
    expect('sections' in everything).toBe(false)
    expect('categories' in everything).toBe(false)
    const photosOnly = snapshotProfile(profile, 'complete_profile', 'bella.com', new Date(), [photo], { sections: ['products'], categories: ['product'] })!
    expect(photosOnly.sections).toEqual(['products'])
    expect(photosOnly.categories).toEqual(['product'])
  })
  it('a filtered snapshot does not cover a request for everything, or for something it did not read', () => {
    const photosOnly = { sections: ['products'], categories: ['product'] }
    expect(coversRequest(photosOnly, {})).toBe(false) // a full-profile campaign asks for everything
    expect(coversRequest(photosOnly, undefined)).toBe(false)
    expect(coversRequest(photosOnly, { sections: ['contact'] })).toBe(false)
    expect(coversRequest(photosOnly, { sections: ['products'], categories: ['product'] })).toBe(true)
  })
  it('an unfiltered snapshot covers any request, including a filtered one', () => {
    expect(coversRequest({}, {})).toBe(true)
    expect(coversRequest({}, { sections: ['offers'], categories: ['logo'] })).toBe(true)
    expect(coversRequest(null, { sections: ['offers'] })).toBe(true)
  })
  it('keeps only plain short names, so a pasted value cannot smuggle anything in', () => {
    expect(sanitizeScope({ sections: ['products', 'products', '<script>', 'x'.repeat(80), 7], categories: 'logo' })).toEqual({ sections: ['products'] })
    expect(sanitizeScope(null)).toEqual({})
  })
  it('saving a filtered run records it, so the saved copy is not mistaken for a full profile later', () => {
    const saved = snapshotForSave(profile, null, 'complete_profile', 'bella.com', null, new Date(), [photo], { sections: ['products'], categories: ['product'] })!
    expect(coversRequest(saved, {})).toBe(false)
  })
})
