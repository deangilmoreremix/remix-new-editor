import { describe, expect, it } from 'vitest'
import { exportFileName, profileRows, profileToCsv, profileToJson } from '../profileExport'

const src = { source_url: 'https://a.example/p', method: 'json-ld', confidence: 0.9 }
const profile: any = {
  products: [{ name: '=HYPERLINK("http://evil")', price: '$5', ...src }],
  offers: [{ text: '10% off, today "only"', valid_until: '2999-01-01', ...src }],
  testimonials: [{ text: 'Great', author: 'Sam', ...src }],
  opening_hours: [{ day: 'Mon', open: '9:00', close: '17:00', ...src }],
}

describe('profileExport', () => {
  it('has one row per fact, each with its source page', () => {
    const rows = profileRows(profile)
    expect(rows.map((r) => r.section)).toEqual(['product', 'offer', 'testimonial', 'hours'])
    expect(rows.every((r) => r.source_url === 'https://a.example/p')).toBe(true)
  })
  it('neutralises spreadsheet formulas and escapes quotes/commas', () => {
    const csv = profileToCsv(profile)
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`)
    expect(csv).toContain('"10% off, today ""only"""')
    expect(csv.split('\r\n')[0]).toBe('section,text,detail,source_url,method,confidence')
  })
  it('empty profile exports just the header; JSON carries the profile and a timestamp', () => {
    expect(profileToCsv(null)).toBe('section,text,detail,source_url,method,confidence\r\n')
    const j = JSON.parse(profileToJson(profile, new Date('2026-12-09T00:00:00Z')))
    expect(j.exportedAt).toBe('2026-12-09T00:00:00.000Z')
    expect(j.profile.offers).toHaveLength(1)
  })
  it('makes a safe file name', () => {
    expect(exportFileName("Joe's Pizza & Pasta!", 'csv')).toBe('joe-s-pizza-pasta-profile.csv')
    expect(exportFileName('../../etc', 'json')).toBe('etc-profile.json')
    expect(exportFileName('', 'json')).toBe('business-profile.json')
  })
})
