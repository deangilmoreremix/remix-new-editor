import { describe, expect, it } from 'vitest'
import { landingLink, RESEARCH_PAGE_TOKENS } from '../../landingPage.js'
import { PUBLIC_TOKEN_KEYS } from '../../../landingPages/templates.js'

const page = 'https://app.example/p/abc'
const watch = 'https://app.example/v/xyz?c=42&firstName=Ann'
const q = (u: string) => Object.fromEntries(new URL(u).searchParams)

describe('landing links with researched tokens (VO-L01, L10, L15)', () => {
  it('only offers tokens the page is allowed to show a viewer', () => {
    for (const k of RESEARCH_PAGE_TOKENS) expect(PUBLIC_TOKEN_KEYS).toContain(k)
    expect(RESEARCH_PAGE_TOKENS).not.toContain('offer'); expect(RESEARCH_PAGE_TOKENS).not.toContain('product') // would need a database change; documented as partial
  })
  it('keeps the player params (so views and clicks stay attributed) and adds the approved researched values', () => {
    const p = q(landingLink(page, watch, { firstName: 'Ann', company: 'Acme' }, { city: 'Tampa', industry: 'Plumbing', offer: '10% off' }))
    expect(p).toMatchObject({ c: '42', firstName: 'Ann', firstname: 'Ann', company: 'Acme', city: 'Tampa', industry: 'Plumbing' })
    expect(p.offer).toBeUndefined() // the prospect's own promotion is never passed as if the sender were offering it
  })
  it('the contact record wins over research', () => {
    const p = q(landingLink(page, watch, { firstName: 'Ann', city: 'Miami' }, { city: 'Tampa' }))
    expect(p.city).toBeUndefined() // the page reads the contact's own saved city, not a guessed one
  })
  it('ignores research keys it was not asked to carry, and empty values', () => {
    const p = q(landingLink(page, watch, {}, { city: '', offer: '', product: 'Pipes', cta: 'https://evil.example' } as never))
    expect(p.product).toBeUndefined(); expect(p.cta).toBeUndefined(); expect(p.city).toBeUndefined(); expect(p.offer).toBeUndefined()
  })
  it('behaves exactly as before when no research is passed', () => {
    expect(landingLink(page, watch, { firstName: 'Ann', company: 'Acme' })).toBe(landingLink(page, watch, { firstName: 'Ann', company: 'Acme' }, {}))
  })
})
