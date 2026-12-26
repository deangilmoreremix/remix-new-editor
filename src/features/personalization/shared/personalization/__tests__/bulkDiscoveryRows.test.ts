import { describe, expect, it } from 'vitest'
import { summarizeBusinessPlan } from '../bulkPlans'
import { deriveVideoRoles } from '../roleSuggestions'
import { discoveryRowsToCsv, discoveryToRows, DISCOVERY_ROW_FIELDS } from '../bulkDiscoveryRows'
import { buildFactoryProjects, inferFieldMap } from '../bulkVideoFactory'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { PreviewInputProps } from '../preview/types'

// A small RFC 4180 reader, local to the test so it reads the CSV the way a spreadsheet would (quotes, commas, CRLF).
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false })
const ALPHA: BeamBusinessProfile = {
  name: 'Alpha Tea', phone: { value: '555 0100', source_url: 'https://alpha.test/contact' } as never,
  products: [{ name: 'Green tea', image_url: 'https://alpha.test/g.jpg', source_url: 'https://alpha.test/shop' }, { name: 'Black tea', image_url: 'https://alpha.test/b.jpg', source_url: 'https://alpha.test/shop' }],
  services: [{ name: 'Tea tasting', image_url: 'https://alpha.test/t.jpg', source_url: 'https://alpha.test/tasting' }],
  ctas: [{ text: 'Order online', url: 'https://alpha.test/order', intent: 'purchase', source_url: 'https://alpha.test/' }],
  offers: [{ text: '10% off first order', valid_until: '2999-01-01', source_url: 'https://alpha.test/' }],
  brand: { logo_variants: ['https://alpha.test/logo.png'], primary_color: '#8B272D', accent_color: '#DFBF87', palette: ['#8b272d', '#264638', 'not-a-color'] },
}
const BETA: BeamBusinessProfile = { name: 'Beta Garage', services: [{ name: 'Brake repair', source_url: 'https://beta.test/services' }] }
const plans = [
  summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, ALPHA, roles),
  summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, BETA, roles),
]
const master = {
  videoUrl: 'https://cdn.example.com/master.mp4', posterUrl: null, isImageSource: false, audioUrl: null,
  settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, showEndCard: false },
  brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
} as unknown as PreviewInputProps

describe('discovery -> Bulk Create rows', () => {
  it('one row per business with one value per cell, from that business only', () => {
    const rows = discoveryToRows(plans)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ businessName: 'Alpha Tea', website: 'https://alpha.test', phone: '555 0100', cta: 'Order online', offer: '10% off first order', logoUrl: 'https://alpha.test/logo.png', productUrl: 'https://alpha.test/g.jpg' })
    expect(rows[0].primaryColor.toLowerCase()).toBe('#8b272d')
    expect(rows[0].accentColor).toMatch(/^#[0-9a-f]{6}$/i)
    expect(Object.values(rows[0]).every((v) => !/\s{2,}/.test(v))).toBe(true)
    expect(JSON.stringify(rows[1])).not.toMatch(/Alpha|alpha\.test|8b272d/i)
    expect(rows[1]).toMatchObject({ businessName: 'Beta Garage', logoUrl: '', productUrl: '', primaryColor: '', accentColor: '' })
  })

  it('writes only https photos and #rrggbb colors, and skips nameless entries', () => {
    const odd = { ...plans[0], name: '  ', picks: plans[0].picks } as typeof plans[0]
    const insecure = { ...plans[0], picks: plans[0].picks.map((p) => ({ ...p, url: 'http://alpha.test/x.jpg' })), brand: { ...plans[0].brand, colors: ['red', '#fff', '#112233'] } }
    expect(discoveryToRows([odd])).toEqual([])
    const [row] = discoveryToRows([insecure])
    expect(row.logoUrl).toBe('')
    expect(row.productUrl).toBe('')
    expect(row.primaryColor).toBe('#112233')
    expect(row.accentColor).toBe('')
  })

  it('the CSV header is exactly the video field names, quotes survive, and a formula start is neutralised', () => {
    const rows = discoveryToRows([{ ...plans[0], name: 'Alpha, "Tea"', headline: '=SUM(A1)' }])
    const csv = discoveryRowsToCsv(rows)
    const parsed = parseCsv(csv)
    expect(parsed[0]).toEqual([...DISCOVERY_ROW_FIELDS])
    expect(parsed[1][0]).toBe('Alpha, "Tea"')
    expect(parsed[1][1]).toBe("'=SUM(A1)")
    expect(parsed).toHaveLength(2)
  })

  it('Bulk Create maps every header to itself, with no column unmapped or mis-mapped, and every row is ready to render', () => {
    const parsed = parseCsv(discoveryRowsToCsv(discoveryToRows(plans)))
    const headers = parsed[0]
    const map = inferFieldMap(headers)
    expect(Object.fromEntries(headers.map((h) => [h, map[h]]))).toEqual(Object.fromEntries(headers.map((h) => [h, h])))
    const rows = parsed.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])))
    const built = buildFactoryProjects('m1', master, rows, map)
    expect(built.projects.map((p) => p.ready)).toEqual([true, true])
    expect(built.counts).toEqual({ rows: 2, ready: 2, invalid: 0, duplicates: 0 })
    expect(built.projects[0].inputProps.brand).toMatchObject({ businessName: 'Alpha Tea', logoUrl: 'https://alpha.test/logo.png', productUrl: 'https://alpha.test/g.jpg' })
    expect(built.projects[0].inputProps.settings.brandColors.primary.toLowerCase()).toBe('#8b272d')
    expect(built.projects[1].inputProps.brand.businessName).toBe('Beta Garage')
    expect(built.projects[1].inputProps.brand.productUrl).toBeNull()
  })
})
