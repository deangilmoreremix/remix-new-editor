import { describe, it, expect } from 'vitest'
import {
  resolveTemplate, validateTemplates, variablesIn, setOccurrenceOverride, profileFromLead, listVariables, customVariableKey, PREVIEW_DATA,
} from '../registry/variableRegistry'

const lead = profileFromLead({ businessName: 'ABC Roofing', contactName: 'John Smith', city: 'Austin', state: 'TX', phone: '555-0100' })

describe('variableRegistry', () => {
  it('resolves snake_case, label and camelCase spellings to the same value', () => {
    for (const t of ['{{first_name}}', '{{First Name}}', '{{firstName}}']) {
      expect(resolveTemplate(t, lead).text).toBe('John')
    }
  })

  it('resolves the new canonical keys', () => {
    const p = { variables: { state: 'TX', price: '$99', discount: '15%', bookingUrl: 'https://x.test/b' } }
    expect(resolveTemplate('{{state}} {{price}} {{discount}} {{booking_url}}', p).text).toBe('TX $99 15% https://x.test/b')
  })

  it('produces the example script from the brief', () => {
    const r = resolveTemplate('Hi {{first_name}}, I created this video specifically for {{business_name}}.', lead)
    expect(r.text).toBe('Hi John, I created this video specifically for ABC Roofing.')
    expect(r.missing).toEqual([])
    expect(r.used).toEqual(['firstName', 'businessName'])
  })

  it('reports missing values and leaves the token visible', () => {
    const r = resolveTemplate('Hi {{first_name}} from {{city}}', { variables: { firstName: 'Sam' } })
    expect(r.text).toBe('Hi Sam from {{city}}')
    expect(r.missing).toEqual(['location'])
  })

  it('applies registered and inline fallbacks, in that precedence after the profile', () => {
    expect(resolveTemplate('Hi {{first_name}}', {}, { fallbacks: { firstName: 'there' } }).text).toBe('Hi there')
    expect(resolveTemplate('Hi {{d first_name "friend"}}', {}).text).toBe('Hi friend')
    expect(resolveTemplate('Hi {{d first_name "friend"}}', lead).text).toBe('Hi John')
  })

  it('supports the uppercase modifier', () => {
    expect(resolveTemplate('{{up business_name}}', lead).text).toBe('ABC ROOFING')
  })

  it('uses preview data only when asked', () => {
    expect(resolveTemplate('{{business_name}}', {}).text).toBe('{{business_name}}')
    expect(resolveTemplate('{{business_name}}', {}, { usePreviewData: true }).text).toBe(PREVIEW_DATA.businessName)
  })

  it('resolves user-created custom variables', () => {
    const key = customVariableKey('Roof Type')
    expect(key).toBe('custom_roof_type')
    expect(resolveTemplate('A {{roof_type}} roof', {}, { custom: { 'Roof Type': 'metal' } }).text).toBe('A metal roof')
    expect(listVariables({ 'Roof Type': 'metal' }).some((v) => v.key === 'custom_roof_type' && v.custom)).toBe(true)
  })

  it('propagates one shared value to every occurrence unless an occurrence is overridden', () => {
    const a = 'Welcome {{business_name}}'
    const b = '{{business_name}} special offer'
    let overrides = setOccurrenceOverride({}, 'caption-2', 'businessName', 'ABC')
    expect(resolveTemplate(a, lead, { overrides, occurrenceId: 'overlay-1' }).text).toBe('Welcome ABC Roofing')
    expect(resolveTemplate(b, lead, { overrides, occurrenceId: 'caption-2' }).text).toBe('ABC special offer')
    // changing the shared business name moves the non-overridden one only
    const renamed = profileFromLead({ businessName: 'Zed Plumbing' })
    expect(resolveTemplate(a, renamed, { overrides, occurrenceId: 'overlay-1' }).text).toBe('Welcome Zed Plumbing')
    expect(resolveTemplate(b, renamed, { overrides, occurrenceId: 'caption-2' }).text).toBe('ABC special offer')
    // clearing the override restores following
    overrides = setOccurrenceOverride(overrides, 'caption-2', 'businessName', undefined)
    expect(overrides).toEqual({})
  })

  it('validates a set of templates before anything is spoken or exported', () => {
    const issues = validateTemplates(['Hi {{first_name}}', 'Call {{business_phone}}', '{{d title "friend"}}'], { variables: { firstName: 'Sam' } })
    expect(issues).toContainEqual({ key: 'businessPhone', severity: 'missing' })
    expect(issues).toContainEqual({ key: 'title', severity: 'fallback' })
    expect(issues.some((i) => i.key === 'firstName')).toBe(false)
  })

  it('lists canonical variables referenced by a template', () => {
    expect(variablesIn('Hi {{first_name}}, {{up firstName}} at {{d business_name "your company"}}')).toEqual(['firstName', 'businessName'])
  })

  it('maps a lead record without inventing fields', () => {
    expect(lead.variables).toMatchObject({ businessName: 'ABC Roofing', firstName: 'John', lastName: 'Smith', location: 'Austin', state: 'TX', businessPhone: '555-0100' })
    expect(lead.variables).not.toHaveProperty('email')
  })
})
