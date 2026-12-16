import { describe, it, expect } from 'vitest'
import { cleanText, safeUrl, hostOf, pageKindOf, sourced, emptyProfile, normalizeEnrichment, normalizeBeam, mergeProfiles, validateProfile,
  scopeKey, cacheSatisfies, isFresh, PROFILE_SCHEMA, TTL_MS } from '../../research/profile.js'
import { ENRICHMENT, BEAM_TODAY, BEAM_CONTRACT, T, NOW } from './fixtures'

describe('untrusted text and addresses', () => {
  it('strips tags and control characters from scraped text and caps its length', () => {
    expect(cleanText('Hello <script>alert(1)</script>\u0000 world\n\tOK')).toBe('Hello alert(1) world OK')
    expect(cleanText('x'.repeat(500), 20)).toHaveLength(20)
  })
  it('accepts normal https addresses and rejects everything unsafe', () => {
    expect(safeUrl('https://acme.example/a?b=1')).toBe('https://acme.example/a?b=1')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'http://127.0.0.1/', 'http://localhost/', 'http://10.0.0.1/', 'http://192.168.1.1/',
      'http://172.16.0.9/', 'http://169.254.169.254/latest', 'http://100.64.0.1/', 'https://user:pw@acme.example/', 'https://intranet/', '', null, undefined]) expect(safeUrl(bad as string), String(bad)).toBe('')
  })
  it('names a business by its host, without www and case', () => {
    expect(hostOf('WWW.Acme.Example/path')).toBe('acme.example')
    expect(hostOf('not a site')).toBe('')
    expect(hostOf('')).toBe('')
  })
  it('infers a page kind from its address and says so elsewhere (callers label it inferred)', () => {
    expect(pageKindOf('https://a.example/')).toBe('home')
    expect(pageKindOf('https://a.example/our-story')).toBe('about')
    expect(pageKindOf('https://a.example/menu/dinner')).toBe('menu')
    expect(pageKindOf('https://a.example/locations/tampa')).toBe('locations')
    expect(pageKindOf('https://a.example/careers')).toBe('careers')
    expect(pageKindOf('https://a.example/zzz')).toBe('other')
  })
  it('refuses a fact without provenance', () => {
    expect(sourced('x', { sourceUrl: '', method: 'm' })).toBeNull()
    expect(sourced('x', { sourceUrl: 'http://127.0.0.1/', method: 'm' })).toBeNull()
    expect(sourced('x', { sourceUrl: 'https://a.example/', method: '' })).toBeNull()
    expect(sourced('  ', { sourceUrl: 'https://a.example/', method: 'm' })).toBeNull()
    expect(sourced('x', { sourceUrl: 'https://a.example/', method: 'm', confidence: 7 })?.confidence).toBe(1)
  })
})

describe('quick engine -> profile', () => {
  const p = normalizeEnrichment(ENRICHMENT as never)
  it('keeps every fact with its source page, method and time', () => {
    expect(p.schemaVersion).toBe(PROFILE_SCHEMA)
    const email = p.contacts.find((c) => c.value.kind === 'email')!
    expect(email).toMatchObject({ value: { kind: 'email', value: 'hello@acme-plumbing.example' }, sourceUrl: 'https://www.acme-plumbing.example/contact', method: 'mailto', discoveredAt: T, confidence: 0.9 })
    expect(p.locations[0].value.address).toBe('12 Main St, Tampa FL')
  })
  it('rejects an unsafe social link and keeps the safe one', () => {
    const social = p.contacts.filter((c) => c.value.kind.startsWith('social:'))
    expect(social.map((c) => c.value.kind)).toEqual(['social:facebook'])
  })
  it('labels page kinds as inferred', () => {
    const about = p.pages.find((x) => x.value.url.endsWith('/about'))!
    expect(about.value.kind).toBe('about')
    expect(about.inferred).toBe(true)
  })
  it('says the picture is incomplete when a page was skipped, robots blocked, or the site needs JavaScript', () => {
    expect(p.coverage).toMatchObject({ known: true, incomplete: true, skipped: ['https://www.acme-plumbing.example/private'], skippedReasons: { 'https://www.acme-plumbing.example/private': 'robots' } })
    const clean = normalizeEnrichment({ ...ENRICHMENT, pagesSkipped: [] } as never)
    expect(clean.coverage.incomplete).toBe(false)
    expect(normalizeEnrichment({ ...ENRICHMENT, pagesSkipped: [], robots: { checked: true, status: 'disallow-all' } } as never).coverage.incomplete).toBe(true)
    expect(normalizeEnrichment({ ...ENRICHMENT, pagesSkipped: [], jsRendered: true } as never).coverage.incomplete).toBe(true)
  })
  it('records video found on the page; an absent signal stays absent (never "has no video")', () => {
    expect(p.videos[0].value.kinds).toEqual(['youtube'])
    expect(normalizeEnrichment({ ...ENRICHMENT, siteSignals: undefined } as never).videos).toEqual([])
  })
  it('gives an empty, valid profile for a missing or unusable result', () => {
    expect(normalizeEnrichment(null as never).contacts).toEqual([])
    expect(validateProfile(normalizeEnrichment({ website: 'http://127.0.0.1/' } as never))).toEqual(expect.any(Array))
  })
})

describe('worker -> profile', () => {
  it('today the worker sends assets and a page count only: the profile is empty and coverage is UNKNOWN, never complete', () => {
    const p = normalizeBeam(BEAM_TODAY, { website: 'https://acme-plumbing.example/' })
    expect(p.businessName).toBeNull()
    expect(p.products).toEqual([])
    expect(p.coverage).toMatchObject({ known: false, incomplete: true, pagesCrawled: 7 })
  })
  it('keeps relevant assets and drops irrelevant ones and ones on private hosts', () => {
    const p = normalizeBeam(BEAM_TODAY, { website: 'https://acme-plumbing.example/' })
    expect(p.assets.map((a) => a.id)).toEqual(['disc_1', 'disc_2'])
    expect(p.assets[0]).toMatchObject({ category: 'logo', qualityScore: 0.9, sourceUrl: 'https://acme-plumbing.example/' })
  })
  it('maps a populated profile (contract fixture) with sources, and never lets an offer pass as current', () => {
    const p = normalizeBeam(BEAM_CONTRACT, { website: 'https://acme-plumbing.example/' })
    expect(p.businessName?.value).toBe('Acme Plumbing')
    expect(p.products[0].value).toMatchObject({ name: 'Water heater', description: 'Tankless units', price: '$1,200', imageUrl: 'https://acme-plumbing.example/img/heater.jpg' })
    expect(p.products[0].sourceUrl).toBe('https://acme-plumbing.example/products/heater')
    expect(p.testimonials[0].value).toMatchObject({ quote: 'Fast and tidy.', permission: 'unknown' })
    expect(p.offers[0].value).toMatchObject({ title: '10% off drain cleaning', freshness: 'unknown' })
    expect(p.offers[0].value.expiresAt).toBeUndefined()
    expect(isFresh(p.offers[0], 'offers', NOW)).toBe(true) // fresh in TIME; it is still unreviewed and has no end date, which callers must check
    expect(p.brand.colors.map((c) => c.value)).toEqual(['#0a5cff', '#0a5cff', '#ffffff']) // "red" is not a hex colour: dropped
    expect(p.brand.messaging.map((m) => m.value.kind)).toEqual(['slogan', 'headline'])
    expect(p.videos[0].value.url).toBe('https://acme-plumbing.example/media/intro.mp4')
    expect(validateProfile(p)).toEqual([])
  })
})

describe('the app’s job route (camelCase) is read like the worker (snake_case)', () => {
  it('maps the route’s asset shape, honours a rejected flag and keeps the page count', () => {
    const route = { pagesCrawled: 4, discoveredAssets: [
      { id: 'a1', sourceUrl: 'https://acme-plumbing.example/i/logo.png', previewUrl: 'https://acme-plumbing.example/i/logo.png', category: 'logo', qualityScore: 0.8, sourcePage: 'https://acme-plumbing.example/', altText: 'Acme <b>logo</b>', isSiteLogo: true, rejected: false },
      { id: 'a2', sourceUrl: 'https://acme-plumbing.example/i/x.png', previewUrl: 'https://acme-plumbing.example/i/x.png', category: 'product', rejected: true },
    ] }
    const p = normalizeBeam(route, { website: 'https://acme-plumbing.example/' })
    expect(p.assets).toHaveLength(1)
    expect(p.assets[0]).toMatchObject({ id: 'a1', category: 'logo', qualityScore: 0.8, sourceUrl: 'https://acme-plumbing.example/', altText: 'Acme logo', isSiteLogo: true })
    expect(p.coverage.pagesCrawled).toBe(4)
  })
  it('keeps empty text and unnamed items out of the profile', () => {
    const p = normalizeBeam({ ...BEAM_CONTRACT, business_profile: { ...BEAM_CONTRACT.business_profile, products: [{ name: '  ', source_url: 'https://acme-plumbing.example/p' }], testimonials: [{ text: '', source_url: 'https://acme-plumbing.example/r' }], brand: { ...BEAM_CONTRACT.business_profile.brand, slogan: '', headline: '', offers: ['', '  '] } } }, { website: 'https://acme-plumbing.example/' })
    expect(p.products).toEqual([]); expect(p.testimonials).toEqual([]); expect(p.brand.messaging).toEqual([]); expect(p.offers).toEqual([])
  })
})

describe('merging and validating', () => {
  it('a quick read and a deeper read of one business merge without losing or doubling facts', () => {
    const a = normalizeEnrichment(ENRICHMENT as never)
    const b = normalizeBeam(BEAM_CONTRACT, { website: 'https://acme-plumbing.example/' })
    const m = mergeProfiles(a, mergeProfiles(a, b))
    expect(m.contacts.filter((c) => c.value.kind === 'email').length).toBeGreaterThanOrEqual(1)
    expect(m.products).toHaveLength(1)
    expect(new Set(m.pages.map((x) => x.value.url)).size).toBe(m.pages.length)
    expect(mergeProfiles(a, undefined as never)).toBe(a)
  })
  it('stays incomplete unless a source with known coverage says otherwise, and incomplete if any known source says so', () => {
    const known = (incomplete: boolean) => ({ ...emptyProfile('https://a.example/'), coverage: { visited: [], skipped: [], incomplete, known: true } })
    const unknown = emptyProfile('https://a.example/')
    expect(mergeProfiles(unknown, unknown).coverage.incomplete).toBe(true)
    expect(mergeProfiles(known(false), unknown).coverage.incomplete).toBe(false)
    expect(mergeProfiles(known(false), known(true)).coverage.incomplete).toBe(true)
  })
  it('flags a fact with no source, a wrong schema and an unsafe asset', () => {
    const p = emptyProfile('https://a.example/')
    p.contacts.push({ value: { kind: 'email', value: 'x@a.example' }, sourceUrl: '', method: 'mailto', discoveredAt: T })
    p.assets.push({ id: 'a', url: 'http://10.0.0.1/x.png', sourceUrl: 'https://a.example/', category: 'logo', method: 'm', discoveredAt: T, altText: '' })
    const errs = validateProfile({ ...p, schemaVersion: 'old' })
    expect(errs.join('|')).toMatch(/schemaVersion/)
    expect(errs.join('|')).toMatch(/fact 0 has no safe sourceUrl/)
    expect(errs.join('|')).toMatch(/asset 0 has an unsafe url/)
  })
})

describe('cache scope and freshness', () => {
  const entry = { website: 'https://www.Acme.example/', depth: 'deep', categories: [] as string[], fetchedAt: '2026-12-01T00:00:00.000Z' }
  it('keys by business, depth, categories and schema (host spelling and www do not matter; the user does not appear)', () => {
    expect(scopeKey({ website: 'https://www.Acme.example/x', depth: 'deep', categories: ['Logo', 'product', 'logo'] })).toBe(`${PROFILE_SCHEMA}|acme.example|deep|logo,product`)
    expect(scopeKey({ website: 'acme.example', depth: 'nonsense' })).toBe(`${PROFILE_SCHEMA}|acme.example|quick|`)
    expect(scopeKey({ website: 'https://acme.example/Tampa/', depth: 'deep', path: true })).toBe(`${PROFILE_SCHEMA}|acme.example/tampa|deep|`)
    expect(scopeKey({ website: 'http://127.0.0.1/' })).toBe('')
  })
  it('a shallow stored result never answers a deeper request; a deeper one answers a shallower', () => {
    expect(cacheSatisfies({ ...entry, depth: 'quick' }, { website: 'acme.example', depth: 'deep' }, { now: NOW })).toEqual({ ok: false, reason: 'stored result is shallower than the request' })
    expect(cacheSatisfies({ ...entry, depth: 'quick' }, { website: 'acme.example', depth: 'complete_profile' }, { now: NOW }).ok).toBe(false)
    expect(cacheSatisfies({ ...entry, depth: 'complete_profile' }, { website: 'acme.example', depth: 'quick' }, { now: NOW }).ok).toBe(true)
  })
  it('requires the same business, categories covered, the same schema, and a fresh result', () => {
    expect(cacheSatisfies(entry, { website: 'other.example', depth: 'deep' }, { now: NOW }).reason).toBe('different business')
    expect(cacheSatisfies({ ...entry, categories: ['logo'] }, { website: 'acme.example', depth: 'deep', categories: ['product'] }, { now: NOW }).reason).toMatch(/categories/)
    expect(cacheSatisfies({ ...entry, categories: ['logo', 'product'] }, { website: 'acme.example', depth: 'deep', categories: ['product'] }, { now: NOW }).ok).toBe(true)
    expect(cacheSatisfies({ ...entry, schema: 'vo-public-profile/0' }, { website: 'acme.example', depth: 'deep' }, { now: NOW }).reason).toBe('different schema version')
    expect(cacheSatisfies({ ...entry, fetchedAt: '2026-11-01T00:00:00.000Z' }, { website: 'acme.example', depth: 'deep' }, { now: NOW }).reason).toBe('stored result is stale')
    expect(cacheSatisfies({ ...entry, fetchedAt: 'garbage' }, { website: 'acme.example', depth: 'deep' }, { now: NOW }).ok).toBe(false)
    expect(cacheSatisfies(null as never, { website: 'acme.example', depth: 'deep' }, { now: NOW }).ok).toBe(false)
  })
  it('offers and prices go stale after a day while a phone number lasts a week; a past end date is never fresh', () => {
    const twoDays = new Date(NOW - 2 * 24 * 3600 * 1000).toISOString()
    const fact = (over = {}) => ({ value: { title: '10% off', ...over }, sourceUrl: 'https://a.example/', method: 'm', discoveredAt: twoDays })
    expect(isFresh(fact(), 'offers', NOW)).toBe(false)
    expect(isFresh(fact(), 'default', NOW)).toBe(true)
    expect(isFresh({ ...fact(), discoveredAt: T }, 'offers', NOW)).toBe(true)
    expect(isFresh({ ...fact({ expiresAt: '2026-11-30T00:00:00.000Z' }), discoveredAt: T }, 'offers', NOW)).toBe(false)
    expect(isFresh({ ...fact(), discoveredAt: '' }, 'offers', NOW)).toBe(false)
    expect(TTL_MS.offers).toBeLessThan(TTL_MS.default)
  })
})
