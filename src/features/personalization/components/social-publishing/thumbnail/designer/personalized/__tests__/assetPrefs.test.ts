import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_REMEMBERED, MAX_SCOPES, REJECTED_KEY, ROLES_KEY, getRejected, getRoles, prefsFor, rejectAndForget, rejectAsset, restoreAsset, setRole } from '../assetPrefs'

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

describe('choices kept for each business', () => {
  it('keeps one business\'s approvals and hidden pictures out of another\'s', () => {
    const a = prefsFor('site:nairdental.com', s); const b = prefsFor('site:smileco.com', s)
    a.approve('https://x/1.png', 'logo'); a.reject('https://x/2.png')
    expect(a.getRoles()).toEqual({ 'https://x/1.png': 'logo' }); expect(a.getRejected()).toEqual(['https://x/2.png'])
    expect(b.getRoles()).toEqual({}); expect(b.getRejected()).toEqual([])
    expect(getRoles(s)).toEqual({}); expect(getRejected(s)).toEqual([])
  })
  it('approving restores a hidden picture, hiding forgets the role, and approval can be taken back', () => {
    const p = prefsFor('site:a.com', s)
    p.reject('u'); p.approve('u', 'product'); expect(p.getRejected()).toEqual([])
    p.reject('u'); expect(p.getRoles()).toEqual({})
    p.approve('v', 'team'); p.unapprove('v'); expect(p.getRoles()).toEqual({}); expect(p.getRejected()).toEqual(['u'])
  })
  it('keeps the newest businesses and clears the oldest when full', () => {
    for (let i = 0; i < MAX_SCOPES + 3; i++) prefsFor(`site:b${i}.com`, s).approve('u', 'logo')
    expect(prefsFor('site:b0.com', s).getRoles()).toEqual({})
    expect(prefsFor(`site:b${MAX_SCOPES + 2}.com`, s).getRoles()).toEqual({ u: 'logo' })
  })
  it('never throws on blocked storage and the unscoped list is still the older shared one', () => {
    const blocked = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    const p = prefsFor('site:a.com', blocked); expect(() => p.reject('u')).not.toThrow(); expect(p.getRejected()).toEqual([])
    prefsFor('', s).reject('shared'); expect(getRejected(s)).toEqual(['shared'])
  })
})
