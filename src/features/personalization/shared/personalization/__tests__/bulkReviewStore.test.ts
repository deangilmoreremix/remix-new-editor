import { describe, expect, it } from 'vitest'
import { cleanReview, loadReviews, saveReviews } from '../bulkReviewStore'

const photo = { refId: 'a', url: 'https://x.example/a.jpg', sourcePage: 'https://x.example/', label: 'A', reasons: ['r'], category: 'logo' }
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }

describe('bulk review store', () => {
  it('keeps a person’s choices and drops anything unsafe or unknown', () => {
    const out = cleanReview({
      approvedSig: 'sig', approvedAt: '2026-12-10T00:00:00Z',
      overrides: { logo: photo, background: null, nope: photo, opening: { ...photo, url: 'http://insecure.example/a.jpg' }, closing: { ...photo, sourcePage: 'javascript:1' } },
      extra: 'ignored',
    })
    expect(out.approvedSig).toBe('sig')
    expect(Object.keys(out.overrides!).sort()).toEqual(['background', 'logo'])
    expect(out.overrides!.background).toBeNull()
    expect(out).not.toHaveProperty('extra')
  })
  it('round-trips through storage and ignores empty reviews', () => {
    const s = mem()
    saveReviews({ 'a.example': { approvedSig: 's' }, 'b.example': {}, 'c.example': { overrides: { logo: photo } } }, s)
    const back = loadReviews(s)
    expect(Object.keys(back).sort()).toEqual(['a.example', 'c.example'])
  })
  it('reads nothing from broken storage instead of throwing', () => {
    expect(loadReviews({ getItem: () => '{not json' })).toEqual({})
    expect(loadReviews(null)).toEqual({})
    expect(() => saveReviews({ 'a.example': { approvedSig: 's' } }, { setItem: () => { throw new Error('full') } })).not.toThrow()
  })
})
