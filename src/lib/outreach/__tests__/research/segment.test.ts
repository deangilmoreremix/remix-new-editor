import { describe, expect, it } from 'vitest'
import { facetOptions, filterContacts, NOT_SET } from '../../research/segment.js'

type Opt = { value: string; n: number }
type Ct = { id: string }
const contacts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] as never
const research = {
  a: { approved: { city: 'Tampa', industry: 'Plumbing' }, overrides: {} },
  b: { approved: {}, overrides: { city: 'tampa', industry: 'Plumbing' } },
  c: { approved: { city: 'Miami' }, overrides: {} },
} as never
const now = Date.parse('2026-12-09T00:00:00Z')

describe('segmentation by approved facts (VO-P11)', () => {
  it('groups by approved or typed values only, case-insensitively, with a "(not set)" group', () => {
    const o = facetOptions(contacts, research, { now })
    expect(o.city.map((x: Opt) => [x.value.toLowerCase(), x.n])).toEqual([['tampa', 2], ['miami', 1], [NOT_SET, 1]])
    expect(o.industry[0].n).toBe(2)
  })
  it('an unresearched contact is in no real group', () => {
    expect(filterContacts(contacts, research, { city: 'Tampa' }, { now }).map((c: Ct) => c.id)).toEqual(['a', 'b'])
    expect(filterContacts(contacts, research, { city: NOT_SET }, { now }).map((c: Ct) => c.id)).toEqual(['d'])
  })
  it('combines facets and returns everyone for an empty filter', () => {
    expect(filterContacts(contacts, research, { city: 'Tampa', industry: 'Plumbing' }, { now })).toHaveLength(2)
    expect(filterContacts(contacts, research, { city: 'Miami', industry: 'Plumbing' }, { now })).toHaveLength(0)
    expect(filterContacts(contacts, research, {}, { now })).toHaveLength(4)
    expect(filterContacts(contacts, research, { city: '  ' }, { now })).toHaveLength(4)
  })
})
