import { describe, expect, it } from 'vitest'
import { expectedFromFields } from '../localAI/qa/listenCheck'
import { expectedInScript, heardChecks } from '../localAI/qa/transcriptDiff'

describe('expectedFromFields: product, service and offer', () => {
  it('splits the form product/service field into products and services', () => {
    const e = expectedFromFields({ name: 'Sarah', business: 'Acme Dental', offer: 'Teeth whitening for $50', cta: 'Call us today', productService: 'Teeth whitening, Root canal', serviceNames: ['Root canal'] })
    expect(e).toMatchObject({ name: 'Sarah', business: 'Acme Dental', price: '$50', offer: 'Teeth whitening for $50', cta: 'Call us today', product: 'Teeth whitening', service: 'Root canal' })
  })
  it('never asks for an unresolved {{token}}', () => {
    const e = expectedFromFields({ offer: '{{offer}}', productService: '{{product}}' })
    expect(e.offer).toBeUndefined(); expect(e.product).toBeUndefined()
  })
  it('only the values the spoken line contains are listened for, and a missing one is reported', () => {
    const script = 'Hi Sarah, book teeth whitening today.'
    const want = expectedInScript(script, expectedFromFields({ name: 'Sarah', productService: 'Teeth whitening, Root canal', serviceNames: ['Root canal'] }))
    expect(want).toEqual({ name: 'Sarah', product: 'Teeth whitening' })
    const heardOk = heardChecks({ script, heard: 'Hi Sarah book teeth whitening today', language: 'en', expected: want })
    expect(heardOk.find((c) => c.id === 'say-product')?.status).toBe('pass')
    const heardBad = heardChecks({ script, heard: 'Hi Sarah book teeth cleaning today', language: 'en', expected: want })
    expect(heardBad.find((c) => c.id === 'say-product')?.status).toBe('warn')
    const absent = heardChecks({ script, heard: 'x', language: 'en', expected: { service: 'Root canal' } })
    expect(absent.find((c) => c.id === 'say-service')?.status).toBe('fail')
  })
})

import { qaForRecipient, mappingProblems } from '../localAI/qa/batchQa'
import { exportChecks } from '../localAI/qa/speechQa'

describe('recipient content and mapping checks', () => {
  const base = { id: 'r1', name: 'Sarah', business: 'Maple Dental', offer: 'Free checkup', cta: 'Call today', texts: ['Hi Sarah, this video is for Maple Dental. Free checkup.', 'Maple Dental', 'Call today'], others: [{ id: 'r2', name: 'Marcus', business: 'Blue Lake Veterinary' }] }
  it('passes when only this recipient\u2019s values are in the video', () => {
    const q = qaForRecipient(base)
    expect(q.checks.find((c) => c.id === 'personalizedContent')?.status).toBe('pass')
    expect(q.checks.find((c) => c.id === 'recipientMapping')?.status).toBe('pass')
  })
  it('fails when another recipient\u2019s business is in this video', () => {
    const q = qaForRecipient({ ...base, texts: [...base.texts, 'Also see Blue Lake Veterinary'] })
    const c = q.checks.find((x) => x.id === 'personalizedContent')
    expect(c?.status).toBe('fail'); expect(c?.detail).toMatch(/Blue Lake Veterinary/); expect(q.blocked).toBe(true)
  })
  it('does not flag a value both recipients legitimately share', () => {
    const q = qaForRecipient({ ...base, others: [{ id: 'r2', name: 'Marcus', business: 'Maple Dental' }] })
    expect(q.checks.find((c) => c.id === 'personalizedContent')?.status).toBe('pass')
  })
  it('flags columns matched to the wrong thing', () => {
    expect(mappingProblems('sarah@example.test', 'Maple Dental')[0]).toMatch(/e-mail/)
    expect(mappingProblems('Sarah', 'https://maple.test')[0]).toMatch(/web address/)
    expect(mappingProblems('Maple', 'maple')[0]).toMatch(/same text/)
    expect(qaForRecipient({ ...base, name: '555 123 4567' }).checks.find((c) => c.id === 'recipientMapping')?.status).toBe('warn')
  })
})

describe('export check: plays back', () => {
  const probe = { hasVideo: true, hasAudio: true, durationSec: 5, videoDurationSec: 5, audioDurationSec: 5, container: 'mp4' }
  it('passes only when something was decoded', () => {
    expect(exportChecks({ probe: { ...probe, frames: [{ atSec: 0, label: 'start', luma: 80, blackFraction: 0 } as never], audioLevels: { rms: 0.1, peak: 0.5, clippedFraction: 0, silentFraction: 0 } as never } }).find((c) => c.id === 'playable')?.status).toBe('pass')
    expect(exportChecks({ probe: { ...probe, audioLevels: { rms: 0.1, peak: 0.5, clippedFraction: 0, silentFraction: 0 } as never } }).find((c) => c.id === 'playable')?.status).toBe('warn')
    expect(exportChecks({ probe }).find((c) => c.id === 'playable')?.status).toBe('not-checked')
  })
})
