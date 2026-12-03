import { useRef, useState } from 'react'
import { Building2, Clock, FileText, Layers, Link2, Loader2, MapPin, Phone, SlidersHorizontal, Star, Tag, Upload, Globe, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import { applyFinderFilters, filtersActive, recordsFromScraperCsv } from './finderEnhancement'
import type { FinderFilters } from './finderEnhancement'
import type { BusinessDiscoveryRecord, ClientProfile } from './types'
import { openStatus } from '../../../../../netlify/functions/_personalization/src/server/businessEnrichment/openingHours'
import { businessAddressLine, clientRatingLine, ratingSourceLabel, usableOpeningHours } from './businessProof'
import { FP, tint } from './finderPalette'

const chip: CSSProperties = { fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.03em' }
const btn: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, whiteSpace: 'nowrap', minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,.18)', background: 'transparent', color: 'inherit', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', cursor: 'pointer' }

const SOURCE_LABEL: Record<string, string> = { GOOGLE_MAPS: 'Maps', CSV_IMPORT: 'CSV' }

/** A small rounded pill with a tinted background, used for ratings, sources and tags. */
const pill = (color: string): CSSProperties => ({
  ...chip, display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 8px', borderRadius: 999,
  color, background: tint(color, 0.12), border: `1px solid ${tint(color, 0.35)}`,
})
const SOURCE_COLOR: Record<string, string> = { GOOGLE_MAPS: FP.maps, CSV_IMPORT: FP.csv, OPENSTREETMAP: FP.osm }

/** Rating, review count and source badges. Renders nothing for plain OSM records, so existing cards are unchanged. */
export function BusinessEnrichmentDetail({ business }: { business: BusinessDiscoveryRecord }) {
  const extras = (business.sources ?? [business.source]).filter((s) => s === 'GOOGLE_MAPS' || s === 'CSV_IMPORT')
  const hasRating = typeof business.rating === 'number'
  if (!hasRating && extras.length === 0) return null
  return (
    <div data-testid="pz-enrichment-detail" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
      {hasRating && (
        <span style={pill(FP.rating)} title="Rating from Google Maps or the imported file">
          <Star size={11} aria-hidden="true" fill={FP.rating} color={FP.rating} />
          {business.rating!.toFixed(1)}
          {typeof business.reviewCount === 'number' ? ` (${business.reviewCount.toLocaleString()} reviews)` : ''}
        </span>
      )}
      {extras.map((s) => (
        <span key={s} style={pill(SOURCE_COLOR[s])} title={s === 'GOOGLE_MAPS' ? 'Details added from Google Maps' : 'Details added from your imported CSV'}>
          {s === 'GOOGLE_MAPS' ? <MapPin size={10} aria-hidden="true" /> : <FileText size={10} aria-hidden="true" />}
          {SOURCE_LABEL[s]}
        </span>
      ))}
      {business.websiteType === 'directory_listing' && <span style={pill(FP.neutral)} title="The listed website is a directory page, not the business's own site"><Link2 size={10} aria-hidden="true" />Directory link</span>}
      {business.websiteType === 'social_media' && <span style={pill(FP.social)} title="Only a social page is listed"><Link2 size={10} aria-hidden="true" />Social only</span>}
    </div>
  )
}

export function EnhancingNote({ enhancing }: { enhancing: boolean }) {
  if (!enhancing) return null
  return <div role="status" aria-live="polite" style={{ ...pill(FP.maps), margin: '6px 0', textTransform: 'none', fontSize: 11 }}><Loader2 size={12} className="animate-spin" aria-hidden="true" />Adding Google Maps details…</div>
}

/** Imports a CSV (for example from local-business-scraper) and merges it into the current results. */
export function CsvImportButton({ onImport, category }: { onImport: (records: BusinessDiscoveryRecord[]) => number; category?: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)
  const onFile = async (file: File | undefined) => {
    if (!file) return
    setMessage(null)
    if (file.size > 5 * 1024 * 1024) { setMessage('That file is too large (5 MB max).'); return }
    const text = await file.text().catch(() => '')
    const { records, skipped, error } = recordsFromScraperCsv(text, category)
    if (error) { setMessage(error); return }
    const n = onImport(records)
    setMessage(`Imported ${n} business${n === 1 ? '' : 'es'}${skipped ? ` (${skipped} skipped)` : ''}.`)
    if (inputRef.current) inputRef.current.value = ''
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <input ref={inputRef} type="file" accept=".csv,text/csv" data-testid="pz-csv-import-input" style={{ display: 'none' }} onChange={(e) => { void onFile(e.target.files?.[0]) }} />
      <button type="button" data-testid="pz-csv-import" style={{ ...btn, color: FP.category, background: tint(FP.category, 0.1), border: `1px solid ${tint(FP.category, 0.45)}` }} onClick={() => inputRef.current?.click()} title="Add businesses from a CSV, such as the output of the local-business-scraper desktop app"><Upload size={12} aria-hidden="true" />Import CSV</button>
      {message && <span role="status" style={{ fontSize: 10, opacity: 0.8 }}>{message}</span>}
    </span>
  )
}

/** Optional result filters (rating, reviews, phone, website, website type). Nothing is filtered until one is set. */
export function FinderFilterBar({ value, onChange, total, shown }: { value: FinderFilters; onChange: (f: FinderFilters) => void; total: number; shown: number }) {
  const active = filtersActive(value)
  const field: CSSProperties = { background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.18)', borderRadius: 6, fontSize: 11, minHeight: 28, padding: '0 6px' }
  return (
    <div data-testid="pz-finder-filters" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '0 0 4px', padding: '6px 10px', fontSize: 11, borderRadius: 10, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)' }}>
      <SlidersHorizontal size={14} aria-hidden="true" color={FP.category} />
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Star size={12} aria-hidden="true" color={FP.rating} fill={FP.rating} />Min rating
        <select aria-label="Minimum rating" value={value.minRating ?? 0} onChange={(e) => onChange({ ...value, minRating: Number(e.target.value) || undefined })} style={field}>
          <option value={0}>Any</option><option value={3}>3+</option><option value={4}>4+</option><option value={4.5}>4.5+</option>
        </select>
      </label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Layers size={12} aria-hidden="true" color={FP.found} />Min reviews
        <select aria-label="Minimum reviews" value={value.minReviews ?? 0} onChange={(e) => onChange({ ...value, minReviews: Number(e.target.value) || undefined })} style={field}>
          <option value={0}>Any</option><option value={10}>10+</option><option value={50}>50+</option><option value={100}>100+</option>
        </select>
      </label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!value.requirePhone} onChange={(e) => onChange({ ...value, requirePhone: e.target.checked || undefined })} /><Phone size={12} aria-hidden="true" color={FP.phone} />Has phone</label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!value.requireWebsite} onChange={(e) => onChange({ ...value, requireWebsite: e.target.checked || undefined })} /><Globe size={12} aria-hidden="true" color={FP.website} />Has website</label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Link2 size={12} aria-hidden="true" color={FP.website} />Website
        <select aria-label="Website type" value={value.websiteType ?? 'any'} onChange={(e) => onChange({ ...value, websiteType: e.target.value as FinderFilters['websiteType'] })} style={field}>
          <option value="any">Any</option><option value="legit_website">Own website</option><option value="social_media">Social page only</option><option value="directory_listing">Directory link</option><option value="no_website">None</option>
        </select>
      </label>
      {active && (
        <>
          <span style={{ opacity: 0.7 }}>{shown} of {total} shown</span>
          <button type="button" style={{ ...btn, minHeight: 28, color: FP.hours, border: `1px solid ${tint(FP.hours, 0.4)}` }} onClick={() => onChange({})}><X size={12} aria-hidden="true" />Clear filters</button>
        </>
      )}
    </div>
  )
}

export { applyFinderFilters }

const WEBSITE_TYPE_LABEL: Record<NonNullable<BusinessDiscoveryRecord['websiteType']>, string> = {
  legit_website: 'Own website',
  social_media: 'Social page only',
  directory_listing: 'Directory link',
  no_website: 'No website listed',
}

/**
 * Everything the finder knows about the selected business, in one place: category, address (with a Maps link), phone,
 * website and its type, live open/closed with hours, rating and reviews, and where each came from. Read-only and
 * honest: a row appears only when the value exists.
 */
export function BusinessDetailsCard({ business, client }: { business: BusinessDiscoveryRecord; client?: Partial<ClientProfile> }) {
  const address = client?.address || businessAddressLine(business)
  const hours = usableOpeningHours(client?.openingHours || business.openingHours)
  const status = hours ? openStatus(hours, business.region) : { state: 'unknown' as const }
  const rating = clientRatingLine({ rating: client?.rating ?? (business.rating != null ? String(business.rating) : undefined), reviewCount: client?.reviewCount ?? (business.reviewCount != null ? String(business.reviewCount) : undefined) })
  const ratingFrom = ratingSourceLabel({ ratingSource: client?.ratingSource })
  const website = client?.website || business.website
  const sources = (business.sources ?? [business.source]).map((s) => (s === 'GOOGLE_MAPS' ? 'Google Maps' : s === 'CSV_IMPORT' ? 'Imported CSV' : 'OpenStreetMap'))
  const row: CSSProperties = { display: 'flex', gap: 8, fontSize: 11, lineHeight: 1.5, alignItems: 'center' }
  const label: CSSProperties = { width: 100, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 7, opacity: 0.85, textTransform: 'uppercase', fontSize: 9, fontWeight: 700, letterSpacing: '.03em' }
  /** A 22px rounded chip with the icon in its color on a tinted background. */
  const ico = (Icon: typeof Tag, color: string) => (
    <span style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 7, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: tint(color, 0.14), border: `1px solid ${tint(color, 0.3)}` }}>
      <Icon size={13} aria-hidden="true" color={color} />
    </span>
  )
  return (
    <div data-testid="pz-business-details" style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '8px 0', padding: 0, border: `1px solid ${tint(FP.lime, 0.28)}`, borderRadius: 10, overflow: 'hidden', background: 'rgba(255,255,255,.02)' }}>
      <div data-testid="pz-details-header" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: `linear-gradient(90deg, ${tint(FP.lime, 0.2)}, ${tint(FP.lime, 0.02)})`, fontSize: 12, fontWeight: 700, flexWrap: 'wrap' }}>
        <Building2 size={15} aria-hidden="true" color={FP.lime} />
        <span style={{ flex: 1, minWidth: 120 }}>{business.name}</span>
        {rating && <span style={pill(FP.rating)}><Star size={10} aria-hidden="true" fill={FP.rating} color={FP.rating} />{rating.replace(' ★', '')}</span>}
        {business.sources?.length || business.source ? (business.sources ?? [business.source]).map((src) => (
          <span key={src} style={pill(SOURCE_COLOR[src] ?? FP.osm)}>{src === 'GOOGLE_MAPS' ? 'Maps' : src === 'CSV_IMPORT' ? 'CSV' : 'OSM'}</span>
        )) : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '2px 10px 10px' }}>
      {business.category && <div style={row}><span style={label}>{ico(Tag, FP.category)}Category</span><span>{business.category}</span></div>}
      {address && (
        <div style={row}>
          <span style={label}>{ico(MapPin, FP.address)}Address</span>
          <span>
            {address}
            {business.placeUrl && <> · <a href={business.placeUrl} target="_blank" rel="noopener noreferrer" style={{ color: FP.address, textDecoration: 'underline' }}>Open in Maps</a></>}
          </span>
        </div>
      )}
      {(client?.phone || business.phone) && <div style={row}><span style={label}>{ico(Phone, FP.phone)}Phone</span><span>{client?.phone || business.phone}</span></div>}
      {website && (
        <div style={row}>
          <span style={label}>{ico(Globe, FP.website)}Website</span>
          <span>{website}{business.websiteType ? ` · ${WEBSITE_TYPE_LABEL[business.websiteType]}` : ''}</span>
        </div>
      )}
      {hours && (
        <div style={row}>
          <span style={label}>{ico(Clock, status.state === 'open' ? FP.open : FP.hours)}Hours</span>
          <span>
            {status.state === 'open' ? <strong style={{ color: FP.open }}>Open now · </strong> : status.state === 'closed' ? <strong style={{ color: FP.hours }}>Closed now · </strong> : null}
            {hours}
          </span>
        </div>
      )}
      {rating && <div style={row}><span style={label}>{ico(Star, FP.rating)}Rating</span><span>{rating}{ratingFrom ? ` · from ${ratingFrom}` : ''}</span></div>}
      <div style={row}><span style={label}>{ico(Layers, FP.found)}Found via</span><span>{sources.join(' + ')}</span></div>
      </div>
    </div>
  )
}
