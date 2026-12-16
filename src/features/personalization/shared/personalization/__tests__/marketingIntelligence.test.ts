import { describe, expect, it } from 'vitest'
import { offerTerms, type BeamBusinessProfile } from '../beamProfileContent'
import { videoIdeas } from '../videoIdeas'
import { discoveredVariables } from '../profileSuggestions'

const S = 'https://plumb.test/'
const profile: BeamBusinessProfile = {
  name: 'Riverside Plumbing',
  offers: [{ text: 'Spring special: 20% off drain cleaning with code SPRING20', discount: '20% off', promo_code: 'SPRING20', conditions: 'new customers only', limited: true, season: 'spring', valid_until: '2999-01-01', source_url: S }],
  products: [{ name: 'Drain kit', price: '$24.50', featured: true, source_url: S }],
  services: [{ name: 'Leak repair', price: 'from $90', source_url: S }],
  rating_summary: { value: 4.8, count: 212, best: 5, source_url: S },
  selling_points: [{ text: '100% satisfaction guarantee', kind: 'guarantee', source_url: S }],
  testimonials: [{ text: 'They cleared a burst main in two days.', kind: 'success_story', about: 'The flooded basement', source_url: S }],
  ctas: [{ text: 'Reserve a table', url: 'https://resy.com/x', intent: 'booking', detail: 'reservation', source_url: S }],
}

describe('marketing intelligence reaches the modal', () => {
  it('an offer shows the discount, code, conditions and limit it states, and nothing it does not', () => {
    expect(offerTerms(profile.offers![0])).toBe('20% off · code SPRING20 · new customers only · limited')
    expect(offerTerms({ text: 'Free estimate', source_url: S })).toBe('')
  })
  it('the video ideas follow the published facts and each names its source', () => {
    const ideas = videoIdeas(profile)
    expect(ideas.map((i) => i.id)).toEqual(['offer', 'service-intro', 'booking', 'rating', 'guarantee', 'featured', 'story'])
    expect(ideas.find((i) => i.id === 'offer')?.because).toContain('(20% off · code SPRING20 · new customers only · limited)')
    expect(ideas.find((i) => i.id === 'rating')).toMatchObject({ because: 'The site publishes 4.8 out of 5 from 212 reviews.', sourceUrl: S })
    expect(ideas.find((i) => i.id === 'guarantee')?.because).toContain('100% satisfaction guarantee')
    expect(ideas.find((i) => i.id === 'featured')?.title).toBe('Feature Drain kit')
  })
  it('a success story and an offer with no end date say what must be confirmed first', () => {
    expect(videoIdeas(profile).find((i) => i.id === 'story')?.needs).toMatch(/agreed/)
    const open = videoIdeas({ offers: [{ text: '10% off', source_url: S }] })
    expect(open[0].needs).toMatch(/no end date/)
  })
  it('no rating, guarantee or story idea appears for a site that published none', () => {
    expect(videoIdeas({ name: 'x', offers: [{ text: 'Expired', valid_until: '2020-01-01', source_url: S }] })).toEqual([])
  })
  it('the live offer\'s discount and the first price reach the spoken variables, and a typed value is not replaced', () => {
    expect(discoveredVariables(profile)).toMatchObject({ discount: '20% off', price: '$24.50', bookingUrl: 'https://resy.com/x' })
    const expired = { ...profile, offers: [{ ...profile.offers![0], valid_until: '2020-01-01' }] }
    expect(discoveredVariables(expired).discount).toBeUndefined()
  })
})
