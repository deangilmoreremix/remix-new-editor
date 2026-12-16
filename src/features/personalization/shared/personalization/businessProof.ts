/**
 * Real, sourced facts about the business that a video may mention: opening hours and rating.
 * Pure. Returns nothing for anything missing or implausible, so no claim is ever invented or rounded up.
 */
import type { BusinessDiscoveryRecord, ClientProfile } from './types'

type ProofInput = Pick<ClientProfile, 'rating' | 'reviewCount' | 'ratingSource' | 'openingHours' | 'useBusinessProof'>

const SOURCE_LABEL: Record<string, string> = { google_maps: 'Google Maps', csv: 'imported list', osm: 'OpenStreetMap', website: 'their website' }

/** "4.9 ★ · 120 reviews" (or "4.9 ★" when the count is unknown). '' when the rating is missing or out of range. */
export function clientRatingLine(client: Pick<ClientProfile, 'rating' | 'reviewCount'>): string {
  const value = Number(client.rating)
  if (!Number.isFinite(value) || value <= 0 || value > 5) return ''
  const count = Number(client.reviewCount)
  const stars = `${value.toFixed(1)} ★`
  if (!Number.isInteger(count) || count < 1) return stars
  return `${stars} · ${count} ${count === 1 ? 'review' : 'reviews'}`
}

export function ratingSourceLabel(client: Pick<ClientProfile, 'ratingSource'>): string {
  return (client.ratingSource && SOURCE_LABEL[client.ratingSource]) || ''
}

/**
 * Opening hours that are safe to show or put in a video. A search card's "Closed · Opens 8 AM Thu · (813) 555-0100"
 * is a snapshot of right now (and can carry a phone number), not the business's hours, so it is rejected.
 */
export function usableOpeningHours(raw: string | undefined | null): string | undefined {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  if (/^(open|closed|opens|closes|closing|temporarily|permanently|reopens)\b/i.test(text)) return undefined
  if (/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/.test(text)) return undefined
  return text
}

/** Whether the rating/hours may be used in a video (on by default; the user can switch it off). */
export function proofEnabled(client: Pick<ClientProfile, 'useBusinessProof'>): boolean {
  return client.useBusinessProof !== false
}

/** Prompt lines for the facts above, empty when the user turned them off or there is nothing real to say. */
export function businessProofPromptLines(client: ProofInput): string[] {
  if (!proofEnabled(client)) return []
  const lines: string[] = []
  const rating = clientRatingLine(client)
  if (rating) lines.push(`Rating: ${rating}${ratingSourceLabel(client) ? ` (source: ${ratingSourceLabel(client)})` : ''}`)
  const hours = usableOpeningHours(client.openingHours)
  if (hours) lines.push(`Opening hours: ${hours}`)
  return lines
}

/** One-line street address from a finder record (street, city, region, postal code). */
export function businessAddressLine(business: BusinessDiscoveryRecord): string {
  const street = business.address?.trim() || ''
  const rest = [business.city, business.region, business.postalCode].filter(Boolean).join(', ')
  if (!street) return rest
  // Records often carry the city etc. inside `address` already; do not repeat it.
  return rest && !street.toLowerCase().includes((business.city || '').toLowerCase()) ? `${street}, ${rest}` : street
}

