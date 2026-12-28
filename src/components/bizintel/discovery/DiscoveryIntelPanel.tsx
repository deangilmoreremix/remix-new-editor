'use client'
/**
 * Competitor and market intelligence for a set of Lead Finder results: density, nearest-neighbour distance,
 * a saturation score with its formula, service-radius coverage, a Leaflet map, and downloadable reports.
 * Discovered facts (listings, website content, registry records) are kept apart from estimates; the
 * estimates rest on OpenStreetMap data and say so.
 */
import { lazy, Suspense, useMemo, useState, type CSSProperties } from 'react'
import { centroid, computeCompetitorStats, type GeoPoint } from '../../../lib/bizintel/discovery/competitorStats'
import { buildServiceAreaSvg, svgToPngBlob } from '../../../lib/bizintel/discovery/mapExport'
import {
  businessProfileReport, competitorComparisonReport, geographicOpportunityReport, marketSaturationReport, prospectListReport,
  type ProspectRow, type ReportFile,
} from '../../../lib/bizintel/discovery/reports'
import type { SiteContent } from '../../../lib/bizintel/discovery/siteContent'
import type { RegistryResult } from '../../../lib/bizintel/discovery/registryParsers'

const ServiceAreaMap = lazy(() => import('./ServiceAreaMap'))

export interface IntelBusiness {
  id: string
  name: string
  category?: string
  address?: string
  city?: string
  phone?: string
  email?: string
  website?: string
  rating?: number
  leadScore?: number
  latitude?: number
  longitude?: number
}
export interface DiscoveryIntelPanelProps {
  businesses: IntelBusiness[]
  radiusMiles?: number
  location?: string
  niche?: string
  /** Search centre if known; otherwise the middle of the results is used (and labelled as such). */
  center?: { lat: number; lon: number }
  /** Highlight colour: cyan in OpenHiggsBolt, lime in remix-new-editor. */
  accent?: string
  /** Base path of the bizintel discovery API. */
  apiBase?: string
}

const MILES_TO_KM = 1.609344

function download(file: ReportFile | { filename: string; mime: string; content: Blob | string }) {
  const blob = file.content instanceof Blob ? file.content : new Blob([file.content], { type: `${file.mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = file.filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function DiscoveryIntelPanel({ businesses, radiusMiles = 15, location, niche, center, accent = '#22d3ee', apiBase = '/api/bizintel/discovery' }: DiscoveryIntelPanelProps) {
  const [open, setOpen] = useState(false)
  const [serviceKm, setServiceKm] = useState(3)
  const [profileId, setProfileId] = useState('')
  const [profileState, setProfileState] = useState<{ busy: boolean; note?: string; registry?: RegistryResult | null; content?: SiteContent | null }>({ busy: false })

  const points: GeoPoint[] = useMemo(() => businesses.filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude)).map((b) => ({ id: b.id, name: b.name, lat: b.latitude as number, lon: b.longitude as number })), [businesses])
  const usedCenter = useMemo(() => center ?? centroid(points), [center, points])
  const radiusKm = radiusMiles * MILES_TO_KM
  const stats = useMemo(() => (usedCenter && points.length ? computeCompetitorStats(points, usedCenter, { radiusKm, serviceRadiusKm: serviceKm }) : null), [points, usedCenter, radiusKm, serviceKm])
  const meta = { niche, location }

  const btn: CSSProperties = { background: 'transparent', border: '1px solid rgba(255,255,255,.18)', color: '#f7f9fb', borderRadius: 8, padding: '6px 10px', fontSize: 12, cursor: 'pointer' }
  const accentBtn: CSSProperties = { ...btn, border: `1px solid ${accent}`, color: accent }
  const tag = (t: 'Found' | 'Estimate'): CSSProperties => ({ fontSize: 10, padding: '1px 6px', borderRadius: 999, border: `1px solid ${t === 'Found' ? '#28c98b' : '#f5b84a'}`, color: t === 'Found' ? '#28c98b' : '#f5b84a', marginLeft: 6 })

  if (!points.length) return null

  const rows: ProspectRow[] = businesses.map((b) => ({ name: b.name, category: b.category, address: b.address, city: b.city, phone: b.phone, email: b.email, website: b.website, rating: b.rating, leadScore: b.leadScore, source: 'OpenStreetMap listing' }))
  const compRows = () => businesses.map((b) => {
    const pc = stats?.perCompetitor.find((p) => p.id === b.id)
    return { name: b.name, website: b.website, hasWebsite: !!b.website, phone: b.phone, rating: b.rating, distanceKm: pc?.distanceFromCenterKm, nearestNeighbourKm: pc?.nearestNeighbourKm }
  })
  const svgInput = () => stats && usedCenter ? { center: usedCenter, radiusKm, serviceRadiusKm: serviceKm, competitors: points, pockets: stats.pockets, title: `${niche ?? 'Competitors'}${location ? ` near ${location}` : ''}` } : null

  async function buildProfile() {
    const b = businesses.find((x) => x.id === profileId); if (!b) return
    setProfileState({ busy: true })
    let content: SiteContent | null = null; let registry: RegistryResult | null = null; const notes: string[] = []
    try {
      if (b.website) {
        const r = await fetch('/api/personalization/enrich-business', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ websiteUrl: b.website }) })
        const j = r.ok ? await r.json() : null
        content = j?.results?.[0]?.enrichment?.siteContent ?? null
        if (!content) notes.push('No website content could be read (blocked by robots.txt, unreachable, or nothing recognisable).')
      } else notes.push('No website listed, so no website content.')
    } catch { notes.push('Website content could not be fetched.') }
    try {
      const r = await fetch(`${apiBase}/registry`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: b.name, website: b.website }) })
      registry = r.ok ? await r.json() : null
      if (!r.ok) notes.push('Registry lookup is unavailable (sign-in may be required).')
    } catch { notes.push('Registry lookup failed.') }
    setProfileState({ busy: false, registry, content, note: notes.join(' ') })
    const pc = stats?.perCompetitor.find((p) => p.id === b.id)
    download(businessProfileReport({
      name: b.name, category: b.category, address: [b.address, b.city].filter(Boolean).join(', '), phone: b.phone, email: b.email, website: b.website,
      siteContent: content ?? undefined,
      registry: registry ? { wikidata: registry.wikidata, gleif: registry.gleif, edgar: registry.edgar, matchNote: registry.notes.join('; ') } : undefined,
      inferred: stats ? [
        { label: 'Local competition', value: `${stats.saturation.label} (score ${stats.saturation.score}/100)`, basis: 'Estimate from OpenStreetMap competitor density and spacing' },
        ...(pc?.nearestNeighbourKm != null ? [{ label: 'Nearest competitor', value: `${pc.nearestNeighbourKm} km`, basis: 'OpenStreetMap listings only' }] : []),
      ] : [],
    }))
  }

  return (
    <section aria-label="Competitor and market intelligence" style={{ marginTop: 12, border: '1px solid rgba(255,255,255,.10)', borderRadius: 12, padding: 12, background: '#12171c', color: '#f7f9fb' }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={accentBtn}>{open ? 'Hide' : 'Show'} competitor map and market stats</button>
      {open && stats && usedCenter && (
        <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,.58)' }}>
            Competitor positions are <strong>found</strong> in OpenStreetMap listings. Density, spacing, saturation and coverage are <strong>estimates based on available OpenStreetMap data</strong>, which is incomplete in places.
            {!center && ' The map centre is the middle of the results (the search centre was not available).'}
          </p>
          <Suspense fallback={<div style={{ height: 320, display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,.58)', fontSize: 12 }}>Loading map...</div>}>
            <ServiceAreaMap center={usedCenter} radiusKm={radiusKm} serviceRadiusKm={serviceKm} competitors={points} pockets={stats.pockets} accent={accent} />
          </Suspense>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            Service radius assumed for each competitor
            <select value={serviceKm} onChange={(e) => setServiceKm(Number(e.target.value))} style={{ background: '#0d1116', color: '#f7f9fb', border: '1px solid rgba(255,255,255,.18)', borderRadius: 6, padding: '4px 6px' }}>
              {[1, 3, 5, 10].map((k) => <option key={k} value={k}>{k} km</option>)}
            </select>
          </label>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 8, fontSize: 12 }}>
            <div><dt>Competitors in radius<span style={tag('Found')}>Found</span></dt><dd style={{ margin: 0, fontWeight: 700 }}>{stats.inRadius} of {stats.supplied}</dd></div>
            <div><dt>Density<span style={tag('Estimate')}>Estimate</span></dt><dd style={{ margin: 0, fontWeight: 700 }}>{stats.densityPerKm2} per km2</dd></div>
            <div><dt>Mean nearest-neighbour<span style={tag('Estimate')}>Estimate</span></dt><dd style={{ margin: 0, fontWeight: 700 }}>{stats.meanNearestNeighbourKm == null ? 'n/a' : `${stats.meanNearestNeighbourKm} km`}</dd></div>
            <div><dt>Coverage at {serviceKm} km<span style={tag('Estimate')}>Estimate</span></dt><dd style={{ margin: 0, fontWeight: 700 }}>{Math.round(stats.coverageShare * 100)}%</dd></div>
            <div><dt>Saturation<span style={tag('Estimate')}>Estimate</span></dt><dd style={{ margin: 0, fontWeight: 700, color: accent }}>{stats.saturation.score}/100 ({stats.saturation.label})</dd></div>
          </dl>
          <code style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,.7)', whiteSpace: 'pre-wrap' }}>{stats.saturation.formula}</code>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" style={btn} onClick={() => { const r = prospectListReport(rows, { ...meta, radiusKm }); download(r.markdown) }}>Prospect list (.md)</button>
            <button type="button" style={btn} onClick={() => download(prospectListReport(rows, { ...meta, radiusKm }).csv)}>Prospect list (.csv)</button>
            <button type="button" style={btn} onClick={() => download(competitorComparisonReport(compRows(), meta).markdown)}>Competitor comparison (.md)</button>
            <button type="button" style={btn} onClick={() => download(competitorComparisonReport(compRows(), meta).csv)}>Competitor comparison (.csv)</button>
            <button type="button" style={btn} onClick={() => download(marketSaturationReport(stats, meta))}>Saturation assessment (.md)</button>
            <button type="button" style={btn} onClick={() => download(geographicOpportunityReport(stats, meta))}>Opportunity report (.md)</button>
            <button type="button" style={btn} onClick={() => { const i = svgInput(); if (i) download({ filename: 'service-area-map.svg', mime: 'image/svg+xml', content: buildServiceAreaSvg(i) }) }}>Map (.svg)</button>
            <button type="button" style={btn} onClick={async () => { const i = svgInput(); if (!i) return; const w = 900; const h = 640; download({ filename: 'service-area-map.png', mime: 'image/png', content: await svgToPngBlob(buildServiceAreaSvg({ ...i, width: w, height: h }), w, h) }) }}>Map (.png)</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 12 }}>
            <label htmlFor="bizintel-profile-pick">Business intelligence profile for</label>
            <select id="bizintel-profile-pick" value={profileId} onChange={(e) => setProfileId(e.target.value)} style={{ background: '#0d1116', color: '#f7f9fb', border: '1px solid rgba(255,255,255,.18)', borderRadius: 6, padding: '4px 6px', maxWidth: 220 }}>
              <option value="">Choose a business</option>
              {businesses.slice(0, 50).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <button type="button" style={accentBtn} disabled={!profileId || profileState.busy} onClick={() => void buildProfile()}>{profileState.busy ? 'Reading public pages...' : 'Build profile (.md)'}</button>
            {profileState.note && <span style={{ color: 'rgba(255,255,255,.58)' }}>{profileState.note}</span>}
          </div>
        </div>
      )}
    </section>
  )
}

export default DiscoveryIntelPanel
