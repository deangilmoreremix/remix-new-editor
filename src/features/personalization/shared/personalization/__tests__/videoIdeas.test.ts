import { describe, expect, it } from 'vitest'
import { isSeasonalOffer, videoIdeas } from '../videoIdeas'

const S = 'https://x.test'
describe('videoIdeas', () => {
  it('names the facts each idea rests on and offers none without them', () => {
    expect(videoIdeas(null)).toEqual([])
    expect(videoIdeas({ name: 'Empty' })).toEqual([])
    const ideas = videoIdeas({
      offers: [{ text: 'Summer sale: 20% off', valid_until: '2999-01-01', source_url: S }, { text: 'Old', valid_until: '2020-01-01', source_url: S }],
      products: [{ name: 'a', price: '$5', source_url: S }, { name: 'b', source_url: S }],
      locations: [{ location_id: '1', source_url: S }, { location_id: '2', source_url: S }],
      ctas: [{ text: 'Book', url: S, intent: 'booking', source_url: S }],
    })
    expect(ideas.map((i) => i.id)).toEqual(['offer', 'showcase', 'branches', 'booking'])
    expect(ideas[0].title).toBe('Seasonal promotion video')
    expect(ideas[0].because).toContain('Summer sale')
    expect(ideas[1].because).toContain('1 with a published price')
  })
  it('does not build an offer idea from an expired offer', () => {
    expect(videoIdeas({ offers: [{ text: 'Old', valid_until: '2020-01-01', source_url: S }] })).toEqual([])
  })
  it('spots seasonal wording only', () => {
    expect(isSeasonalOffer('Black Friday deals')).toBe(true)
    expect(isSeasonalOffer('Free delivery')).toBe(false)
  })
})
