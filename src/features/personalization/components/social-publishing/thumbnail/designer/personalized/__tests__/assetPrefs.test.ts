import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_REMEMBERED, REJECTED_KEY, ROLES_KEY, getRejected, getRoles, rejectAndForget, rejectAsset, restoreAsset, setRole } from '../assetPrefs'

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, m } }
let s: ReturnType<typeof mem>
beforeEach(() => { s = mem() })

describe('asset preferences', () => {
  it('rejects and restores, without duplicates', () => {
    rejectAsset('https://a/1.png', s); rejectAsset('https://a/1.png', s); rejectAsset('https://a/2.png', s)
    expect(getRejected(s)).toEqual(['https://a/1.png', 'https://a/2.png'])
    restoreAsset('https://a/1.png', s)
    expect(getRejected(s)).toEqual(['https://a/2.png'])
  })
  it('keeps only the newest entries when full', () => {
    for (let i = 0; i < MAX_REMEMBERED + 5; i++) rejectAsset(`https://a/${i}.png`, s)
    const r = getRejected(s)
    expect(r).toHaveLength(MAX_REMEMBERED); expect(r[r.length - 1]).toBe(`https://a/${MAX_REMEMBERED + 4}.png`); expect(r).not.toContain('https://a/0.png')
  })
  it('a role approves the picture and replaces an earlier role', () => {
    rejectAsset('https://a/1.png', s)
    setRole('https://a/1.png', 'logo', s)
    expect(getRejected(s)).toEqual([]); expect(getRoles(s)).toEqual({ 'https://a/1.png': 'logo' })
    setRole('https://a/1.png', 'product', s)
    expect(getRoles(s)).toEqual({ 'https://a/1.png': 'product' })
  })
  it('rejecting forgets the role', () => {
    setRole('https://a/1.png', 'team', s); rejectAndForget('https://a/1.png', s)
    expect(getRoles(s)).toEqual({}); expect(getRejected(s)).toEqual(['https://a/1.png'])
  })
  it('treats damaged or blocked storage as empty and never throws', () => {
    s.m.set(REJECTED_KEY, '{not json'); s.m.set(ROLES_KEY, JSON.stringify({ 'https://a/1.png': 'hacker', 'https://a/2.png': 'logo' }))
    expect(getRejected(s)).toEqual([]); expect(getRoles(s)).toEqual({ 'https://a/2.png': 'logo' })
    const blocked = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(getRejected(blocked)).toEqual([]); expect(() => rejectAsset('u', blocked)).not.toThrow()
  })
})
