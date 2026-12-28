import { describe, expect, it } from 'vitest'
import { businessScope, foreignSlots, hostOfSite, sameBusiness, scopeLabel, SHARED_SLOTS } from '../assetScope'

describe('who a picture belongs to', () => {
  it('names a business by its website domain, else by its name, else not at all', () => {
    expect(businessScope({ website: 'https://www.NairDental.com/about', businessName: 'Whatever' })).toBe('site:nairdental.com')
    expect(businessScope({ website: 'nairdental.com' })).toBe('site:nairdental.com')
    expect(businessScope({ businessName: 'Nair  Dental!' })).toBe('name:nair-dental')
    expect(businessScope({ website: 'not a site', businessName: '' })).toBe('')
    expect(businessScope({})).toBe('')
  })
  it('does not take an address with a login or a private-looking name for a business site', () => {
    expect(hostOfSite('localhost')).toBe('')
    expect(hostOfSite('a b.com')).toBe('')
  })
  it('keeps a website being typed as the same business, but not a different one', () => {
    expect(sameBusiness('site:nairdental.co', 'site:nairdental.com')).toBe(true)
    expect(sameBusiness('site:nairdental.com', 'site:nairdental.com')).toBe(true)
    expect(sameBusiness('site:nairdental.com', 'site:smileco.com')).toBe(false)
    expect(sameBusiness('site:abc.com', 'site:abcdental.com')).toBe(false)
    expect(sameBusiness('', 'site:smileco.com')).toBe(true)
  })
  it('compares a name with a website by the domain\'s first word', () => {
    expect(sameBusiness('name:nair-dental', 'site:nairdental.com')).toBe(true)
    expect(sameBusiness('name:smile-co', 'site:nairdental.com')).toBe(false)
  })
  it('lists the business-bound slots placed for another business and never the sender\'s own', () => {
    const owners = { logoUrl: 'site:nairdental.com', screenshotUrl: 'site:smileco.com', presenterUrl: '', senderLogoUrl: '' }
    expect(foreignSlots(owners, 'site:smileco.com')).toEqual(['logoUrl'])
    expect(foreignSlots(owners, 'site:nairdental.com')).toEqual(['screenshotUrl'])
    expect(foreignSlots(owners, '')).toEqual([])
    expect(foreignSlots({ presenterUrl: 'site:other.com', senderLogoUrl: 'site:other.com' }, 'site:smileco.com')).toEqual([])
    expect(SHARED_SLOTS.has('presenterUrl') && SHARED_SLOTS.has('senderLogoUrl')).toBe(true)
  })
  it('writes a scope in words', () => {
    expect(scopeLabel('site:nairdental.com')).toBe('nairdental.com')
    expect(scopeLabel('name:nair-dental')).toBe('Nair Dental')
  })
})
