import { useRef, useState } from 'react'
import { Building2, Clock, FileText, Layers, Link2, Loader2, MapPin, Phone, SlidersHorizontal, Star, Tag, Upload, Globe, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import { applyFinderFilters, filtersActive, recordsFromScraperCsv } from './finderEnhancement'
import type { FinderFilters } from './finderEnhancement'
import type { BusinessDiscoveryRecord, ClientProfile } from './types'
import { openStatus } from '../../../../../netlify/functions/_personalization/src/server/businessEnrichment/openingHours'
import { businessAddressLine, clientRatingLine, ratingSourceLabel, usableOpeningHours } from './businessProof'

const chip: CSSProperties = { fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.03em' }
const btn: CSSProperties = { minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,.18)', background: 'transparent', color: 'inherit', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', cursor: 'pointer' }

const SOURCE_LABEL: Record<string, string> = { GOOGLE_MAPS: 'Maps', CSV_IMPORT: 'CSV' }

/** Rating, review count and source badges. Renders nothing for plain OSM records, so existing cards are unchanged. */
export function BusinessEnrichmentDetail({ business }: { business: BusinessDiscoveryRecord }) {
  const extras = (business.sources ?? [business.source]).filter((s) => s === 'GOOGLE_MAPS' || s === 'CSV_IMPORT')
  const hasRating = typeof business.rating === 'number'
  if (!hasRating && extras.length === 0) return null
  return (
    <div data-testid="pz-enrichment-detail" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
      {hasRating && (
        <span style={{ ...chip, opacity: 0.85 }} title="Rating from Google Maps or the imported file">
          <Star size={11} aria-hidden="true" fill="#fbbf24" color="#fbbf24" style={{ verticalAlign: '-1px', marginRight: 3 }} />
          {business.rating!.toFixed(1)}
          {typeof business.reviewCount === 'number' ? ` (${business.reviewCount.toLocaleString()} reviews)` : ''}
        </span>
      )}
      {extras.map((s) => (
        <span key={s} style={{ ...chip, padding: '1px 6px', borderRadius: 999, border: '1px solid rgba(255,255,255,.22)', opacity: 0.85 }} title={s === 'GOOGLE_MAPS' ? 'Details added from Google Maps' : 'Details added from your imported CSV'}>
          {s === 'GOOGLE_MAPS' ? <MapPin size={10} aria-hidden="true" style={{ verticalAlign: '-1px', marginRight: 3 }} /> : <FileText size={10} aria-hidden="true" style={{ verticalAlign: '-1px', marginRight: 3 }} />}
          {SOURCE_LABEL[s]}
        </span>
      ))}
      {business.websiteType === 'directory_listing' && <span style={{ ...chip, opacity: 0.7 }} title="The listed website is a directory page, not the business's own site"><Link2 size={10} aria-hidden="true" style={{ verticalAlign: '-1px', marginRight: 3 }} />Directory link</span>}
    </div>
  )
}

export function EnhancingNote({ enhancing }: { enhancing: boolean }) {
  if (!enhancing) return null
  return <div role="status" aria-live="polite" style={{ fontSize: 10, opacity: 0.7, margin: '6px 0', display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={12} className="animate-spin" aria-hidden="true" />Adding Google Maps details…</div>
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
      <button type="button" data-testid="pz-csv-import" style={btn} onClick={() => inputRef.current?.click()} title="Add businesses from a CSV, such as the output of the local-business-scraper desktop app"><Upload size={12} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 5 }} />Import CSV</button>
      {message && <span role="status" style={{ fontSize: 10, opacity: 0.8 }}>{message}</span>}
    </span>
  )
}

/** Optional result filters (rating, reviews, phone, website, website type). Nothing is filtered until one is set. */
export function FinderFilterBar({ value, onChange, total, shown }: { value: FinderFilters; onChange: (f: FinderFilters) => void; total: number; shown: number }) {
  const active = filtersActive(value)
  const field: CSSProperties = { background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.18)', borderRadius: 6, fontSize: 11, minHeight: 28, padding: '0 6px' }
  return (
    <div data-testid="pz-finder-filters" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '0 0 4px', fontSize: 11 }}>
      <SlidersHorizontal size={14} aria-hidden="true" style={{ opacity: 0.7 }} />
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Star size={12} aria-hidden="true" color="#fbbf24" />Min rating
        <select aria-label="Minimum rating" value={value.minRating ?? 0} onChange={(e) => onChange({ ...value, minRating: Number(e.target.value) || undefined })} style={field}>
          <option value={0}>Any</option><option value={3}>3+</option><option value={4}>4+</option><option value={4.5}>4.5+</option>
        </select>
      </label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>Min reviews
        <select aria-label="Minimum reviews" value={value.minReviews ?? 0} onChange={(e) => onChange({ ...value, minReviews: Number(e.target.value) || undefined })} style={field}>
          <option value={0}>Any</option><option value={10}>10+</option><option value={50}>50+</option><option value={100}>100+</option>
        </select>
      </label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!value.requirePhone} onChange={(e) => onChange({ ...value, requirePhone: e.target.checked || undefined })} />Has phone</label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!value.requireWebsite} onChange={(e) => onChange({ ...value, requireWebsite: e.target.checked || undefined })} />Has website</label>
      <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>Website
        <select aria-label="Website type" value={value.websiteType ?? 'any'} onChange={(e) => onChange({ ...value, websiteType: e.target.value as FinderFilters['websiteType'] })} style={field}>
          <option value="any">Any</option><option value="legit_website">Own website</option><option value="social_media">Social page only</option><option value="directory_listing">Directory link</option><option value="no_website">None</option>
        </select>
      </label>
      {active && (
        <>
          <span style={{ opacity: 0.7 }}>{shown} of {total} shown</span>
          <button type="button" style={{ ...btn, minHeight: 28 }} onClick={() => onChange({})}><X size={12} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />Clear filters</button>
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
  const row: CSSProperties = { display: 'flex', gap: 8, fontSize: 11, lineHeight: 1.5, alignItems: 'flex-start' }
  const label: CSSProperties = { width: 92, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, opacity: 0.75, textTransform: 'uppercase', fontSize: 9, fontWeight: 700, paddingTop: 2 }
  const ico = (Icon: typeof Tag, color = '#d9ff00') => <Icon size={13} aria-hidden="true" color={color} />
  return (
    <div data-testid="pz-business-details" style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '8px 0', padding: 10, border: '1px solid rgba(255,255,255,.14)', borderRadius: 8 }}>
      <div data-testid="pz-details-header" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6, marginBottom: 2, borderBottom: '1px solid rgba(255,255,255,.1)', fontSize: 12, fontWeight: 700 }}>
        <Building2 size={15} aria-hidden="true" color="#d9ff00" />
        <span>{business.name}</span>
      </div>
      {business.category && <div style={row}><span style={label}>{ico(Tag)}Category</span><span>{business.category}</span></div>}
      {address && (
        <div style={row}>
          <span style={label}>{ico(MapPin)}Address</span>
          <span>
            {address}
            {business.placeUrl && <> · <a href={business.placeUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>Open in Maps</a></>}
          </span>
        </div>
      )}
      {(client?.phone || business.phone) && <div style={row}><span style={label}>{ico(Phone)}Phone</span><span>{client?.phone || business.phone}</span></div>}
      {website && (
        <div style={row}>
          <span style={label}>{ico(Globe)}Website</span>
          <span>{website}{business.websiteType ? ` · ${WEBSITE_TYPE_LABEL[business.websiteType]}` : ''}</span>
        </div>
      )}
      {hours && (
        <div style={row}>
          <span style={label}>{ico(Clock, status.state === 'open' ? '#22c55e' : '#d9ff00')}Hours</span>
          <span>
            {status.state === 'open' ? <strong>Open now · </strong> : status.state === 'closed' ? <strong>Closed now · </strong> : null}
            {hours}
          </span>
        </div>
      )}
      {rating && <div style={row}><span style={label}>{ico(Star, '#fbbf24')}Rating</span><span>{rating}{ratingFrom ? ` · from ${ratingFrom}` : ''}</span></div>}
      <div style={row}><span style={label}>{ico(Layers)}Found via</span><span>{sources.join(' + ')}</span></div>
    </div>
  )
}
