/**
 * The two fields a project keeps so that "Continue" after a reload brings back what the person had: the business details of the form
 * and which products and services the video is about. Pure functions; the provider's own behaviour is in DemoPersonalizePersistence.test.tsx.
 */
import { describe, it, expect } from 'vitest'
import { pickPlanSelection, pickSavedForm, projectRowFromState, projectStateFromRow, type PersonalizationProjectState } from '../supabaseProjectPersistence'

const UUID = '11111111-2222-4333-8444-555555555555'
const base = (extra: Partial<PersonalizationProjectState> = {}): PersonalizationProjectState => ({
  id: UUID, sourceType: 'go-ai-viral-video', sourceDemoId: 'demo-1', originalPrompt: 'o', personalizedPrompt: '',
  identityAssetIds: [], logoAssetIds: [], productAssetIds: [], brandReferenceAssetIds: [], outputUrls: [], outputType: 'video', ...extra,
})

describe('pickSavedForm', () => {
  it('keeps the known text fields and drops everything else', () => {
    const picked = pickSavedForm({ businessName: 'Cedar', website: 'https://cedar.example/', id: 'client-1', savedProfile: { big: 'object' }, phone: 5, __proto__: { x: 1 } })
    expect(picked).toEqual({ businessName: 'Cedar', website: 'https://cedar.example/' })
  })
  it('keeps an emptied field, so a cleared phone number stays cleared', () => {
    expect(pickSavedForm({ businessName: 'Cedar', phone: '' })).toEqual({ businessName: 'Cedar', phone: '' })
  })
  it('limits each value in length and returns nothing for nothing', () => {
    expect(pickSavedForm({ brandDescription: 'x'.repeat(5000) })!.brandDescription).toHaveLength(600)
    expect(pickSavedForm({ savedProfile: {} })).toBeUndefined()
    expect(pickSavedForm(null)).toBeUndefined()
    expect(pickSavedForm(['businessName'])).toBeUndefined()
  })
})

describe('pickPlanSelection', () => {
  it('keeps names and a tone, and drops blanks and non-text', () => {
    expect(pickPlanSelection({ products: ['Walnut desk', '', '  ', 7], services: ['Assembly'], tone: 'friendly' })).toEqual({ products: ['Walnut desk'], services: ['Assembly'], tone: 'friendly' })
  })
  it('is nothing when nothing is chosen', () => {
    expect(pickPlanSelection({ products: [], services: [], tone: null })).toBeUndefined()
    expect(pickPlanSelection('x')).toBeUndefined()
  })
  it('caps the list so a hostile row cannot grow without limit', () => {
    const many = Array.from({ length: 500 }, (_, i) => `Item ${i}`)
    expect(pickPlanSelection({ products: many, services: [] })!.products).toHaveLength(50)
  })
})

describe('a project row keeps the form and the selection', () => {
  const roundTrip = (state: PersonalizationProjectState) => projectStateFromRow(JSON.parse(JSON.stringify(projectRowFromState(state))))!

  it('round-trips both', () => {
    const back = roundTrip(base({ clientForm: { businessName: 'Cedar', productService: 'Walnut desk' }, planSelection: { products: ['Walnut desk'], services: [], tone: 'friendly' } }))
    expect(back.clientForm).toEqual({ businessName: 'Cedar', productService: 'Walnut desk' })
    expect(back.planSelection).toEqual({ products: ['Walnut desk'], services: [], tone: 'friendly' })
  })
  it('a row written before these fields existed restores without them', () => {
    const back = roundTrip(base())
    expect(back.clientForm).toBeUndefined()
    expect(back.planSelection).toBeUndefined()
    expect(back.id).toBe(UUID)
  })
  it('a row with hostile values restores only the known fields', () => {
    const row = projectRowFromState(base({ clientForm: { businessName: 'Cedar' } })) as unknown as { client: { form: Record<string, unknown> } }
    row.client.form.savedProfile = { x: 1 }; row.client.form.phone = { nested: true }
    const back = projectStateFromRow(JSON.parse(JSON.stringify(row)))!
    expect(back.clientForm).toEqual({ businessName: 'Cedar' })
  })
})
