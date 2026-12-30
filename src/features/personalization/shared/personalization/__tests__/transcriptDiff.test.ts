import { describe, expect, it } from 'vitest'
import { diffWords, heardChecks, numberWords, spokenForm, wasHeard } from '../localAI/qa/transcriptDiff'

const SCRIPT = 'Hi Sarah, welcome to AcmeDental. Book your cleaning for $50 at acmedental.com today.'
const by = (cs: ReturnType<typeof heardChecks>, id: string) => cs.find((c) => c.id === id)

describe('transcriptDiff', () => {
  it('writes numbers and symbols as they are spoken', () => {
    expect(numberWords(50)).toBe('fifty')
    expect(numberWords(125)).toBe('one hundred twenty five')
    expect(spokenForm('$50 at acmedental.com')).toBe('fifty dollars at acmedental dot com')
  })
  it('hears a price written as digits or words, and a web address with or without spaces', () => {
    expect(wasHeard('$50', 'for fifty dollars today')).toBe(true)
    expect(wasHeard('$50', 'for 50 dollars today')).toBe(true)
    expect(wasHeard('$50', 'for sixty dollars today')).toBe(false)
    expect(wasHeard('acmedental.com', 'at acme dental dot com')).toBe(true)
    expect(wasHeard('acmedental.com', 'at acme dental dot org')).toBe(false)
  })
  it('a clean transcript passes every row', () => {
    const cs = heardChecks({ script: SCRIPT, heard: 'Hi Sarah, welcome to Acme Dental. Book your cleaning for $50 at acmedental.com today.', language: 'en', expected: { name: 'Sarah', business: 'AcmeDental', price: '$50', url: 'acmedental.com' } })
    expect(cs.filter((c) => c.status !== 'pass').map((c) => `${c.id}:${c.status}`)).toEqual([])
  })
  it('names the wrong spoken name, price and web address with a fix', () => {
    const cs = heardChecks({ script: SCRIPT, heard: 'Hi Sara, welcome to Acme Dental. Book your cleaning for $15 at acmedentist.com today.', language: 'en', expected: { name: 'Sarah', price: '$50', url: 'acmedental.com' } })
    expect(by(cs, 'say-price')?.status).toBe('warn')
    expect(by(cs, 'say-url')?.status).toBe('warn')
    expect(by(cs, 'say-price')?.action?.op).toBe('speakAgain')
  })
  it('flags missing, repeated and unexpected words', () => {
    const d = diffWords('book your cleaning today', 'book book your cleaning')
    expect(d.repeated).toEqual(['book'])
    expect(d.missing).toEqual(['today'])
    const cs = heardChecks({ script: 'Book your cleaning with us today at the clinic please', heard: 'Book your cleaning with us today at the clinic clinic please and also bring your insurance card' })
    expect(by(cs, 'heard-repeat')?.status).toBe('warn')
    expect(by(cs, 'heard-extra')?.status).toBe('warn')
    const miss = heardChecks({ script: 'Book your cleaning with us today at the clinic please', heard: 'Book your cleaning at the clinic' })
    expect(by(miss, 'heard-missing')?.status).toBe('warn')
  })
  it('says uncertain, never passed, when the recogniser barely matched', () => {
    const cs = heardChecks({ script: SCRIPT, heard: 'something about a dental office near you', language: 'en', expected: { name: 'Sarah' } })
    expect(by(cs, 'heard-agree')?.status).toBe('review')
    expect(by(cs, 'heard-agree')?.detail).toMatch(/Uncertain/)
    expect(cs.some((c) => c.status === 'pass')).toBe(false)
    expect(by(cs, 'say-name')?.status).toBe('review')
  })
  it('flags a line spoken in the wrong language', () => {
    const cs = heardChecks({ script: 'Hola Sara, bienvenida a la clínica dental de hoy', heard: 'Hello Sara welcome to the dental clinic of the day', language: 'es' })
    expect(by(cs, 'heard-language')?.status).toBe('warn')
  })
  it('silence heard is a failure', () => {
    expect(heardChecks({ script: SCRIPT, heard: '' })[0].status).toBe('fail')
  })
  it('a value that is not in the line itself cannot be heard', () => {
    const cs = heardChecks({ script: 'Welcome to our clinic today friends', heard: 'Welcome to our clinic today friends', expected: { cta: 'Call 555 0100' } })
    expect(by(cs, 'say-cta')?.status).toBe('fail')
  })
})
