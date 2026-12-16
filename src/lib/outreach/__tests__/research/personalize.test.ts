import { describe, it, expect } from 'vitest'
import { offerUsable, researchValues, buildText, SCRIPT_TEMPLATES, CLOSINGS, subjectSuggestions, ctaSuggestions, senderProposal, readiness, readinessCounts } from '../../research/personalize.js'
import { NOW } from './fixtures'

const contact = { id: '1', firstName: 'Sam', lastName: 'Lee', company: 'Acme Plumbing', website: 'https://acme.example', email: 's@acme.example' }
const rec = (over = {}) => ({ contactId: '1', status: 'complete', approved: {}, overrides: {}, rejectedAssets: [], selectedBackground: null, ...over })
const hour = 3600e3

describe('only approved facts are used', () => {
  it('reads an override first, then an approved value, and nothing else', () => {
    const r = rec({ approved: { product: 'Water heater', service: 'Drain cleaning' }, overrides: { product: 'Tankless heater' } })
    expect(researchValues(r, { now: NOW }).values).toMatchObject({ product: 'Tankless heater', service: 'Drain cleaning' })
    expect(researchValues(rec(), { now: NOW }).values).toEqual({})
    expect(researchValues(rec(), { now: NOW }).left.map((l) => l.token)).toEqual(expect.arrayContaining(['product', 'service', 'city', 'offer']))
  })
  it('uses an offer only when approved and still in date; an expired or unconfirmed one is left out with the reason', () => {
    const future = new Date(NOW + 5 * 24 * hour).toISOString(), past = new Date(NOW - 5 * 24 * hour).toISOString()
    expect(offerUsable(rec({ approved: { offer: '10% off', offerExpiresAt: future } }), NOW).ok).toBe(true)
    expect(offerUsable(rec({ approved: { offer: '10% off', offerExpiresAt: past } }), NOW)).toMatchObject({ ok: false, reason: 'the offer has ended' })
    expect(offerUsable(rec({ approved: { offer: '10% off' } }), NOW).reason).toMatch(/no end date/)
    expect(offerUsable(rec({ approved: { offer: '10% off', offerConfirmedAt: new Date(NOW - 2 * hour).toISOString() } }), NOW).ok).toBe(true)
    expect(offerUsable(rec({ approved: { offer: '10% off', offerConfirmedAt: new Date(NOW - 30 * hour).toISOString() } }), NOW).ok).toBe(false)
    expect(offerUsable(rec(), NOW).reason).toBe('no approved offer')
    expect(researchValues(rec({ approved: { offer: 'x', offerExpiresAt: past } }), { now: NOW }).values.offer).toBeUndefined()
  })
})

describe('building text', () => {
  it('fills contact and approved research fields and says which it used', () => {
    const r = buildText(SCRIPT_TEMPLATES.product.text, contact, rec({ approved: { product: 'water heaters' } }), { now: NOW })
    expect(r.text).toBe('Hi Sam, I made this short video for Acme Plumbing. I noticed water heaters and had an idea for how a video could show it off.')
    expect(r.used).toEqual(expect.arrayContaining([{ token: 'product', value: 'water heaters', from: 'research' }, { token: 'firstname', value: 'Sam', from: 'contact' }]))
  })
  it('drops a sentence whose researched fact is missing instead of guessing, and gives a natural greeting with no first name', () => {
    const r = buildText(SCRIPT_TEMPLATES.product.text, { ...contact, firstName: '' }, rec(), { fallbacks: { firstname: 'there' }, now: NOW })
    expect(r.text).toBe('Hi there, I made this short video for Acme Plumbing.')
    expect(r.left).toEqual([{ token: 'product', reason: 'no approved product' }])
  })
  it('never inserts an unapproved or expired offer', () => {
    const r = buildText(SCRIPT_TEMPLATES.offer.text, contact, rec({ approved: { offer: '50% off', offerExpiresAt: new Date(NOW - hour).toISOString() } }), { now: NOW })
    expect(r.text).not.toMatch(/50%/)
    expect(r.left[0]).toMatchObject({ token: 'offer', reason: 'the offer has ended' })
  })
  it('resolves the branch-specific city, so there is no wrong-city personalization', () => {
    expect(buildText(SCRIPT_TEMPLATES.location.text, contact, rec({ approved: { city: 'Tampa' } }), { now: NOW }).text).toMatch(/your Tampa customers/)
    const none = buildText(SCRIPT_TEMPLATES.location.text, contact, rec(), { now: NOW })
    expect(none.text).toBe('Hi Sam, I made this short video for Acme Plumbing.') // no city approved: the greeting stays, the city sentence is dropped
    expect(none.left).toEqual([{ token: 'city', reason: 'no approved city' }])
  })
  it('lets the user change the industry and the template, and leaves a literal brace-free result', () => {
    const r = buildText(SCRIPT_TEMPLATES.industry.text, contact, rec({ approved: { industry: 'plumbing' }, overrides: { industry: 'HVAC' } }), { now: NOW })
    expect(r.text).toMatch(/HVAC businesses/)
    expect(r.text).not.toMatch(/\{\{/)
  })
})

describe('subjects, closings and calls to action', () => {
  it('suggests subjects from the contact and approved facts only, with no unresolved tokens', () => {
    const s = subjectSuggestions(contact, rec({ approved: { product: 'water heaters' } }), { now: NOW })
    expect(s).toContain('A short video for Acme Plumbing')
    expect(s).toContain('An idea for water heaters at Acme Plumbing')
    expect(subjectSuggestions(contact, rec(), { now: NOW }).some((x) => /heater/.test(x))).toBe(false)
    for (const x of s) expect(x).not.toMatch(/\{\{|undefined/)
  })
  it('keeps the sender’s CTA destination and never replaces it', () => {
    const c = ctaSuggestions({ ctaUrl: 'https://cal.example/me', ctaLabel: 'Book a call' })
    expect(c.primary).toEqual({ label: 'Book a call', url: 'https://cal.example/me' })
    expect(c.wording[0]).toBe('Book a call')
    expect(ctaSuggestions({}).primary).toBeNull()
  })
  it('keeps the sender’s proposal separate from the prospect’s own offer', () => {
    expect(senderProposal({ offerTitle: 'Video pack', offerPrice: '$499' }, ['Product video', ' ', 'Intro video'])).toEqual({ title: 'Video pack', price: '$499', items: ['Product video', 'Intro video'], fromSender: true })
  })
  it('has editable closing templates', () => { expect(CLOSINGS.length).toBeGreaterThanOrEqual(3); for (const c of CLOSINGS) expect(c.text).not.toMatch(/guarantee|result/i) })
})

describe('readiness is completeness, not intent', () => {
  it('lists what a chosen template needs and what is missing, with the reason', () => {
    const r = readiness(SCRIPT_TEMPLATES.product.text, contact, rec(), { now: NOW })
    expect(r.have).toEqual(expect.arrayContaining(['firstname', 'company']))
    expect(r.missing).toEqual([{ field: 'product', why: 'no approved product' }])
    expect(r).toMatchObject({ complete: false, score: 67, total: 3 })
    expect(readiness(SCRIPT_TEMPLATES.product.text, contact, rec({ approved: { product: 'x' } }), { now: NOW })).toMatchObject({ complete: true, score: 100 })
  })
  it('counts a missing first name as a gap with the generic fallback explained, and checks the background when needed', () => {
    const r = readiness(SCRIPT_TEMPLATES.intro.text, { ...contact, firstName: '', website: '' }, rec(), { now: NOW, needsBackground: true })
    expect(r.missing.map((m) => m.field)).toEqual(['firstname', 'background'])
    expect(r.missing[0].why).toMatch(/generic fallback/)
  })
  it('derives dashboard counts from the actual records', () => {
    const contacts = [contact, { ...contact, id: '2' }, { ...contact, id: '3' }, { ...contact, id: '4' }]
    const research = { 1: rec({ approved: { product: 'x' } }), 2: rec(), 3: rec({ status: 'failed' }) }
    expect(readinessCounts(contacts, research, SCRIPT_TEMPLATES.product.text, { now: NOW })).toEqual({ total: 4, ready: 1, partial: 1, notStarted: 1, blocked: 1 })
  })
})

describe('an offer the user typed', () => {
  it('is used, unless the end date they set has passed', () => {
    expect(researchValues(rec({ overrides: { offer: 'Free quote' } }), { now: NOW }).values.offer).toBe('Free quote')
    const ended = rec({ overrides: { offer: 'Free quote' }, approved: { offerExpiresAt: new Date(NOW - hour).toISOString() } })
    expect(researchValues(ended, { now: NOW }).values.offer).toBeUndefined()
    expect(researchValues(ended, { now: NOW }).left).toEqual(expect.arrayContaining([{ token: 'offer', reason: 'the offer has ended' }]))
    expect(researchValues(rec({ overrides: { offer: 'Free quote' }, approved: { offerExpiresAt: new Date(NOW + 5 * hour).toISOString() } }), { now: NOW }).values.offer).toBe('Free quote')
  })
})
