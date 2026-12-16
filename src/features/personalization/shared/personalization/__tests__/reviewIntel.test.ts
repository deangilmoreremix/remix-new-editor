import { describe, expect, it } from 'vitest'
import { attribution, excerpt, permissionLabel, ratingLine, reviewId, reviewLine, reviewRecords, reviewsAbout } from '../reviewIntel'
import type { BeamBusinessProfile } from '../beamProfileContent'

const S = 'https://tea.example/reviews'
const profile = (o: Partial<BeamBusinessProfile> = {}): BeamBusinessProfile => ({
  name: 'Riverside Tea',
  testimonials: [
    { text: 'Fresh and grassy, I buy it every month.', author: 'Ana', rating: 5, kind: 'review', date: '2026-03-02', about: 'Green tea', source_url: S },
    { text: 'The tasting was relaxed and well explained.', author: 'Bo', about: 'Tea tasting', source_url: S },
    { text: 'Nobody signed this one.', source_url: S },
    { text: 'We rebuilt the family kitchen over six weeks, keeping the original floor.', kind: 'success_story', about: 'Smith kitchen', source_url: 'https://tea.example/stories/smith' },
  ],
  rating_summary: { value: 4.6, count: 128, best: 5, source_url: 'https://tea.example/' },
  ...o,
})

describe('reviewRecords', () => {
  it('keeps date, subject and kind, and marks who can be credited', () => {
    const r = reviewRecords(profile())
    expect(r).toHaveLength(4)
    expect(r[0]).toMatchObject({ kind: 'review', author: 'Ana', rating: 5, date: '2026-03-02', about: 'Green tea', attributed: true })
    expect(r[2]).toMatchObject({ kind: 'quote', attributed: false })
    expect(r[3]).toMatchObject({ kind: 'success_story', attributed: true })
  })
  it('gives the same id for the same words on the same page, so a permission stays with it', () => {
    const [a] = reviewRecords(profile())
    expect(a.id).toBe(reviewId({ text: '  Fresh and grassy,  I buy it every month. ', source_url: S }))
    expect(reviewId({ text: a.text, source_url: 'https://other.example/' })).not.toBe(a.id)
  })
  it('drops duplicates and anything without a real source page', () => {
    const p = profile({ testimonials: [{ text: 'Same', author: 'A', source_url: S }, { text: 'same', author: 'A', source_url: S }, { text: 'No source', author: 'A', source_url: 'not a url' }, { text: '  ', source_url: S }] })
    expect(reviewRecords(p)).toHaveLength(1)
  })
  it('finds reviews about the chosen product or service only', () => {
    const r = reviewRecords(profile())
    expect(reviewsAbout(r, ['green tea']).map((x) => x.author)).toEqual(['Ana'])
    expect(reviewsAbout(r, ['Coffee'])).toEqual([])
  })
})

describe('reviewLine', () => {
  const [ana, bo, nobody, story] = reviewRecords(profile())
  it('credits the author and shows a rating only when the page published one', () => {
    expect(reviewLine(ana)).toBe('“Fresh and grassy, I buy it every month.” — Ana (rated 5)')
    expect(reviewLine(bo)).toBe('“The tasting was relaxed and well explained.” — Bo')
  })
  it('refuses a quote nobody is named for', () => {
    expect(reviewLine(nobody)).toBeNull()
  })
  it('credits a success story to the page it came from', () => {
    expect(attribution(story)).toBe('case study on tea.example')
    expect(reviewLine(story)).toContain('— case study on tea.example')
    expect(permissionLabel(story)).toMatch(/customer story/)
    expect(permissionLabel(ana)).toMatch(/quote this/)
  })
  it('shortens only at a sentence end or with an ellipsis, and never rewords', () => {
    const long = 'First sentence is here and fine. Second sentence goes on for quite a long time indeed so that it overflows the limit.'
    expect(excerpt(long, 60)).toBe('First sentence is here and fine.')
    expect(excerpt('word '.repeat(60), 50).endsWith('…')).toBe(true)
    expect(excerpt('Short.', 50)).toBe('Short.')
  })
})

describe('ratingLine', () => {
  it('quotes the site’s own average, credited to the site', () => {
    expect(ratingLine(profile())).toBe('Rated 4.6 out of 5 from 128 reviews, as published on tea.example')
  })
  it('says nothing when the site publishes no average', () => {
    expect(ratingLine(profile({ rating_summary: null }))).toBeNull()
    expect(ratingLine(profile({ rating_summary: { value: 4, source_url: 'nope' } }))).toBeNull()
  })
})
