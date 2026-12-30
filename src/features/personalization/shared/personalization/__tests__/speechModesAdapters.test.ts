import { describe, it, expect } from 'vitest'
import { factsFromProfile, matchImage } from '../scraplingFacts'
import { indexFromTimeline } from '../localAI/analysis/timelineIndex'
import { narrationForScenes } from '../localAI/analysis/sceneScript'
import { publishVideoIndex, currentVideoIndex } from '../localAI/analysis/videoIndexBridge'
import { websiteSegments } from '../../../../../lib/editor/agent/speechModes.js'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { DiscoveredAsset } from '../types'

const profile: BeamBusinessProfile = {
  name: 'Acme Dental',
  products: [{ name: 'Teeth whitening', source_url: 'https://acme.example/whitening', image_url: 'https://acme.example/w.jpg', method: 'json-ld' }],
  services: [{ name: 'Dental implants', source_url: 'https://acme.example/implants' }, { name: 'Night guards', source_url: '' }],
  offers: [{ text: 'Free checkup', source_url: 'https://acme.example/o' }, { text: 'Old deal', source_url: 'https://acme.example/o', valid_until: '2020-01-01' }],
  testimonials: [{ text: 'Lovely staff', author: 'Pat', source_url: 'https://acme.example/r' }],
  ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking', source_url: 'https://acme.example/' }],
}
const photo = { id: 'a1', category: 'service', relatedName: 'Dental implants', previewUrl: 'https://acme.example/i.jpg', sourceUrl: 'https://acme.example/i.jpg', rejected: false } as unknown as DiscoveredAsset

describe('Scrapling facts for Smart Speech', () => {
  it('keeps the source page of every fact, drops expired offers, matches a photo to a service by name', () => {
    const facts = factsFromProfile(profile, [photo], new Date('2026-12-01'))
    expect(facts.map((f) => f.key)).toEqual(['product:teeth-whitening', 'service:dental-implants', 'service:night-guards', 'offer:free-checkup', 'testimonial:lovely-staff', 'cta:book-online'])
    expect(facts.find((f) => f.key === 'product:teeth-whitening')).toMatchObject({ imageUrl: 'https://acme.example/w.jpg', imageFrom: 'profile', sourceUrl: 'https://acme.example/whitening' })
    expect(facts.find((f) => f.key === 'service:dental-implants')).toMatchObject({ imageUrl: 'https://acme.example/i.jpg', imageFrom: 'discovered-photo' })
    expect(matchImage('Whitening kit', [photo], 'service')).toBeUndefined()
  })
  it('a fact with no source page can be listed but never reaches a script, even if ticked', () => {
    const facts = factsFromProfile(profile, [], new Date('2026-12-01'))
    const out = websiteSegments(facts, facts.map((f) => f.key), { businessName: 'Acme Dental' })
    expect(out.skipped.map((s) => s.key)).toEqual(['service:night-guards'])
    expect(out.segments.map((s) => s.text).join(' ')).not.toMatch(/Night guards/)
  })
})

describe('timeline scenes', () => {
  it('each clip is a scene; a title on screen while it plays is its text; an untitled scene stays empty', () => {
    const index = indexFromTimeline(
      [{ startSec: 0, endSec: 5, name: 'a.mp4' }, { startSec: 5, endSec: 10, name: 'b.mp4' }],
      [{ startSec: 1, endSec: 4, text: 'Grand opening' }, { startSec: 20, endSec: 25, text: 'Past the end' }], 10)!
    const lines = narrationForScenes(index, {})
    expect(lines.map((l) => [l.startSec, l.endSec, l.text, l.source])).toEqual([[0, 5, 'Grand opening.', 'on-screen-text'], [5, 10, '', 'placeholder']])
    expect(indexFromTimeline([], [], 10)).toBeNull()
  })
})

describe('video index bridge', () => {
  it('holds the analysis the panel published', () => {
    expect(currentVideoIndex()).toBeNull()
    const idx = indexFromTimeline([{ startSec: 0, endSec: 3 }], [], 3)!
    publishVideoIndex(idx)
    expect(currentVideoIndex()).toBe(idx)
    publishVideoIndex(null)
  })
})

describe('owner facts (SCR-002)', () => {
  const people: BeamBusinessProfile = {
    name: 'Acme Dental',
    people: [
      { name: 'Maria Whitfield', role: 'Owner and lead dentist', source_url: 'https://acme.example/about', method: 'jsonld', image_url: 'https://acme.example/maria.jpg' },
      { name: 'Sam Lee', role: 'Receptionist', source_url: 'https://acme.example/about', method: 'jsonld' },
      { name: 'No Role', source_url: 'https://acme.example/about' },
    ],
  } as BeamBusinessProfile
  it('offers only the person the site calls its owner or founder, with the page it was read from and no picture', () => {
    const facts = factsFromProfile(people).filter((f) => f.kind === 'owner')
    expect(facts).toHaveLength(1)
    expect(facts[0]).toMatchObject({ name: 'Maria Whitfield', text: 'Owner and lead dentist', sourceUrl: 'https://acme.example/about' })
    expect(facts[0].imageUrl).toBeUndefined()
  })
  it('says nothing about the owner until the fact is ticked', () => {
    const facts = factsFromProfile(people)
    const key = facts.find((f) => f.kind === 'owner')!.key
    expect(websiteSegments(facts, [], { businessName: 'Acme Dental' }).segments.map((s: { text: string }) => s.text).join(' ')).not.toMatch(/Maria/)
    expect(websiteSegments(facts, [key], { businessName: 'Acme Dental' }).segments.map((s: { text: string }) => s.text).join(' ')).toMatch(/Maria Whitfield, the owner and lead dentist of Acme Dental/)
  })
})
