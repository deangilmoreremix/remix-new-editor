import { describe, expect, it } from 'vitest'
import { properNouns } from '../terms'

describe('properNouns (names the large translator must not touch)', () => {
  it('takes names and brands inside a sentence, not the sentence-first word', () => {
    expect(properNouns('Hi Sarah, welcome to Acme Dental. Book your cleaning today.')).toEqual(['Sarah', 'Acme Dental'])
    expect(properNouns('Hi Sarah, welcome to ACME DENTAL.')).toEqual(['Sarah', 'ACME DENTAL'])
  })
  it('leaves weekdays, months and the pronoun I to be translated', () => {
    expect(properNouns('See you on Monday in March, and I will call.')).toEqual([])
  })
  it('does not cut a web address in two', () => {
    expect(properNouns('Book at AcmeDental.com for $50 today.')).toEqual([])
    expect(properNouns('Welcome to AcmeDental. Book at AcmeDental.com today.')).toEqual(['AcmeDental'])
  })
  it('returns nothing for plain lowercase text', () => { expect(properNouns('book your cleaning today')).toEqual([]) })
})
