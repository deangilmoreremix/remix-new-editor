import { describe, expect, it } from 'vitest'
import { assetsFromRefs, refsFromAssets, restoreAssetRefs, sanitizeAssetRefs, snapshotProfile, MAX_ASSET_REFS } from '../savedProfile'
import type { BeamBusinessProfile } from '../beamProfileContent'

const ref = (over: Record<string, unknown> = {}) => ({ id: 'a', category: 'logo', url: 'https://acme.example/l.svg', sourcePage: 'https://acme.example/', ...over })
const profile = { name: 'Acme' } as BeamBusinessProfile

describe('sanitizeAssetRefs', () => {
  it('keeps a well-formed reference and drops what is not https, unknown or malformed', () => {
    const out = sanitizeAssetRefs([
      ref(),
      ref({ id: 'b', url: 'http://acme.example/x.png' }),
      ref({ id: 'c', sourcePage: 'javascript:alert(1)' }),
      ref({ id: 'd', category: 'spaceship' }),
      ref({ id: '' }),
      null, 'x', 4,
    ])
    expect(out.map((r) => r.id)).toEqual(['a'])
  })
  it('deduplicates ids, bounds numbers and text, and ignores junk fields', () => {
    const out = sanitizeAssetRefs([
      ref({ width: 800, height: 400, aspectRatio: 2, quality: 5, relevance: -3, transparency: 'likely', alt: 'x'.repeat(500), junk: 'drop me' }),
      ref({ url: 'https://acme.example/other.png' }),
      ref({ id: 'z', width: 1e9, height: 5 }),
    ])
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ width: 800, height: 400, aspectRatio: 2, quality: 1, relevance: 0, transparency: 'likely' })
    expect(out[0].alt).toHaveLength(160)
    expect(out[0]).not.toHaveProperty('junk')
    expect(out[1].width).toBeUndefined()
  })
  it('caps the list', () => {
    const many = Array.from({ length: MAX_ASSET_REFS + 25 }, (_, i) => ref({ id: `p${i}`, url: `https://acme.example/${i}.png` }))
    expect(sanitizeAssetRefs(many)).toHaveLength(MAX_ASSET_REFS)
  })
  it('returns nothing for a non-list', () => {
    expect(sanitizeAssetRefs(undefined)).toEqual([])
    expect(sanitizeAssetRefs({ a: 1 })).toEqual([])
  })
})

describe('refsFromAssets', () => {
  const asset = (over: Record<string, unknown>) => ({ id: 'x', category: 'product', previewUrl: 'https://s.example/p.jpg', sourceUrl: 'https://s.example/p.jpg', sourcePage: 'https://s.example/shop', rejected: false, ...over }) as never
  it('drops rejected and irrelevant photos and keeps the best first', () => {
    const out = refsFromAssets([
      asset({ id: 'low', qualityScore: 0.1, relevanceScore: 0.1 }),
      asset({ id: 'ad', category: 'irrelevant' }),
      asset({ id: 'gone', rejected: true }),
      asset({ id: 'best', qualityScore: 0.9, relevanceScore: 0.9, relatedName: 'Margherita', relatedKind: 'product' }),
    ])
    expect(out.map((r) => r.id)).toEqual(['best', 'low'])
    expect(out[0]).toMatchObject({ relatedName: 'Margherita', relatedKind: 'product', sourcePage: 'https://s.example/shop' })
  })
  it('falls back to the picture address when no page is known', () => {
    expect(refsFromAssets([asset({ sourcePage: undefined, sourceUrl: 'https://s.example/p.jpg' })])[0].sourcePage).toBe('https://s.example/p.jpg')
  })
})

describe('assetsFromRefs: no leakage between businesses', () => {
  it('prefixes every id with the business host, so two businesses never share an asset id', () => {
    const refs = sanitizeAssetRefs([ref({ id: 'logo-1' })])
    const a = assetsFromRefs(refs, 'acme.example')
    const b = assetsFromRefs(refs, 'other.example')
    expect(a[0].id).toBe('acme.example:logo-1')
    expect(b[0].id).toBe('other.example:logo-1')
    expect(a[0].id).not.toBe(b[0].id)
    expect(a[0]).toMatchObject({ category: 'logo', previewUrl: 'https://acme.example/l.svg', sourcePage: 'https://acme.example/', rejected: false, recommended: false })
  })
})

describe('snapshotProfile and restoreAssetRefs', () => {
  it('stores photo references with the snapshot and restores them only for the same website', () => {
    const snap = snapshotProfile(profile, 'deep', 'https://www.acme.example/', new Date(), sanitizeAssetRefs([ref()]))!
    expect(snap.assets).toHaveLength(1)
    expect(restoreAssetRefs(snap, 'acme.example')).toHaveLength(1)
    expect(restoreAssetRefs(snap, 'other.example')).toEqual([])
  })
  it('keeps an empty list when the run looked at photos and found none, and omits it when photos were never read', () => {
    expect(snapshotProfile(profile, 'deep', 'acme.example', new Date(), [])!.assets).toEqual([])
    expect('assets' in snapshotProfile(profile, 'deep', 'acme.example')!).toBe(false)
  })
  it('never keeps an unsafe reference even if one is handed in', () => {
    const snap = snapshotProfile(profile, 'deep', 'acme.example', new Date(), [ref({ url: 'http://acme.example/x.png' }) as never, ref({ id: 'ok' }) as never])!
    expect(snap.assets!.map((r) => r.id)).toEqual(['ok'])
  })
})
