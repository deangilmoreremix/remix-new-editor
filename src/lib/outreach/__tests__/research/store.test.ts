import { describe, it, expect } from 'vitest'
import { createResearchStore, STORE_KEY, MAX_ENTRIES } from '../../research/store.js'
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
