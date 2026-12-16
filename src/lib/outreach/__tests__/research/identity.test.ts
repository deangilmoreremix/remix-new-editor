import { describe, it, expect } from 'vitest'
import { siteIdentity, isSocialHost, branchKey, eligibility, groupContacts } from '../../research/identity.js'

const c = (id: string, over: Record<string, string> = {}) => ({ id, firstName: 'A', lastName: id, email: `${id}@x.example`, company: 'Acme', website: 'https://www.acme.example/', address: '', ...over })

describe('who can be researched', () => {
  it('needs the business’s own, usable website, and says why not otherwise', () => {
    expect(eligibility(c('1'))).toEqual({ ok: true, reason: '', identity: 'acme.example' })
    expect(eligibility(c('2', { website: '' }))).toMatchObject({ ok: false, reason: 'no website' })
    expect(eligibility(c('3', { website: '   ' }))).toMatchObject({ ok: false, reason: 'no website' })
    expect(eligibility(c('4', { website: 'not a site' }))).toMatchObject({ ok: false, reason: 'the website address is not usable' })
    expect(eligibility(c('5', { website: 'http://127.0.0.1/' })).ok).toBe(false)
    expect(eligibility(c('6', { website: 'https://www.facebook.com/acme' }))).toMatchObject({ ok: false, identity: 'facebook.com' })
    expect(eligibility(c('7', { website: 'https://youtu.be/abc' })).ok).toBe(false)
    expect(eligibility(c('8', { website: 'https://facebook.com.acme.example/' })).ok).toBe(true) // only the real host is "social"
    expect(eligibility(null as never).ok).toBe(false)
  })
  it('recognises social hosts and not look-alikes', () => {
    expect(isSocialHost('instagram.com')).toBe(true)
    expect(isSocialHost('m.facebook.com')).toBe(true)
    expect(isSocialHost('notfacebook.com')).toBe(false)
    expect(isSocialHost('')).toBe(false)
    expect(siteIdentity('WWW.Acme.Example')).toBe('acme.example')
  })
})

describe('branches and sharing', () => {
  it('keeps two branches on one domain apart, and an address-less contact on the main branch', () => {
    expect(branchKey(c('1', { address: '12 Main St.' }))).toBe('acme.example|12 main st')
    expect(branchKey(c('2', { address: '12  MAIN st' }))).toBe('acme.example|12 main st')
    expect(branchKey(c('3', { address: '9 Oak Ave' }))).not.toBe(branchKey(c('1', { address: '12 Main St.' })))
    expect(branchKey(c('4'))).toBe('acme.example|*')
    expect(branchKey(c('5', { website: '' }))).toBe('')
  })
  it('lets contacts at one business share ONE crawl without merging them, and counts branches', () => {
    const g = groupContacts([c('1', { address: 'A st' }), c('2', { address: 'B st' }), c('3', { website: 'https://other.example' }), c('4', { website: '' })])
    expect(g.shared).toEqual([{ identity: 'acme.example', contactIds: ['1', '2'], branches: 2 }])
  })
  it('flags the same person at the same location as a possible duplicate and never removes anyone', () => {
    const list = [c('1', { email: 'Sam@x.example' }), c('2', { email: 'sam@x.example' }), c('3', { email: 'sam@x.example', address: 'Elsewhere 1' })]
    const g = groupContacts(list)
    expect(g.possibleDuplicates).toEqual([{ contactIds: ['1', '2'], reason: 'same person at the same business location' }])
    expect(list).toHaveLength(3)
  })
  it('matches people without an email by name and company', () => {
    const g = groupContacts([{ id: '1', firstName: 'Sam', lastName: 'Lee', company: 'Acme', website: 'https://acme.example' }, { id: '2', firstName: 'sam', lastName: 'LEE', company: 'ACME', website: 'https://acme.example' }])
    expect(g.possibleDuplicates).toHaveLength(1)
    expect(groupContacts(null as never)).toEqual({ shared: [], possibleDuplicates: [] })
  })
})
