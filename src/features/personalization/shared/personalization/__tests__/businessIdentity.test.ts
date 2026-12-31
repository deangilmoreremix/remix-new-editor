import { describe, expect, it } from 'vitest'
import { identityOfPick, verifyBusinessIdentity } from '../businessIdentity'

const profile = (over: Record<string, unknown> = {}) => ({ name: 'Bella Italian Kitchen', phone: { value: '(512) 555-0142', source_url: 'https://b.example/contact' }, address: '12 Main Street, Austin', ...over }) as never

describe('verifyBusinessIdentity', () => {
  it('confirms when name and phone match, ignoring formatting and country code', () => {
    const r = verifyBusinessIdentity({ name: 'Bella Italian Kitchen LLC', phone: '+1 512-555-0142', city: 'Austin' }, profile())
    expect(r.verdict).toBe('confirmed')
    expect(r.signals.find((s) => s.field === 'phone')?.result).toBe('match')
  })

  it('says likely when only the name matches and the site states nothing else to compare', () => {
    const r = verifyBusinessIdentity({ name: 'Bella Italian Kitchen', phone: '999-111-2222' }, profile({ phone: null }))
    expect(r.verdict).toBe('likely')
  })

  it('flags a mismatch when the name and phone both differ', () => {
    const r = verifyBusinessIdentity({ name: 'Joe Plumbing', phone: '212-555-9999' }, profile())
    expect(r.verdict).toBe('mismatch')
    expect(r.summary).toMatch(/different business/)
  })

  it('is unknown, not a mismatch, when the site states nothing to compare', () => {
    const r = verifyBusinessIdentity({ name: 'Joe Plumbing' }, { } as never)
    expect(r.verdict).toBe('unknown')
  })

  it('does not call a missing city or address a mismatch', () => {
    const r = verifyBusinessIdentity({ name: 'Bella Italian Kitchen', city: 'Dallas' }, profile({ address: null }))
    expect(r.signals.find((s) => s.field === 'city')?.result).toBe('not_stated')
    expect(r.verdict).toBe('likely')
  })

  it('matches a branch address and city from locations', () => {
    const r = verifyBusinessIdentity({ name: 'Bella Italian Kitchen', city: 'Dallas' }, profile({ address: null, locations: [{ location_id: 'a', city: 'Dallas', address: '5 Elm St', source_url: 'x' }] }))
    expect(r.signals.find((s) => s.field === 'city')?.result).toBe('match')
  })
})

describe('identityOfPick', () => {
  it('has nothing to check when only a website was typed, because its name is just the web address', () => {
    expect(identityOfPick({ id: 'url:https://bella.example', name: 'bella.example' }, profile())).toBeNull()
  })

  it('still checks a business picked from the search results', () => {
    expect(identityOfPick({ id: 'osm-1', name: 'Joe Plumbing', phone: '212-555-9999' }, profile())?.verdict).toBe('mismatch')
  })
})
