import { describe, expect, it } from 'vitest'
import { differenceHash, findSimilar, grayFromRgba, hammingDistance, type Fingerprint } from '../imageSimilarity'

/** A 9x8 gradient-ish thumbnail: left to right brightness ramp with a per-row twist, so it has real structure. */
const thumb = (seed: number, noise = 0): number[] =>
  Array.from({ length: 72 }, (_, i) => {
    const x = i % 9
    const y = Math.floor(i / 9)
    const base = ((x * 17 + y * 29 + seed * 53) % 200) + 20
    return base + (noise ? ((i * 7) % (noise * 2 + 1)) - noise : 0)
  })

describe('differenceHash', () => {
  it('is 16 hex digits and the same for the same picture', () => {
    const h = differenceHash(thumb(1))
    expect(h).toMatch(/^[0-9a-f]{16}$/)
    expect(differenceHash(thumb(1))).toBe(h)
  })
  it('ignores small brightness noise but separates different pictures', () => {
    const a = differenceHash(thumb(1))!
    expect(hammingDistance(a, differenceHash(thumb(1, 2))!)).toBeLessThanOrEqual(5)
    expect(hammingDistance(a, differenceHash(thumb(4))!)).toBeGreaterThan(5)
  })
  it('has nothing to say about a flat color', () => {
    expect(differenceHash(new Array(72).fill(200))).toBeNull()
    expect(differenceHash(new Array(72).fill(0).map((_, i) => 100 + (i % 2)))).toBeNull()
  })
  it('needs a full thumbnail', () => { expect(differenceHash([1, 2, 3])).toBeNull() })
})

describe('hammingDistance', () => {
  it('counts differing bits and refuses malformed hashes', () => {
    expect(hammingDistance('0000000000000000', 'ffffffffffffffff')).toBe(64)
    expect(hammingDistance('0000000000000000', '0000000000000001')).toBe(1)
    expect(hammingDistance('abc', '0000000000000000')).toBe(Infinity)
    expect(hammingDistance(undefined, '0000000000000000')).toBe(Infinity)
    expect(hammingDistance('zzzzzzzzzzzzzzzz', '0000000000000000')).toBe(Infinity)
  })
})

describe('grayFromRgba', () => {
  it('treats transparent pixels as white so a cutout and its original can still match', () => {
    const gray = grayFromRgba([0, 0, 0, 0, 0, 0, 0, 255], 2)
    expect(gray[0]).toBeCloseTo(255)
    expect(gray[1]).toBeCloseTo(0)
  })
})

describe('findSimilar', () => {
  const fp = (sha: string | undefined, seed: number | null, aspect = 1.5, noise = 0): Fingerprint => ({ sha256: sha, dhash: seed === null ? undefined : differenceHash(thumb(seed, noise)) ?? undefined, aspect })

  it('marks an exact copy and points it at the first photo', () => {
    const r = findSimilar([{ id: 'a', fp: fp('s1', 1) }, { id: 'b', fp: fp('s2', 4) }, { id: 'c', fp: fp('s1', 1) }])
    expect([...r.entries()]).toEqual([['c', { id: 'a', exact: true }]])
  })
  it('marks a resized or recompressed copy as similar, not exact', () => {
    const r = findSimilar([{ id: 'a', fp: fp('s1', 1) }, { id: 'b', fp: fp('s9', 1, 1.5, 2) }])
    expect(r.get('b')).toEqual({ id: 'a', exact: false })
  })
  it('never calls a different shape a copy', () => {
    const r = findSimilar([{ id: 'a', fp: fp('s1', 1, 1.5) }, { id: 'b', fp: fp('s2', 1, 0.6) }])
    expect(r.size).toBe(0)
  })
  it('leaves different photos alone', () => {
    const r = findSimilar([{ id: 'a', fp: fp('s1', 1) }, { id: 'b', fp: fp('s2', 4) }, { id: 'c', fp: fp('s3', 6) }])
    expect(r.size).toBe(0)
  })
  it('does not match flat images or photos without a fingerprint', () => {
    const flat: Fingerprint = { sha256: 'f1', dhash: undefined, aspect: 1 }
    const r = findSimilar([{ id: 'a', fp: flat }, { id: 'b', fp: { ...flat, sha256: 'f2' } }, { id: 'c', fp: undefined }, { id: 'd', fp: {} }])
    expect(r.size).toBe(0)
  })
  it('keeps pointing later copies at the same first photo', () => {
    const r = findSimilar([{ id: 'a', fp: fp('s1', 1) }, { id: 'b', fp: fp('s1', 1) }, { id: 'c', fp: fp('s9', 1, 1.5, 1) }])
    expect(r.get('b')?.id).toBe('a')
    expect(r.get('c')?.id).toBe('a')
  })
})

import { assetSourceLine } from '../assetSource'
import { recommendAssets } from '../profileSuggestions'
import { rankLogos } from '../personalizationPlan'
import type { DiscoveredAsset } from '../types'

const asset = (id: string, extra: Partial<DiscoveredAsset> = {}): DiscoveredAsset => ({
  id, sourceUrl: `https://s.test/${id}.png`, previewUrl: `https://s.test/${id}.png`, sourceType: 'website', category: 'logo',
  recommended: true, rejected: false, assignedSection: 'none', autoAssigned: false, ...extra,
} as unknown as DiscoveredAsset)

describe('copies in the rest of the app', () => {
  it('says so in the source line, and says nothing for an original', () => {
    expect(assetSourceLine({ sourcePage: 'https://s.test/', similarTo: { id: 'a', exact: true } })).toContain('Same photo as another one')
    expect(assetSourceLine({ sourcePage: 'https://s.test/', similarTo: { id: 'a', exact: false } })).toContain('Looks like another photo')
    expect(assetSourceLine({ sourcePage: 'https://s.test/' })).not.toMatch(/photo/)
  })
  it('recommends the original logo, not its later copy', () => {
    const list = [asset('a'), asset('b', { similarTo: { id: 'a', exact: true } })]
    expect(rankLogos(list).map((x) => x.id)).toEqual(['a'])
    expect(recommendAssets(list, { sections: ['logo'] }).map((r) => r.assetId)).toEqual(['a'])
  })
})
