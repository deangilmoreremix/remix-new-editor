/**
 * Scenario G: running discovery again on the same website adds to the profile, keeps what the customer corrected,
 * and never carries one business's facts into another.
 */
import { describe, expect, it } from 'vitest'
import { combineSameSite } from '../../profileMerge'
import { applyProfileEdits, profileEditKey, type ProfileEdit } from '../../profileEdits'
import { sanitizeProfile } from '../../savedProfile'
import type { BeamBusinessProfile } from '../../beamProfileContent'

const S = 'https://acme.example/'
const productsRun: BeamBusinessProfile = {
  name: 'Acme Plumbing', website: 'https://www.acme.example/',
  brand: { slogan: 'Pipes done right' },
  products: [{ name: 'Brass faucet', price: '$49', source_url: `${S}shop/faucet` }],
}
const servicesRun: BeamBusinessProfile = {
  name: 'Acme Plumbing', website: 'https://acme.example',
  brand: { slogan: 'Pipes done right', headline: 'Fast, honest plumbing' },
  services: [{ name: 'Drain cleaning', source_url: `${S}services/drains` }, { name: 'Boiler repair', source_url: `${S}services/boilers` }],
}

describe('scenario G: discovery merge', () => {
  it('products first, then services for the same site (www and bare): both are kept', () => {
    const merged = combineSameSite(productsRun, servicesRun)!
    expect(merged.products!.map((p) => p.name)).toEqual(['Brass faucet'])
    expect(merged.services!.map((s) => s.name)).toEqual(['Drain cleaning', 'Boiler repair'])
    expect(merged.brand?.headline).toBe('Fast, honest plumbing')
  })

  it('running the same category again does not duplicate rows and keeps the source of each row', () => {
    const again = combineSameSite(combineSameSite(productsRun, servicesRun), servicesRun)!
    expect(again.services).toHaveLength(2)
    expect(again.services![0].source_url).toBe(`${S}services/drains`)
  })

  it('a correction the customer made survives the re-run, and rows from the re-run are still added', () => {
    const edits: ProfileEdit[] = [
      { kind: 'service', original: 'Drain cleaning', value: 'Emergency drain cleaning' },
      { kind: 'slogan', original: 'Pipes done right', value: 'Plumbing done right' },
    ]
    const first = combineSameSite(null, servicesRun)!
    const afterFirstEdit = applyProfileEdits(first, edits)!
    expect(afterFirstEdit.services![0]).toMatchObject({ name: 'Emergency drain cleaning', edited: true })
    // The raw profile is merged again with a new run; the edits are applied on top of the raw merge, as the modal does.
    const rawAfterRerun = combineSameSite(first, productsRun)!
    const shown = applyProfileEdits(rawAfterRerun, edits)!
    expect(shown.services![0]).toMatchObject({ name: 'Emergency drain cleaning', edited: true, edited_from: 'Drain cleaning' })
    expect(shown.brand?.slogan).toBe('Plumbing done right')
    expect(shown.products!.map((p) => p.name)).toEqual(['Brass faucet'])
    expect(profileEditKey(rawAfterRerun)).toBe(profileEditKey(first))
  })

  it('a different business inherits nothing from the previous one', () => {
    const other: BeamBusinessProfile = { name: 'Bella Italian Kitchen', website: 'https://bella.example', services: [{ name: 'Catering', source_url: 'https://bella.example/c' }] }
    const out = combineSameSite(combineSameSite(productsRun, servicesRun), other)!
    expect(out).toBe(other)
    expect(out.products).toBeUndefined()
    expect(JSON.stringify(out)).not.toContain('acme')
  })

  it('what is saved and restored for the merged profile still holds both runs', () => {
    const merged = combineSameSite(productsRun, servicesRun)!
    const restored = sanitizeProfile(JSON.parse(JSON.stringify(merged)))!
    expect(restored.products).toHaveLength(1)
    expect(restored.services).toHaveLength(2)
  })
})
