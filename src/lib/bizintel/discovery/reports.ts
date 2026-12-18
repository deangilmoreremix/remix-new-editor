/**
 * Exportable Markdown / CSV report generators. Pure: data in, text out. Each report separates what was
 * DISCOVERED (read from a listing, a website or a registry, with its source) from what is ESTIMATED or
 * INFERRED (statistics, scores). No prospect is contacted to build any of this.
 */
import type { CompetitorStats } from './competitorStats'
import type { SiteContent } from './siteContent'
import type { EdgarCompany, GleifRecord, WikidataEntity } from './registryParsers'

export interface ReportFile { filename: string; mime: string; content: string }

export interface ProspectRow {
  name: string
  category?: string
  address?: string
  city?: string
  phone?: string
  email?: string
  website?: string
  rating?: number
  leadScore?: number
  distanceKm?: number
  source?: string
}

const today = () => new Date().toISOString().slice(0, 10)
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'report'

/** A CSV cell: quoted when needed, and neutralised against spreadsheet formula injection (=, @, and +/- unless a plain number or phone). */
export function csvCell(v: unknown): string {
  let t = v == null ? '' : String(v)
  if (/^[=@\t\r]/.test(t) || (/^[+-]/.test(t) && !/^[+-]?[\d\s().-]+$/.test(t))) t = `'${t}`
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}
export const toCsv = (header: string[], rows: unknown[][]): string => [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

const md = (v: unknown): string => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
const mdTable = (header: string[], rows: unknown[][]): string =>
  rows.length ? [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map((c) => md(c) || '-').join(' | ')} |`)].join('\n') : '_None._'
const pct = (n: number) => `${Math.round(n * 100)}%`

const EST_NOTE = '> Statistics and scores below are **estimates based on available OpenStreetMap data**. OpenStreetMap is volunteer-mapped and incomplete in places; treat them as a starting point, not a measurement.'

export function prospectListReport(rows: ProspectRow[], meta: { niche?: string; location?: string; radiusKm?: number } = {}): { markdown: ReportFile; csv: ReportFile } {
  const title = `Local prospect list${meta.niche ? `: ${meta.niche}` : ''}${meta.location ? ` near ${meta.location}` : ''}`
  const header = ['Name', 'Category', 'Address', 'City', 'Phone', 'Email', 'Website', 'Rating', 'Lead score', 'Distance (km)', 'Source']
  const cells = rows.map((r) => [r.name, r.category, r.address, r.city, r.phone, r.email, r.website, r.rating, r.leadScore, r.distanceKm, r.source])
  const markdown = [
    `# ${title}`, `Generated ${today()} - ${rows.length} businesses`, '',
    '> Listing fields (name, address, phone, website) are **discovered** from public map listings. Lead score is an **estimate**. No business was contacted.', '',
    mdTable(header, cells), '',
  ].join('\n')
  const base = `prospects-${slug(`${meta.niche ?? ''} ${meta.location ?? ''}`)}-${today()}`
  return { markdown: { filename: `${base}.md`, mime: 'text/markdown', content: markdown }, csv: { filename: `${base}.csv`, mime: 'text/csv', content: toCsv(header, cells) } }
}

export interface CompetitorRow extends ProspectRow { nearestNeighbourKm?: number | null; hasWebsite?: boolean; hasVideo?: boolean | 'unknown'; offers?: number; services?: number }

export function competitorComparisonReport(rows: CompetitorRow[], meta: { niche?: string; location?: string } = {}): { markdown: ReportFile; csv: ReportFile } {
  const header = ['Name', 'Distance from centre (km)', 'Nearest competitor (km)', 'Website', 'Phone', 'Rating', 'Promo video on site', 'Services/products found', 'Offers found']
  const cells = rows.map((r) => [r.name, r.distanceKm, r.nearestNeighbourKm, r.website ?? (r.hasWebsite === false ? 'none listed' : ''), r.phone, r.rating, r.hasVideo === undefined ? '' : r.hasVideo === 'unknown' ? 'not checked' : r.hasVideo ? 'yes' : 'none found', r.services, r.offers])
  const withSite = rows.filter((r) => r.website).length
  const markdown = [
    `# Competitor comparison${meta.niche ? `: ${meta.niche}` : ''}${meta.location ? ` near ${meta.location}` : ''}`, `Generated ${today()}`, '',
    '## Discovered', mdTable(header, cells), '',
    '## Summary (computed from the table)', `- ${rows.length} competitors compared; ${withSite} list a website (${rows.length ? pct(withSite / rows.length) : '0%'}).`,
    '- "none found" means none was seen on the pages we read, not that none exists.', '',
  ].join('\n')
  const base = `competitors-${slug(`${meta.niche ?? ''} ${meta.location ?? ''}`)}-${today()}`
  return { markdown: { filename: `${base}.md`, mime: 'text/markdown', content: markdown }, csv: { filename: `${base}.csv`, mime: 'text/csv', content: toCsv(header, cells) } }
}

export interface BusinessProfileInput {
  name: string
  category?: string
  address?: string
  phone?: string
  email?: string
  website?: string
  siteContent?: SiteContent
  siteSignals?: { contactForm?: boolean; booking?: string; video?: boolean; ratingValue?: number; ratingCount?: number }
  registry?: { wikidata?: WikidataEntity | null; gleif?: GleifRecord | null; edgar?: EdgarCompany | null; matchNote?: string }
  inferred?: Array<{ label: string; value: string; basis: string }>
}

export function businessProfileReport(p: BusinessProfileInput): ReportFile {
  const c = p.siteContent
  const list = (items: Array<{ text: string; sourceUrl: string }> | undefined, max = 8) => (items?.length ? items.slice(0, max).map((i) => `- ${md(i.text)} _(source: ${i.sourceUrl})_`).join('\n') : '_Nothing found on the pages read._')
  const lines: string[] = [
    `# Business intelligence profile: ${p.name}`, `Generated ${today()}`, '',
    '## Discovered facts', '_Read from the listing, the business\'s own website, or a public registry. Each carries its source._', '',
    mdTable(['Field', 'Value'], [['Category', p.category], ['Address', p.address], ['Phone', p.phone], ['Email', p.email], ['Website', p.website]]), '',
  ]
  if (p.siteSignals) {
    const s = p.siteSignals
    lines.push('### Website observations', `- Contact form: ${s.contactForm ? 'found' : 'not found on pages read'}`, `- Online booking: ${s.booking ? `found (${s.booking})` : 'not found on pages read'}`, `- Video: ${s.video ? 'found' : 'not found on pages read'}`, ...(s.ratingValue ? [`- Rating published by the business: ${s.ratingValue} (${s.ratingCount ?? '?'} reviews)`] : []), '')
  }
  if (c) {
    lines.push(
      '### Offers and promotions', list(c.offers), '',
      '### Products, services and prices', c.products.length ? mdTable(['Name', 'Price (as published)', 'Kind', 'Source'], c.products.slice(0, 20).map((x) => [x.name, x.price, x.kind, x.sourceUrl])) : '_Nothing found on the pages read._', '',
      '### Headlines', list(c.headlines, 6), '', '### Calls to action', list(c.ctas, 8), '',
      '### Testimonials', c.testimonials.length ? c.testimonials.slice(0, 5).map((t) => `- "${md(t.text)}"${t.author ? ` - ${md(t.author)}` : ''} _(source: ${t.sourceUrl})_`).join('\n') : '_None found on the pages read._', '',
      '### FAQs', c.faqs.length ? c.faqs.slice(0, 8).map((f) => `- **${md(f.question)}** ${md(f.answer).slice(0, 200)}`).join('\n') : '_None found on the pages read._', '',
      '### Blog and feeds', c.feedLinks.length ? c.feedLinks.map((f) => `- Feed: ${f.href}`).join('\n') : '_No feed link found._', c.blogLinks.length ? c.blogLinks.slice(0, 8).map((b) => `- ${md(b.text)}: ${b.href}`).join('\n') : '', '',
    )
  }
  if (p.registry && (p.registry.wikidata || p.registry.gleif || p.registry.edgar)) {
    const { wikidata: w, gleif: g, edgar: e } = p.registry
    lines.push('### Registry records', '_Only companies covered by these registries appear here. A match is accepted only when the registry name closely matches._', '')
    if (w) lines.push(`- Wikidata ${w.qid}: ${md(w.label)}${w.description ? ` - ${md(w.description)}` : ''}${w.inception ? `; founded ${w.inception}` : ''}${w.employees ? `; ${w.employees} employees` : ''} (${w.url})`)
    if (g) lines.push(`- GLEIF LEI ${g.lei}: ${md(g.legalName)}; status ${md(g.status)}; ${md(g.legalAddress)} (${g.url})`)
    if (e) lines.push(`- SEC EDGAR CIK ${e.cik}: ${md(e.name)}${e.sicDescription ? `; ${md(e.sicDescription)}` : ''}${e.tickers.length ? `; ${e.tickers.join(', ')}` : ''} (${e.url})`)
    lines.push('')
  } else if (p.registry?.matchNote) lines.push('### Registry records', `_${md(p.registry.matchNote)}_`, '')
  lines.push('## Inferred or estimated', '_Judgements derived from the facts above. Treat as hypotheses to check._', '', p.inferred?.length ? mdTable(['Item', 'Value', 'Basis'], p.inferred.map((i) => [i.label, i.value, i.basis])) : '_None._', '')
  return { filename: `profile-${slug(p.name)}-${today()}.md`, mime: 'text/markdown', content: lines.join('\n') }
}

const statsTable = (s: CompetitorStats) => mdTable(['Measure', 'Value', 'Type'], [
  ['Competitors with coordinates', `${s.considered} of ${s.supplied}`, 'discovered'],
  ['Competitors inside the study radius', s.inRadius, 'discovered'],
  ['Study area', `${s.studyAreaKm2} km2 (radius ${s.radiusKm} km)`, 'computed'],
  ['Density', `${s.densityPerKm2} per km2`, 'estimate'],
  ['Mean nearest-neighbour distance', s.meanNearestNeighbourKm == null ? 'n/a (fewer than 2)' : `${s.meanNearestNeighbourKm} km`, 'estimate'],
  ['Clark-Evans ratio', s.clarkEvansRatio ?? 'n/a', 'estimate'],
  [`Coverage within ${s.serviceRadiusKm} km of a competitor`, pct(s.coverageShare), 'estimate'],
])

export function marketSaturationReport(s: CompetitorStats, meta: { niche?: string; location?: string } = {}): ReportFile {
  const sat = s.saturation
  const content = [
    `# Market saturation assessment${meta.niche ? `: ${meta.niche}` : ''}${meta.location ? ` near ${meta.location}` : ''}`, `Generated ${today()}`, '', EST_NOTE, '',
    `## Result: ${sat.label.toUpperCase()} saturation (score ${sat.score} / 100)`, '', '### How the score is built', '```', sat.formula, '```',
    `- D (density component) compares the density with a reference of ${sat.refDensityPerKm2} competitors per km2, an assumption that varies by trade and town.`,
    '- C (cluster component) rises when competitors sit closer together than random placement would (Clark-Evans R below 1).', '',
    '### Measures', statsTable(s), '', `_${s.caveat}_`, '',
  ].join('\n')
  return { filename: `saturation-${slug(meta.location ?? 'area')}-${today()}.md`, mime: 'text/markdown', content }
}

export function geographicOpportunityReport(s: CompetitorStats, meta: { niche?: string; location?: string } = {}): ReportFile {
  const content = [
    `# Geographic opportunity report${meta.niche ? `: ${meta.niche}` : ''}${meta.location ? ` near ${meta.location}` : ''}`, `Generated ${today()}`, '', EST_NOTE, '',
    `## Coverage`, `- ${pct(s.coverageShare)} of the study area is within ${s.serviceRadiusKm} km of at least one known competitor; ${pct(s.uncoveredShare)} is not (estimate).`, '',
    '## Candidate pockets with no competitor nearby (estimates)', '_Sampled points far from every known competitor. They may be farmland, water or empty land: check demand before acting._', '',
    mdTable(['#', 'Latitude', 'Longitude', 'Nearest known competitor (km)'], s.pockets.map((p, i) => [i + 1, p.lat, p.lon, p.nearestCompetitorKm])), '',
    '## Underlying measures', statsTable(s), '', `_${s.caveat}_`, '',
  ].join('\n')
  return { filename: `opportunity-${slug(meta.location ?? 'area')}-${today()}.md`, mime: 'text/markdown', content }
}
