import { describe, expect, it } from 'vitest'
import { generateContentPlan, planToMarkdown, type BusinessProfileInput } from '../contentPlan'
import { addDays, easterSunday, iso, nthWeekday, occasionsBetween, occasionsForYear, parseIso, seasonOn } from '../occasions'

const profile: BusinessProfileInput = { name: 'Bright Smile Dental', industry: 'dentistry', services: ['teeth whitening', 'family check-ups', 'emergency appointments'], audience: 'local families', location: 'Leeds', keyMessages: ['Gentle care for the whole family'], praisedServices: ['teeth whitening'] }

describe('occasion dates', () => {
  it('computes Easter correctly', () => {
    expect(iso(easterSunday(2025))).toBe('2025-04-20')
    expect(iso(easterSunday(2026))).toBe('2026-04-05')
    expect(iso(easterSunday(2027))).toBe('2027-03-28')
  })
  it('computes nth weekdays, including the last', () => {
    expect(iso(nthWeekday(2026, 11, 4, 4))).toBe('2026-11-26')
    expect(iso(nthWeekday(2026, 5, 1, -1))).toBe('2026-05-25')
    expect(iso(nthWeekday(2028, 2, 2, -1))).toBe('2028-02-29')
  })
  it('varies holidays by region', () => {
    const find = (y: number, r: Parameters<typeof occasionsForYear>[1], id: string) => occasionsForYear(y, r).find((o) => o.id === id)?.date
    expect(find(2026, 'US', 'mothers-day')).toBe('2026-05-10')
    expect(find(2026, 'UK', 'mothers-day')).toBe('2026-03-15')
    expect(find(2026, 'US', 'thanksgiving')).toBe('2026-11-26')
    expect(find(2026, 'US', 'black-friday')).toBe('2026-11-27')
    expect(find(2026, 'CA', 'thanksgiving')).toBe('2026-10-12')
    expect(find(2026, 'AU', 'fathers-day')).toBe('2026-09-06')
    expect(find(2026, 'UK', 'thanksgiving')).toBeUndefined()
    expect(find(2026, 'UK', 'boxing-day')).toBe('2026-12-26')
  })
  it('flips seasons in the southern hemisphere', () => {
    expect(seasonOn('2026-07-15', 'UK').id).toBe('summer')
    expect(seasonOn('2026-07-15', 'AU').id).toBe('winter')
    expect(seasonOn('2026-02-28', 'US').id).toBe('winter')
    expect(seasonOn('2026-03-01', 'US').id).toBe('spring')
  })
  it('rejects invalid dates, including impossible days', () => {
    expect(() => parseIso('2026-02-30')).toThrow()
    expect(() => parseIso('nope')).toThrow()
    expect(iso(addDays(parseIso('2028-02-28'), 1))).toBe('2028-02-29')
  })
  it('windows occasions across a year boundary', () => {
    const o = occasionsBetween('2026-12-17', '2027-03-16', 'UK').map((x) => x.id)
    expect(o).toEqual(expect.arrayContaining(['christmas', 'boxing-day', 'nye', 'new-year', 'valentines', 'mothers-day']))
  })
})

describe('generateContentPlan', () => {
  const opts = { startDate: '2026-12-17', horizonDays: 90 as const, region: 'UK' as const, postsPerWeek: 3 }
  it('is deterministic', () => {
    expect(JSON.stringify(generateContentPlan(profile, opts))).toBe(JSON.stringify(generateContentPlan(profile, opts)))
  })
  it('covers the requested window with dated posts and phases', () => {
    const p = generateContentPlan(profile, opts)
    expect(p.label).toBe('Suggestions')
    expect(p.endDate).toBe('2027-03-16')
    expect(p.phases).toHaveLength(3)
    expect(p.calendar.every((c) => c.date >= p.startDate && c.date <= p.endDate)).toBe(true)
    expect(p.calendar.length).toBeGreaterThanOrEqual(35)
    expect(p.calendar.length).toBeLessThanOrEqual(45)
    expect(new Set(p.calendar.map((c) => c.date)).size).toBe(p.calendar.length)
    expect(p.calendar.map((c) => c.date)).toEqual([...p.calendar.map((c) => c.date)].sort())
  })
  it('ties posts to occasions with lead time and adds the date itself', () => {
    const p = generateContentPlan(profile, opts)
    expect(p.calendar.find((c) => c.date === '2026-12-25')?.occasion).toBe('Christmas')
    expect(p.calendar.find((c) => c.date === '2027-01-01')?.occasion).toBe('New Year')
    expect(p.promoCalendar.find((x) => x.occasionId === 'valentines')).toMatchObject({ date: '2027-02-14' })
    expect(p.promoCalendar.every((x) => x.promoStart <= x.date)).toBe(true)
  })
  it('puts a praised service first and shortens to 30 days with one phase', () => {
    const p = generateContentPlan(profile, { ...opts, horizonDays: 30 })
    expect(p.phases).toHaveLength(1)
    expect(p.calendar[0].subject).toBe('teeth whitening')
    expect(p.endDate).toBe('2027-01-15')
  })
  it('never states an invented claim: no prices, percentages or superlatives, and brackets for owner details', () => {
    const p = generateContentPlan(profile, opts)
    const text = JSON.stringify([p.calendar, p.captions, p.campaigns, p.blogIdeas, p.postIdeas])
    expect(text).not.toMatch(/\d+%|£|\$\d|award|best in|number one|#1|guarantee/i)
    expect(p.captions.every((c) => c.includes('['))).toBe(true)
    expect(p.notice).toMatch(/suggestions/i)
  })
  it('changes with region and handles a sparse profile and leap day', () => {
    const us = generateContentPlan(profile, { ...opts, region: 'US', startDate: '2028-02-20', horizonDays: 30 })
    expect(us.endDate).toBe('2028-03-20')
    const sparse = generateContentPlan({ name: 'Joe' }, { startDate: '2026-01-05' })
    expect(sparse.horizonDays).toBe(30)
    expect(sparse.calendar.length).toBeGreaterThan(8)
    expect(sparse.calendar[0].subject).toBe('what we do')
    expect(sparse.campaigns).toHaveLength(3)
  })
  it('rejects bad input', () => {
    expect(() => generateContentPlan(profile, { startDate: '2026-13-01' })).toThrow()
    expect(() => generateContentPlan(profile, { startDate: '2026-01-01', horizonDays: 45 as 30 })).toThrow()
  })
  it('renders markdown', () => { expect(planToMarkdown(generateContentPlan(profile, opts))).toMatch(/^# 90-day content plan/) })
})
