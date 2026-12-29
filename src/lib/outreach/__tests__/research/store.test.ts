import { describe, it, expect } from 'vitest'
import { createResearchStore, STORE_KEY, MAX_ENTRIES, MAX_BYTES } from '../../research/store.js'
import { researchRefs, needsResearchAgain } from '../../research/state.js'
import { resultToProfile } from '../../research/client.js'
import { normalizeEnrichment } from '../../research/profile.js'
import { ENRICHMENT, BEAM_TODAY } from './fixtures'
import { registerTokenSource, contactValues, defaultDraft, loadDraft, fillTemplate } from '../../draft.js'
import { researchValues } from '../../research/personalize.js'

const memory = (initial: Record<string, string> = {}) => { const m = { ...initial }; return { m, getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v }, removeItem: (k: string) => { delete m[k] } } }

describe('shared research store', () => {
  it('keeps one public result per business and reloads it', () => {
    const s = memory(); const a = createResearchStore(s as never)
    a.set('acme.example', { fetchedAt: '2026-12-01T00:00:00.000Z', profile: { n: 1 } })
    expect(createResearchStore(s as never).get('acme.example')).toMatchObject({ profile: { n: 1 } })
    expect(createResearchStore(s as never).get('nope.example')).toBeNull()
  })
  it('keeps the newest entries within the limit', () => {
    const s = memory(); const st = createResearchStore(s as never)
    for (let i = 0; i < MAX_ENTRIES + 10; i++) st.set(`s${i}.example`, { fetchedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() })
    expect(st.keys()).toHaveLength(MAX_ENTRIES); expect(st.get('s0.example')).toBeNull(); expect(st.get(`s${MAX_ENTRIES + 9}.example`)).not.toBeNull()
  })
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()
  it('keeps more than the old 60 and up to the largest campaign tier (500), dropping the oldest only beyond it', () => {
    const s = memory(); const st = createResearchStore(s as never)
    for (let i = 0; i < 500; i++) st.set(`s${i}.example`, { fetchedAt: at(i), profile: { n: i } })
    expect(st.keys()).toHaveLength(500); expect(st.get('s0.example')).not.toBeNull() // a 500-contact campaign loses nobody
    expect(Object.keys(JSON.parse(s.m[STORE_KEY]))).toHaveLength(500)
    st.set('s500.example', { fetchedAt: at(500) })
    expect(st.keys()).toHaveLength(500); expect(st.get('s0.example')).toBeNull(); expect(st.get('s1.example')).not.toBeNull(); expect(st.get('s500.example')).not.toBeNull()
  })
  it('fits the largest tier at the measured size of a real profile (about 3 KB each) well inside the byte budget', () => {
    const quick = resultToProfile(BEAM_TODAY, { website: 'https://acme-plumbing.example', depth: 'quick', quick: normalizeEnrichment(ENRICHMENT) }).profile
    const entry = (i: number) => ({ website: 'https://acme-plumbing.example', depth: 'quick', categories: [], fetchedAt: at(i), profile: quick, degraded: '' })
    expect(JSON.stringify(entry(0)).length).toBeLessThan(5000); expect(MAX_BYTES).toBeLessThan(3_000_000) // well under a browser's ~5 MB for the whole site
    const s = memory(); const st = createResearchStore(s as never)
    for (let i = 0; i < 500; i++) st.set(`site${i}.example`, entry(i))
    expect(st.keys()).toHaveLength(500); expect(s.m[STORE_KEY].length).toBeLessThan(MAX_BYTES)
  })
  it('drops entries the open campaign does not point at before any it does, even when those are older', () => {
    const s = memory(); const mine = ['s0.example', 's1.example', 's2.example']
    const st = createResearchStore(s as never, { protect: () => mine })
    for (let i = 0; i < 510; i++) st.set(`s${i}.example`, { fetchedAt: at(i) })
    expect(st.keys()).toHaveLength(500)
    for (const k of mine) expect(st.get(k)).not.toBeNull() // the three oldest survive because the campaign uses them
    expect(st.get('s3.example')).toBeNull(); expect(st.get('s12.example')).toBeNull(); expect(st.get('s13.example')).not.toBeNull()
  })
  it('protect(keys) works after creation, and with no protection nothing changes (oldest first)', () => {
    const st = createResearchStore(memory() as never); st.protect(['s0.example'])
    for (let i = 0; i < 501; i++) st.set(`s${i}.example`, { fetchedAt: at(i) })
    expect(st.get('s0.example')).not.toBeNull(); expect(st.get('s1.example')).toBeNull()
    const plain = createResearchStore(memory() as never)
    for (let i = 0; i < 501; i++) plain.set(`s${i}.example`, { fetchedAt: at(i) })
    expect(plain.get('s0.example')).toBeNull()
  })
  it('the byte budget drops the oldest unprotected entries first, and a protected one last', () => {
    const s = memory(); const st = createResearchStore(s as never, { protect: () => ['big0'] })
    const big = (i: number) => ({ fetchedAt: at(i), profile: { text: 'x'.repeat(100_000) } })
    for (let i = 0; i < 40; i++) st.set(`big${i}`, big(i))
    expect(s.m[STORE_KEY].length).toBeLessThanOrEqual(MAX_BYTES)
    expect(st.keys().length).toBeLessThan(40); expect(st.keys().length).toBeGreaterThan(10)
    expect(st.get('big0')).not.toBeNull(); expect(st.get('big1')).toBeNull(); expect(st.get('big39')).not.toBeNull()
  })
  it('skips an entry that does not fit and keeps the smaller ones, protected ones included', () => {
    const s = memory(); const st = createResearchStore(s as never, { protect: () => ['small0', 'small1'] })
    st.set('huge', { fetchedAt: at(100), profile: { t: 'b'.repeat(MAX_BYTES - 500) } }) // newest, and too big to sit beside the campaign's own entries
    for (let i = 0; i < 5; i++) st.set(`small${i}`, { fetchedAt: at(i), profile: { t: 'a'.repeat(1000) } })
    for (let i = 0; i < 5; i++) expect(st.get(`small${i}`)).not.toBeNull() // the huge one is skipped, not allowed to empty the store
    expect(st.get('huge')).toBeNull()
    const st2 = createResearchStore(memory() as never)
    st2.set('huge', { fetchedAt: at(100), profile: { t: 'b'.repeat(MAX_BYTES) } })
    for (let i = 0; i < 5; i++) st2.set(`small${i}`, { fetchedAt: at(i), profile: { t: 'a'.repeat(1000) } })
    expect(st2.keys().sort()).toEqual(['small0', 'small1', 'small2', 'small3', 'small4']) // the older oversize entry makes way; the small ones all fit
  })
  it('always keeps the entry just written, even when the campaign\'s existing profiles fill the budget', () => {
    const mine = Array.from({ length: 30 }, (_, i) => `mine${i}`)
    const s = memory(); const st = createResearchStore(s as never, { protect: () => mine })
    for (const k of mine) st.set(k, { fetchedAt: at(50), profile: { t: 'c'.repeat(90_000) } }) // 30 x 90 KB leaves little room
    st.set('inflight', { fetchedAt: at(1), profile: { t: 'd'.repeat(90_000) } }) // older timestamp than all of them
    expect(st.get('inflight')).not.toBeNull()
    expect(Buffer.byteLength(s.m[STORE_KEY])).toBeLessThanOrEqual(MAX_BYTES)
  })
  it('measures the budget in real UTF-8 bytes, not characters', () => {
    const s = memory(); const st = createResearchStore(s as never)
    for (let i = 0; i < 40; i++) st.set(`u${i}`, { fetchedAt: at(i), profile: { t: '€'.repeat(100_000) } }) // 3 bytes per character
    expect(Buffer.byteLength(s.m[STORE_KEY])).toBeLessThanOrEqual(MAX_BYTES)
    expect(st.keys().length).toBeLessThan(10); expect(st.get('u39')).not.toBeNull()
  })
  it('counts no trailing comma: a store that is exactly MAX_BYTES keeps every entry', () => {
    const mk = (n: number, i: number) => ({ fetchedAt: at(i), p: 'z'.repeat(n) })
    const base = Buffer.byteLength(JSON.stringify({ a: mk(0, 1), b: mk(0, 2) })); const pad = MAX_BYTES - base
    const s = memory(); const st = createResearchStore(s as never)
    st.set('a', mk(pad - 5, 1)); st.set('b', mk(5, 2))
    expect(Buffer.byteLength(s.m[STORE_KEY])).toBe(MAX_BYTES); expect(st.keys().sort()).toEqual(['a', 'b'])
  })
  it('keeps the newest entry even if it alone is over the budget, and a full store with a failing protect source still does not throw', () => {
    const st = createResearchStore(memory() as never); st.set('huge', { fetchedAt: at(1), profile: { t: 'y'.repeat(MAX_BYTES + 10) } })
    expect(st.get('huge')).not.toBeNull()
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') }, removeItem: () => { throw new Error('blocked') } }
    const p = createResearchStore(full as never, { protect: () => { throw new Error('bad source') } })
    expect(() => p.set('a', { fetchedAt: 't' })).not.toThrow(); expect(p.get('a')).not.toBeNull()
  })
  it('survives corrupt, blocked and full storage without throwing', () => {
    expect(createResearchStore(memory({ [STORE_KEY]: '{not json' }) as never).get('x')).toBeNull()
    expect(createResearchStore(memory({ [STORE_KEY]: '[1,2]' }) as never).keys()).toEqual([])
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') }, removeItem: () => { throw new Error('blocked') } }
    const st = createResearchStore(full as never)
    expect(() => st.set('a', { fetchedAt: 't' })).not.toThrow()
    expect(st.get('a')).toMatchObject({ fetchedAt: 't' }) // a failed write still leaves it usable in this session
    expect(() => st.clear()).not.toThrow(); expect(st.get('a')).toBeNull()
    expect(createResearchStore(null as never).get('a')).toBeNull()
  })
})

describe('approved research reaches the {{tokens}}', () => {
  const contact = { id: '1', firstName: 'Sam', company: 'Acme', website: 'https://acme.example' }
  it('with no source registered the values are exactly the contact’s own', () => {
    registerTokenSource(null)
    expect(contactValues(contact)).toMatchObject({ firstname: 'Sam', company: 'Acme' }); expect(contactValues(contact)).not.toHaveProperty('product')
  })
  it('adds approved facts, never overrides what the contact already has, and ignores a failing source', () => {
    registerTokenSource(() => ({ product: 'water heaters', company: 'WRONG Co' }))
    expect(contactValues(contact)).toMatchObject({ firstname: 'Sam', company: 'Acme', product: 'water heaters' })
    expect(fillTemplate('Hi {{firstname}}, about {{product}} at {{company}}', contactValues(contact), {})).toBe('Hi Sam, about water heaters at Acme')
    expect(contactValues({ ...contact, company: '' }).company).toBe('WRONG Co') // an empty contact field may be filled by an approved fact
    registerTokenSource(() => { throw new Error('boom') })
    expect(contactValues(contact)).toMatchObject({ firstname: 'Sam', company: 'Acme' })
    registerTokenSource(null)
  })
  it('the spoken greeting and the written text come from the same values', () => {
    const rec = { approved: { product: 'water heaters' }, overrides: {} }
    registerTokenSource(() => researchValues(rec).values)
    const t = 'Hi {{firstname}}, I noticed {{product}}.'
    expect(fillTemplate(t, contactValues(contact), {})).toBe('Hi Sam, I noticed water heaters.')
    registerTokenSource(null)
  })
  it('a saved draft keeps its research records, and an old draft loads with none', () => {
    const d = { ...defaultDraft(), research: { 1: { status: 'complete', overrides: { a: 'b' } } } }
    const mem = memory({ 'outreach-draft-v1': JSON.stringify(d) })
    expect(loadDraft(mem as never).research).toEqual({ 1: { status: 'complete', overrides: { a: 'b' } } })
    const old = { ...d }; delete (old as Record<string, unknown>).research
    expect(loadDraft(memory({ 'outreach-draft-v1': JSON.stringify(old) }) as never).research).toEqual({})
    expect(loadDraft(memory({ 'outreach-draft-v1': JSON.stringify({ ...d, research: [1] }) }) as never).research).toEqual({})
  })
})

describe('which business ids a campaign still needs, and a finished prospect without its profile', () => {
  it('lists the ids the records point at, once each', () => {
    expect(researchRefs({ 1: { identity: 'a.example', snapshot: { ref: 'a.example' } }, 2: { identity: 'a.example' }, 3: { snapshot: { ref: 'b.example' } }, 4: {} }).sort()).toEqual(['a.example', 'b.example'])
    expect(researchRefs(undefined)).toEqual([])
  })
  it('treats complete or partial with no stored profile as needing research again, and nothing else', () => {
    expect(needsResearchAgain({ status: 'complete' }, null)).toBe(true); expect(needsResearchAgain({ status: 'partial' }, null)).toBe(true)
    expect(needsResearchAgain({ status: 'complete' }, { p: 1 })).toBe(false)
    for (const status of ['queued', 'running', 'failed', 'cancelled', 'resumable']) expect(needsResearchAgain({ status }, null)).toBe(false)
    expect(needsResearchAgain(undefined, null)).toBe(false)
  })
})
