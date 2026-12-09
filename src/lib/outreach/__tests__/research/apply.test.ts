import { describe, it, expect } from 'vitest'
import { contactFillProposals, applyProposal, undoProposal, applyBackground } from '../../research/apply.js'
import { sitesToCapture, backgroundShotFor, pageKey, defaultDraft } from '../../draft.js'
import { normalizeBeam, normalizeEnrichment, mergeProfiles } from '../../research/profile.js'
import { ENRICHMENT, BEAM_CONTRACT } from './fixtures'

const profile = () => mergeProfiles(normalizeEnrichment(ENRICHMENT as never), normalizeBeam(BEAM_CONTRACT, { website: 'https://www.acme-plumbing.example/' }))
const contact = (over = {}) => ({ id: '1', firstName: 'Sam', lastName: '', email: '', company: '', website: 'https://acme-plumbing.example', address: '', ...over })

describe('filling contact details', () => {
  it('proposes only what the research found, with its page, and never for a field that already matches', () => {
    const p = contactFillProposals(contact(), profile())
    expect(p.map((x: { field: string }) => x.field).sort()).toEqual(['address', 'company', 'email'])
    expect(p.find((x: { field: string }) => x.field === 'email')).toMatchObject({ value: 'hello@acme-plumbing.example', conflict: false, sourceUrl: expect.stringMatching(/^https:\/\//), note: expect.stringMatching(/not necessarily this person/) })
    expect(contactFillProposals(contact({ company: 'acme plumbing' }), profile()).some((x: { field: string }) => x.field === 'company')).toBe(false)
    expect(contactFillProposals(contact(), null as never)).toEqual([])
  })
  it('flags a different existing value as a conflict and keeps it unless the user chooses to replace', () => {
    const c = contact({ company: 'My Name For Them' })
    const prop = contactFillProposals(c, profile()).find((x: { field: string }) => x.field === 'company')!
    expect(prop.conflict).toBe(true)
    expect(applyProposal(c, prop)).toMatchObject({ applied: false, contact: c }) // untouched
    const replaced = applyProposal(c, prop, { replace: true })
    expect(replaced.contact.company).toBe('Acme Plumbing'); expect(replaced.contact.researchFilled.company).toMatchObject({ replaced: 'My Name For Them' })
    expect(c.company).toBe('My Name For Them') // the original object is not mutated
  })
  it('fills an empty field, remembers where it came from, and can be undone back to what was there', () => {
    const prop = contactFillProposals(contact(), profile()).find((x: { field: string }) => x.field === 'email')!
    const filled = applyProposal(contact(), prop).contact
    expect(filled.email).toBe('hello@acme-plumbing.example'); expect(filled.researchFilled.email.sourceUrl).toBe(prop.sourceUrl)
    const undone = undoProposal(filled, 'email')
    expect(undone.email).toBe(''); expect(undone.researchFilled).toEqual({})
    const replaced = applyProposal(contact({ email: 'old@x.example' }), { ...prop, conflict: true }, { replace: true }).contact
    expect(undoProposal(replaced, 'email').email).toBe('old@x.example')
    expect(undoProposal(contact(), 'email')).toEqual(contact())
  })
  it('asks the user to check the branch when several locations were found', () => {
    const p = profile(); p.locations.push({ value: { address: '9 Oak Ave, Miami FL' }, sourceUrl: 'https://acme-plumbing.example/locations', method: 'm', discoveredAt: 't' })
    expect(contactFillProposals(contact(), p).find((x: { field: string }) => x.field === 'address')!.note).toMatch(/check this is the right branch/)
  })
})

describe('applying a background to a prospect', () => {
  const page = { kind: 'product-page', url: 'https://acme-plumbing.example/products/heater' }
  it('sets a page of their own site, and the home page clears it again', () => {
    const r = applyBackground(contact(), page)
    expect(r).toMatchObject({ applied: true, contact: { backgroundPage: page.url, backgroundFrom: 'research' } })
    expect(applyBackground(r.contact, { kind: 'homepage' }).contact).not.toHaveProperty('backgroundPage')
  })
  it('never replaces a screenshot the user uploaded themselves, but may replace one research set', () => {
    const own = contact({ backgroundShot: 'https://cdn.example/mine.jpg' })
    expect(applyBackground(own, page)).toMatchObject({ applied: false, reason: expect.stringMatching(/your own screenshot/) })
    const mine = applyBackground(contact(), { kind: 'location-image', url: 'https://acme-plumbing.example/i/shop.jpg' }).contact
    expect(mine.backgroundShot).toMatch(/shop\.jpg/)
    expect(applyBackground(mine, page).applied).toBe(true)
  })
  it('refuses unsafe addresses and a brand card that still has to be made', () => {
    expect(applyBackground(contact(), { kind: 'product-page', url: 'javascript:alert(1)' }).applied).toBe(false)
    expect(applyBackground(contact(), { kind: 'location-image', url: 'http://acme.example/x.jpg' }).applied).toBe(false)
    expect(applyBackground(contact(), { kind: 'brand-composition' })).toMatchObject({ applied: false, needsMaking: true }) // made in the browser, then applied with applyBrandCard
    expect(applyBackground(null as never, page).applied).toBe(false)
  })
})

describe('the capture step uses the chosen page', () => {
  const d = () => { const x = defaultDraft(); x.background = { ...x.background, mode: 'website', fallbackSite: 'https://fallback.example' }; return x }
  it('captures the chosen page and the home page (the fallback if the page fails), once per prospect, and the existing behaviour is unchanged without a page', () => {
    const x = d(); x.contacts = [contact(), contact({ id: '2', website: 'https://other.example' })] as never
    expect(sitesToCapture(x).sort()).toEqual(['https://acme-plumbing.example/', 'https://fallback.example/', 'https://other.example/'].sort())
    x.contacts[0] = contact({ backgroundPage: 'https://acme-plumbing.example/products/heater' }) as never
    expect(sitesToCapture(x).sort()).toEqual(['https://acme-plumbing.example/', 'https://fallback.example/', 'https://other.example/', 'page:https://acme-plumbing.example/products/heater'].sort())
  })
  it('shows the page screenshot when it exists, else the same prospect’s home page, and an uploaded screenshot wins over both', () => {
    const x = d(); const c = contact({ backgroundPage: 'https://acme-plumbing.example/products/heater' }); x.contacts = [c] as never
    x.siteShots = { 'https://acme-plumbing.example/': 'https://cdn/home.jpg' }
    expect(backgroundShotFor(x, c)).toBe('https://cdn/home.jpg')
    x.siteShots['page:https://acme-plumbing.example/products/heater'] = 'https://cdn/page.jpg'
    expect(backgroundShotFor(x, c)).toBe('https://cdn/page.jpg')
    expect(backgroundShotFor(x, { ...c, backgroundShot: 'https://cdn/uploaded.jpg' })).toBe('https://cdn/uploaded.jpg')
    expect(pageKey('javascript:alert(1)')).toBeNull()
  })
})
