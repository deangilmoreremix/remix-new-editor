import { describe, expect, it } from 'vitest'
import { refreshScript, staleDetails } from '../localAI/speech/refreshScript'

const script = 'Hi Sarah, welcome to Acme Dental. Today only: 20% off cleaning. Visit acmedental.com to book.'
describe('refreshScript', () => {
  it('rewrites only the sentences that say a changed detail', () => {
    const r = refreshScript(script, { business: 'Acme Dental', offer: '20% off cleaning' }, { business: 'Bright Smile', offer: '20% off cleaning' })
    expect(r.script).toBe('Hi Sarah, welcome to Bright Smile. Today only: 20% off cleaning. Visit acmedental.com to book.')
    expect(r.changes).toEqual([{ key: 'business', from: 'Acme Dental', to: 'Bright Smile' }])
    expect(r.changedSentences).toEqual(['Hi Sarah, welcome to Bright Smile.'])
  })
  it('never rewrites a new value again, handles several details and whole words only', () => {
    const r = refreshScript('Acme sells Acme Dental plans.', { business: 'Acme Dental', name: 'Acme' }, { business: 'Acme', name: 'Dental' })
    expect(r.script).toBe('Acme sells Acme plans.'.replace('Acme sells', 'Dental sells'))
    expect(refreshScript('Cleaning is fun.', { offer: 'clean' }, { offer: 'polish' }).script).toBe('Cleaning is fun.')
  })
  it('leaves the line alone when nothing changed, a detail is now empty, or the line never said it', () => {
    expect(refreshScript(script, { business: 'Acme Dental' }, { business: 'acme dental' }).changes).toEqual([])
    expect(staleDetails(script, { business: 'Acme Dental' }, { business: '' })).toEqual([])
    expect(staleDetails(script, { price: '$99' }, { price: '$79' })).toEqual([])
    expect(staleDetails(script, undefined, { business: 'X' })).toEqual([])
  })
})
