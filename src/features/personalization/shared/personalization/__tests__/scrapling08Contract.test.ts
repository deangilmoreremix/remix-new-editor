// Task 08: the app-side readers of the worker response accept the old shape, the new shape, partial and garbage input.
import { describe, it, expect } from 'vitest'
import { businessContentFromBeamProfile, isExpired, offerTerms } from '../beamProfileContent'
import { normalizeBeamResult, normalizeBeamAsset, normalizeBlockedReason } from '../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'

const GARBAGE: unknown[] = [null, undefined, 0, 'x', [], true,
  { products: {}, services: 'x', social_profiles: 'x', phone: 5, email: [], brand: 'x', name: { a: 1 } },
  { products: [null, 1, { name: 5 }], services: [undefined], social_profiles: { facebook: 'javascript:alert(1)', instagram: 'http://insta.example/a', youtube: 'data:text/html,x', tiktok: 'https://user:pw@tiktok.example/a' } }]

describe('businessContentFromBeamProfile', () => {
  GARBAGE.forEach((g, i) => it(`garbage #${i} never throws and returns an object`, () => {
    const out = businessContentFromBeamProfile(g as never)
    expect(typeof out).toBe('object')
    const s = JSON.stringify(out)
    expect(s).not.toMatch(/javascript:|data:text|http:\/\/|user:pw/)
  }))
  it('old worker (no videos/offers/contacts/testimonials/locations) fills the name', () => {
    expect(businessContentFromBeamProfile({ name: 'Joe', products: [{ name: 'Pizza', source_url: 'https://j.example' }] } as never).businessName).toBe('Joe')
  })
  it('a new-shape profile with extra keys is accepted', () => {
    expect(() => businessContentFromBeamProfile({ name: 'Joe', video_items: [{ url: 'x' }], contact_points: [null], future_field: 1 } as never)).not.toThrow()
  })
})

describe('isExpired / offerTerms', () => {
  it('handles junk dates and rows', () => {
    expect(isExpired('not a date')).toBe(false)
    expect(isExpired('2020-01-01')).toBe(true)
    expect(isExpired('2099-01-01')).toBe(false)
    expect(isExpired(undefined)).toBe(false)
    expect(offerTerms({ text: 'x', source_url: '' } as never)).toBe('')
  })
})

describe('normalizeBeamResult', () => {
  it('null / empty / garbage lists', () => {
    expect(normalizeBeamResult(null)).toBeNull()
    expect(() => normalizeBeamResult({ discovered_assets: 'x', business_profile: 5 } as never)).not.toThrow()
    const r = normalizeBeamResult({ discovered_assets: [null, 1, { preview_url: 5 }, { preview_url: 'javascript:alert(1)', category: 'logo' }, { preview_url: 'https://a.example/x.png', category: 'logo', id: 'a' }] } as never) as { count: number }
    expect(r.count).toBe(1)
  })
  it('hostile asset addresses are dropped', () => {
    for (const u of ['javascript:alert(1)', 'data:image/png;base64,AA', '//evil.example/a.png', 'ftp://x/a.png']) {
      expect(normalizeBeamAsset({ id: 'a', preview_url: u, category: 'logo' } as never)).toBeNull()
    }
  })
  it('passes the profile through untouched, including keys it does not know', () => {
    const r = normalizeBeamResult({ discovered_assets: [], business_profile: { videos: [], future_field: 1 } } as never) as { businessProfile: { future_field: number } }
    expect(r.businessProfile.future_field).toBe(1)
  })
})

describe('normalizeBeamResult usage and blocked_reason (R4)', () => {
  const base = { discovered_assets: [], depth: 'deep', pages_crawled: 1, raw_candidates: 0, duration_ms: 5, cache_hit: false }
  it('old worker shape: both keys undefined', () => {
    const r = normalizeBeamResult(base as never) as Record<string, unknown>
    expect(r.usage).toBeUndefined()
    expect(r.blockedReason).toBeUndefined()
  })
  it('carries usage and blocked_reason', () => {
    const r = normalizeBeamResult({ ...base, usage: { pages_crawled: 3, bytes_fetched: 10, duration_ms: 20, pages_blocked: 1 }, blocked_reason: 'captcha' } as never) as Record<string, unknown>
    expect(r.usage).toEqual({ pagesCrawled: 3, bytesFetched: 10, durationMs: 20, pagesBlocked: 1 })
    expect(r.blockedReason).toBe('captcha')
  })
  it('garbage values never throw and are dropped', () => {
    const r = normalizeBeamResult({ ...base, usage: { pages_crawled: 'x', bytes_fetched: -1, duration_ms: NaN }, blocked_reason: { a: 1 } } as never) as Record<string, unknown>
    expect(r.usage).toBeUndefined()
    expect(r.blockedReason).toBeUndefined()
    expect(() => normalizeBeamResult({ ...base, usage: 5, blocked_reason: 7 } as never)).not.toThrow()
    expect(normalizeBlockedReason('a\u0000b<script>')).toBe('a b<script>')
  })
})
