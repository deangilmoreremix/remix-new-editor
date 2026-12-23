import { describe, expect, it } from 'vitest'
import { thumbDataFromContact, toThumbData } from '../data'
import { outreachData } from '../outreachBridge'
import { resolveFieldText } from '../fieldText'

const contact = { firstName: 'Priya', lastName: 'Nair', company: 'Nair Dental', website: 'https://www.nairdental.com/about', industry: 'dental', city: 'Austin', jobTitle: 'Owner', email: 'p@example.test' }

describe('one resolver for Video Outreach and the designer', () => {
  it('builds the same thumbnail values from a contact whichever screen asks', () => {
    const outreach = outreachData({ templateId: 'website-spotlight', contact, width: 960, height: 540 })
    const designer = thumbDataFromContact(contact)
    for (const k of ['firstName', 'lastName', 'fullName', 'businessName', 'website', 'domain', 'industry', 'location'] as const) expect(outreach[k], k).toBe(designer[k])
    expect(designer.fullName).toBe('Priya Nair')
    expect(designer.businessName).toBe('Nair Dental')
    expect(designer.location).toBe('Austin')
    expect(designer.domain).toBe('nairdental.com')
  })

  it('reads a contact the same way the modal profile is read', () => {
    const viaProfile = toThumbData({ variables: { firstName: 'Priya', lastName: 'Nair', company: 'Nair Dental', website: 'https://www.nairdental.com/about', industry: 'dental', location: 'Austin' } })
    const viaContact = thumbDataFromContact(contact)
    for (const k of ['firstName', 'fullName', 'businessName', 'domain', 'industry', 'location'] as const) expect(viaContact[k], k).toBe(viaProfile[k])
  })

  it('fills text tokens identically from either (including the call to action and custom fields)', () => {
    const d = thumbDataFromContact({ ...contact, cta: 'Book a call', offer: '20% off', custom: { favouriteTreatment: 'whitening' } })
    expect(resolveFieldText('Hi {{firstName}}, {{company}} in {{location}}: {{callToAction}} ({{offer}})', d)).toBe('Hi Priya, Nair Dental in Austin: Book a call (20% off)')
    expect(resolveFieldText('{{favouriteTreatment}}', d)).toBe('whitening')
  })

  it('invents nothing for a contact with little information', () => {
    const d = thumbDataFromContact({ firstName: 'Sam' })
    expect(d.businessName).toBe('')
    expect(d.logoUrl).toBe('')
    expect(d.screenshotUrl).toBe('')
    expect(d.website).toBe('')
    expect(resolveFieldText('Hi {{firstName}} at {{company}}', d)).not.toMatch(/\{\{/)
  })

  it('keeps the outreach pictures as the keys the template compiler reads', () => {
    const d = outreachData({ templateId: 'website-spotlight', contact, width: 1, height: 1, frame: { width: 10, height: 10 } as never, logo: { width: 4, height: 4 } as never })
    expect(d.presenterUrl).toBe('outreach:frame')
    expect(d.logoUrl).toBe('outreach:logo')
    expect(d.screenshotUrl).toBe('')
  })
})
