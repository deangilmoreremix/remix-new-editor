import { describe, expect, it } from 'vitest'
import { diffProfiles } from '../../research/diff.js'

const f = (value: unknown) => ({ value, sourceUrl: 'https://x.example/', method: 'm', discoveredAt: 't' })
const base = { products: [f({ name: 'Heater' })], services: [f({ name: 'Drains' })], offers: [], locations: [], contacts: [f({ kind: 'email', value: 'a@x.example' })], brand: { colors: [f('#0a5cff')], logos: [], messaging: [] }, testimonials: [] }

describe('profile diff (VO-B12)', () => {
  it('reports additions, removals and what stayed the same', () => {
    const after = { ...base, products: [f({ name: 'Heater' }), f({ name: 'Boiler' })], services: [], contacts: [] }
    const d = diffProfiles(base, after)
    expect(d.added).toEqual([{ kind: 'Product', text: 'Boiler' }])
    expect(d.removed.map((x: { kind: string }) => x.kind).sort()).toEqual(['Contact', 'Service'])
    expect(d.same).toBeGreaterThanOrEqual(2)
  })
  it('is empty when nothing changed, and tolerates missing profiles', () => {
    expect(diffProfiles(base, base)).toMatchObject({ added: [], removed: [] })
    expect(diffProfiles(null, base).added.length).toBeGreaterThan(0)
    expect(diffProfiles(base, null).removed.length).toBeGreaterThan(0)
    expect(diffProfiles(null, null)).toEqual({ added: [], removed: [], same: 0 })
  })
})
