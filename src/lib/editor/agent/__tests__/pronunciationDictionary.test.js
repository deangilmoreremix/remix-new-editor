import { describe, it, expect } from 'vitest'
import { spokenFor, parseEntries, withPronunciation, importEntries, exportEntries, BUILTIN } from '../pronunciationDictionary.js'

const piper = { provider: 'piper', language: 'en', voice: 'en_US-lessac-medium' }

describe('pronunciation dictionary', () => {
  it('respells "Schedule" for Piper en_US voices only, keeping the capital', () => {
    expect(spokenFor('Schedule your appointment today.', piper).spoken).toBe('Shedule your appointment today.')
    expect(spokenFor('schedule it', piper).spoken).toBe('shedule it')
    expect(spokenFor('Schedule it', { ...piper, voice: 'en_GB-alan-low' }).spoken).toBe('Schedule it')
    expect(spokenFor('Schedule it', { provider: 'multi', language: 'en' }).spoken).toBe('Schedule it')
    expect(spokenFor('Schedule it', { ...piper, language: 'es' }).spoken).toBe('Schedule it')
  })
  it('matches whole words only', () => {
    expect(spokenFor('Rescheduled and scheduler', piper).spoken).toBe('Rescheduled and scheduler')
  })
  it('the built-in states its evidence', () => {
    expect(BUILTIN.every((e) => e.evidence)).toBe(true)
  })
  it('a higher layer wins for the same word', () => {
    const entries = [
      { layer: 'global', written: 'Nguyen', spoken: 'nwin' },
      { layer: 'recipient', recipientId: 'r1', written: 'Nguyen', spoken: 'win' },
    ]
    expect(spokenFor('Hi Nguyen', { provider: 'piper', language: 'en', recipientId: 'r1' }, entries).spoken).toBe('Hi win')
    expect(spokenFor('Hi Nguyen', { provider: 'piper', language: 'en', recipientId: 'r2' }, entries).spoken).toBe('Hi nwin')
  })
  it('business entries apply only to that business', () => {
    const entries = [{ layer: 'business', business: 'Acme Dental', written: 'Acme', spoken: 'Ack-me' }]
    expect(spokenFor('Welcome to Acme', { businessName: ' acme dental ' }, entries).spoken).toBe('Welcome to Ack-me')
    expect(spokenFor('Welcome to Acme', { businessName: 'Other' }, entries).spoken).toBe('Welcome to Acme')
  })
  it('provider and language entries respect their scope', () => {
    const entries = [{ layer: 'provider', provider: 'multi', written: 'SQL', spoken: 'sequel' }, { layer: 'language', language: 'es', written: 'Ana', spoken: 'Ah-na' }]
    expect(spokenFor('SQL and Ana', { provider: 'multi', language: 'es-MX' }, entries).spoken).toBe('sequel and Ah-na')
    expect(spokenFor('SQL and Ana', { provider: 'piper', language: 'en' }, entries).spoken).toBe('SQL and Ana')
  })
  it('refuses IPA instead of dropping it silently', () => {
    const r = parseEntries('Nguyen = win\nAcme = /ˈækmi/\nbad line')
    expect(r.entries).toHaveLength(1)
    expect(r.problems.map((p) => p.line)).toEqual([2, 3])
    expect(r.problems[0].reason).toMatch(/spelling, not IPA/)
  })
  it('withPronunciation changes only the text sent to the voice and applies the line\'s own pairs', () => {
    const { params, applied } = withPronunciation({ provider: 'piper', language: 'en', voice: 'en_US-lessac-medium', text: 'Hi Nguyen. Schedule today.', pronunciation: 'Nguyen = win' }, { entries: [] })
    expect(params.text).toBe('Hi win. Shedule today.')
    expect(params.spokenFrom).toBe('Hi Nguyen. Schedule today.')
    expect(params.pronunciation).toBe('')
    expect(applied.map((a) => a.layer).sort()).toEqual(['builtin', 'project'])
  })
  it('exports and imports without losing entries and refuses IPA', () => {
    const entries = [{ layer: 'global', written: 'Acme', spoken: 'Ack-me', language: 'en' }]
    const back = importEntries(exportEntries(entries))
    expect(back.entries[0]).toMatchObject({ written: 'Acme', spoken: 'Ack-me', layer: 'global', language: 'en' })
    expect(importEntries('{ not json').problems).toHaveLength(1)
    expect(importEntries({ entries: [{ written: 'a', spoken: '/b/' }] }).entries).toHaveLength(0)
  })
})
