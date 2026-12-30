// @vitest-environment jsdom
// Worker facts (selling points, calls to action, videos, social links) cross the profile bridge only when the owner ticked them.
// Fixture: output of the worker's own extractor (see workerProfileMapping.test.js); NOT a live production run.
import { beforeEach, describe, expect, it } from 'vitest'
import fixture from '../../../lib/landingPages/__tests__/fixtures/beamWorkerComplete.json'
import { normalizeDiscovery, approveProfile } from '../../../lib/landingPages/enhance/businessProfile.js'
import { sanitizeSavedProfile } from '../../../lib/landingPages/enhance/savedProfile.js'
import { videoPagesToBeam, mergeBeamProfiles } from '../profileBridge'
import { saveProfileToClients, findSavedProfile } from '../savedProfileStore'
import { outreachContextFor } from '../../../lib/outreach/profileContext'

const discover = (): any => sanitizeSavedProfile(normalizeDiscovery({ status: 'complete', result: { depth: 'complete_profile', businessProfile: fixture.business_profile } }, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: '2026-12-02T00:00:00.000Z' }))
const tick = (p: any, extra: string[] = []) => approveProfile(p, ['business.name', p.sellingPoints[0].id, p.ctas[0].id, p.videos[0].id, 'social.facebook', ...extra])

describe('hand-off of worker facts to Personalization', () => {
  it('nothing is handed over until the owner ticks it', () => {
    const beam: any = videoPagesToBeam(discover())
    expect(beam.selling_points).toBeUndefined(); expect(beam.ctas).toBeUndefined(); expect(beam.social_profiles).toBeUndefined(); expect(beam.videos).toEqual([])
  })
  it('ticked facts go with their source; a video needs a rights decision too', () => {
    let p: any = tick(discover())
    let beam: any = videoPagesToBeam(p)
    expect(beam.selling_points).toEqual([expect.objectContaining({ text: 'Family owned and licensed since 1999.', kind: 'credential', source_url: 'https://joes.example/', method: 'page-text', confidence: 0.5 })])
    expect(beam.ctas).toEqual([expect.objectContaining({ url: 'https://joes.example/book', intent: 'booking', source_url: 'https://joes.example/' })])
    expect(beam.social_profiles).toEqual({ facebook: 'https://www.facebook.com/joespizza' })
    expect(beam.videos).toEqual([])
    p = { ...p, videos: p.videos.map((v: any) => ({ ...v, rights: 'licensed' })) }
    beam = videoPagesToBeam(p)
    expect(beam.videos).toEqual(['https://joes.example/tour.mp4'])
    expect(beam.video_pages.approvedItems).toEqual(expect.arrayContaining([p.sellingPoints[0].id, p.ctas[0].id]))
  })
  it('merging onto a client that already has facts unions them and keeps the existing ones', () => {
    const merged: any = mergeBeamProfiles(
      { selling_points: [{ text: 'Old claim', kind: 'other', source_url: 'https://joes.example/' }], ctas: [{ url: 'https://joes.example/book', text: 'Old', intent: 'booking', source_url: 'https://joes.example/' }], social_profiles: { instagram: 'https://instagram.com/j' } } as any,
      { selling_points: [{ text: 'New claim', kind: 'other', source_url: 'https://joes.example/' }], ctas: [{ url: 'https://joes.example/book', text: 'New', intent: 'booking', source_url: 'https://joes.example/' }], social_profiles: { facebook: 'https://fb.com/j' } } as any,
    )
    expect(merged.selling_points.map((s: any) => s.text)).toEqual(['Old claim', 'New claim'])
    expect(merged.ctas).toHaveLength(1); expect(merged.ctas[0].text).toBe('Old')
    expect(merged.social_profiles).toEqual({ instagram: 'https://instagram.com/j', facebook: 'https://fb.com/j' })
  })
})

describe('Video Outreach reader', () => {
  beforeEach(() => localStorage.clear())
  it('returns only the owner-approved selling points and calls to action, for this owner only; old contexts still have the old fields', () => {
    const p = tick(discover())
    expect(saveProfileToClients('user_1', p)).toMatchObject({ ok: true })
    const c: any = outreachContextFor('user_1', 'https://joes.example')
    expect(c.sellingPoints).toEqual(['Family owned and licensed since 1999.'])
    expect(c.ctas).toEqual([{ text: 'Book a table', url: 'https://joes.example/book', intent: 'booking' }])
    expect(c.fields.my_company).toBe("Joe's Pizza"); expect(c.offers).toEqual([])
    expect(outreachContextFor('user_2', 'https://joes.example')).toBeNull()
    expect(findSavedProfile('user_1', 'joes.example')).toBeTruthy()
  })
  it('a saved client with selling points nobody approved yields none', () => {
    const p = approveProfile(discover(), ['business.name'])
    saveProfileToClients('user_1', p)
    const c: any = outreachContextFor('user_1', 'https://joes.example')
    expect(c.sellingPoints).toEqual([]); expect(c.ctas).toEqual([])
    expect(JSON.stringify(localStorage.getItem('smartvideo_clients'))).not.toMatch(/Family owned|joes.example\/book/)
  })
})
