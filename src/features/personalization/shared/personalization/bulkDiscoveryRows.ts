/**
 * Discovery -> Bulk Create. The "Download plans (CSV)" file is a planning report: its headers are plain words and several cells hold lists, so
 * Bulk Create's header guesser maps some of them to the wrong video field. This turns the same `BusinessPlanSummary` list into rows whose
 * headers are EXACTLY the video field names (businessName, headline, offer, cta, phone, website, logoUrl, productUrl, serviceUrl,
 * primaryColor, accentColor), one value per cell, so the mapping is the identity and every row is ready to render.
 *
 * Only what the business's own profile gave is written: a photo is the business's own public https photo, a color is a #rrggbb found on its
 * site, text is its own words. A field the profile lacks is left empty (the master keeps its own value); nothing is invented, guessed or generated.
 * Pure: no network, no paid call.
 */
import type { BusinessPlanSummary } from './bulkPlans'

export const DISCOVERY_ROW_FIELDS = ['businessName', 'headline', 'offer', 'cta', 'phone', 'website', 'logoUrl', 'productUrl', 'serviceUrl', 'primaryColor', 'accentColor'] as const
export type DiscoveryRowField = typeof DISCOVERY_ROW_FIELDS[number]
export type DiscoveryRow = Record<DiscoveryRowField, string>

const HEX = /^#[0-9a-f]{6}$/i
const HTTPS = /^https:\/\/[^\s]+$/i
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const photo = (v: unknown) => { const t = text(v); return HTTPS.test(t) ? t : '' }

/** One row per business that has a name. Businesses with nothing to say still get a row (the master's text stays), so the person sees every business. */
export function discoveryToRows(plans: readonly BusinessPlanSummary[]): DiscoveryRow[] {
  const rows: DiscoveryRow[] = []
  for (const p of plans) {
    const businessName = text(p.name)
    if (!businessName) continue
    const colors = (p.brand?.colors ?? []).map(text).filter((c) => HEX.test(c))
    const pick = (role: 'logo' | 'product' | 'service') => photo(p.picks.find((x) => x.role === role)?.url)
    rows.push({
      businessName,
      headline: text(p.headline),
      offer: text(p.offer),
      cta: text(p.cta),
      phone: text(p.phone),
      website: text(p.website),
      logoUrl: pick('logo'),
      productUrl: pick('product'),
      serviceUrl: pick('service'),
      primaryColor: colors[0] ?? '',
      accentColor: colors[1] ?? '',
    })
  }
  return rows
}

const cell = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** The same rows as a CSV whose header row is the field names. Cells that start with = + - @ are prefixed so a spreadsheet never runs them as a formula. */
export function discoveryRowsToCsv(rows: readonly DiscoveryRow[]): string {
  const safe = (v: string) => (/^[=+\-@]/.test(v) && !HTTPS.test(v) && !HEX.test(v) && !/^\+?[\d\s().-]{6,}$/.test(v) ? `'${v}` : v)
  return [DISCOVERY_ROW_FIELDS.join(','), ...rows.map((r) => DISCOVERY_ROW_FIELDS.map((f) => cell(safe(r[f]))).join(','))].join('\r\n') + '\r\n'
}
