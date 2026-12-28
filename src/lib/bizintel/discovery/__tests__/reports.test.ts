import { describe, expect, it } from 'vitest'
import { businessProfileReport, competitorComparisonReport, csvCell, geographicOpportunityReport, marketSaturationReport, prospectListReport, toCsv } from '../reports'
import { computeCompetitorStats } from '../competitorStats'
import { buildServiceAreaSvg } from '../mapExport'
import { extractSiteContent } from '../siteContent'

const C = { lat: 40, lon: -75 }
const stats = computeCompetitorStats([{ id: 'a', name: 'A', lat: 40.01, lon: -75 }, { id: 'b', name: 'B', lat: 40.02, lon: -75.01 }], C, { radiusKm: 5 })

describe('reports', () => {
  it('csv escapes quotes and neutralises formula injection but keeps phones', () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""')
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell('+1 (555) 123-4567')).toBe('+1 (555) 123-4567')
    expect(csvCell('-cmd|x')).toBe("'-cmd|x")
    expect(toCsv(['h'], [['v']])).toBe('h\r\nv\r\n')
  })
  it('prospect list yields md and csv with the same rows', () => {
    const r = prospectListReport([{ name: 'Joe | Co', phone: '+15551234567', website: 'https://joe.example' }], { niche: 'Barbers', location: 'Austin' })
    expect(r.markdown.content).toContain('Joe \\| Co'); expect(r.markdown.content).toMatch(/discovered/)
    expect(r.csv.content.split('\r\n')[1]).toContain('+15551234567'); expect(r.csv.filename).toMatch(/\.csv$/)
  })
  it('competitor comparison separates "none found" from absent', () => {
    const r = competitorComparisonReport([{ name: 'A', hasVideo: false, website: 'https://a.example' }, { name: 'B', hasVideo: 'unknown' }])
    expect(r.markdown.content).toContain('none found'); expect(r.markdown.content).toContain('1 list a website (50%)')
  })
  it('saturation and opportunity reports state the estimate basis and show the formula', () => {
    const sat = marketSaturationReport(stats, { location: 'Austin' }).content
    expect(sat).toContain(stats.saturation.formula); expect(sat).toMatch(/estimates based on available OpenStreetMap data/)
    const opp = geographicOpportunityReport(stats).content
    expect(opp).toMatch(/estimates based on available OpenStreetMap data/); expect(opp).toContain('Candidate pockets')
  })
  it('profile keeps discovered facts and inferred values in separate sections', () => {
    const content = extractSiteContent('<h1>Hi there friend</h1><a href="/book">Book now</a>', 'https://x.example/')
    const md = businessProfileReport({ name: 'X Co', website: 'https://x.example', siteContent: content, inferred: [{ label: 'Competition', value: 'high', basis: 'estimate' }] }).content
    const i = md.indexOf('## Discovered facts'); const j = md.indexOf('## Inferred or estimated')
    expect(i).toBeGreaterThan(-1); expect(j).toBeGreaterThan(i)
    expect(md.slice(i, j)).toContain('Book now'); expect(md.slice(j)).toContain('Competition')
  })
  it('svg map export is well formed, escapes names and carries attribution', () => {
    const svg = buildServiceAreaSvg({ center: C, radiusKm: 5, serviceRadiusKm: 2, competitors: [{ id: 'a', name: '<b>"A"</b>', lat: 40.01, lon: -75 }], pockets: stats.pockets })
    expect(svg.startsWith('<svg')).toBe(true); expect(svg).toContain('&lt;b&gt;'); expect(svg).not.toContain('<b>'); expect(svg).toContain('OpenStreetMap contributors')
  })
})
