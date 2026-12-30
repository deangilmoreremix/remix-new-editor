/**
 * VO-10 slice D1: OpenStreetMap-derived Lead Finder results carry the ODbL credit where they are shown and exported.
 * (Rendering and string checks only; no network.)
 */
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { OsmAttribution } from '../OsmAttribution'
import { leadsToCsv, LEAD_CSV_COLUMNS } from '../leadInsights'
import { OSM_ATTRIBUTION_TEXT, OSM_COPYRIGHT_URL } from '../../../../../../netlify/functions/_personalization/src/server/businessDiscovery/osmPolicy'

const biz = (id: string, source = 'OPENSTREETMAP') => ({ id, name: `Biz ${id}`, source, category: 'cafe', city: 'Tampa', region: 'FL', websiteStatus: 'unknown', verificationStatus: 'unverified' }) as never

describe('OSM attribution', () => {
  it('the results footer shows the credit with a link to openstreetmap.org/copyright and never claims verification', () => {
    const html = renderToStaticMarkup(<OsmAttribution />)
    expect(html).toContain('© OpenStreetMap contributors (ODbL)')
    expect(html).toContain('href="https://www.openstreetmap.org/copyright"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toMatch(/not verified/i)
    expect(OSM_ATTRIBUTION_TEXT).toBe('© OpenStreetMap contributors (ODbL)')
    expect(OSM_COPYRIGHT_URL).toBe('https://www.openstreetmap.org/copyright')
  })

  it('the CSV keeps its header, columns and row count by default (no attribution unless asked)', () => {
    const lines = leadsToCsv([biz('1'), biz('2')]).trimEnd().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[0].split(',')).toHaveLength(LEAD_CSV_COLUMNS.length)
  })

  it('with attribution on, one blank line and one single-cell credit row follow the data rows', () => {
    const csv = leadsToCsv([biz('1'), biz('2')], { attribution: true })
    const lines = csv.split('\r\n')
    expect(lines.slice(0, 3)).toEqual(leadsToCsv([biz('1'), biz('2')]).split('\r\n').slice(0, 3))
    expect(lines[3]).toBe('')
    expect(lines[4]).toContain('© OpenStreetMap contributors (ODbL)')
    expect(lines[4]).toContain('https://www.openstreetmap.org/copyright')
    expect(lines[4].startsWith('"')).toBe(false) // a single plain cell: no comma in it
  })

  it('no credit row when nothing in the export came from OpenStreetMap', () => {
    expect(leadsToCsv([biz('1', 'CSV_IMPORT')], { attribution: true })).not.toMatch(/OpenStreetMap/)
  })
})
