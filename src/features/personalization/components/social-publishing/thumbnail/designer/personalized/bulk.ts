/**
 * Bulk thumbnails from a contact list (pasted or uploaded .csv / .tsv): reading the table, matching its columns to the
 * thumbnail fields, building each contact's values and the CSV manifest of what was made.
 *
 * Pure functions only (no DOM), so they can be tested. Nothing is invented: a blank cell stays blank, and a picture link that
 * is not https, data or blob is ignored with a warning rather than fetched. Each contact gets its own values; the only things
 * carried over from the open design are campaign-level wording (headline, subtitle, offer, call to action), the presenter, the
 * sender's own font and the branding choice (their brand, my brand or both, with the sender's logo and colours), never another contact's logo or website picture.
 */
import { TOKEN_DEFS } from '../../../../../../../components/personalize/tokenSchema.js'
import { fixPersonName, fixBusinessName } from '../../../../../../../lib/nameCase.js'
import { domainOf, pickWording, safeImageUrl, toThumbData, type ThumbData } from './data'
import { applyBranding } from './branding'

export const MAX_BULK_ROWS = 2000
const MAX_CELL = 8192

export type BulkFieldId =
  | 'name' | 'firstName' | 'lastName' | 'business' | 'website' | 'logo' | 'screenshot' | 'product' | 'service' | 'contactPhoto'
  | 'brandColor' | 'headline' | 'subtitle' | 'offer' | 'cta' | 'landing' | 'industry' | 'location'

export interface BulkField { id: BulkFieldId; label: string; aliases: string[]; picture?: boolean }

export const BULK_FIELDS: BulkField[] = [
  { id: 'name', label: 'Contact name', aliases: ['name', 'full_name', 'fullname', 'contact', 'contact_name', 'prospect', 'prospect_name'] },
  { id: 'firstName', label: 'First name', aliases: ['first_name', 'firstname', 'first', 'given_name'] },
  { id: 'lastName', label: 'Last name', aliases: ['last_name', 'lastname', 'last', 'surname', 'family_name'] },
  { id: 'business', label: 'Business name', aliases: ['business', 'business_name', 'company', 'company_name', 'organization', 'organisation'] },
  { id: 'website', label: 'Website', aliases: ['website', 'url', 'site', 'domain', 'web', 'website_url'] },
  { id: 'logo', label: 'Logo (picture link)', aliases: ['logo', 'logo_url', 'logourl', 'business_logo'], picture: true },
  { id: 'screenshot', label: 'Website screenshot (picture link)', aliases: ['screenshot', 'website_screenshot', 'screenshot_url', 'site_image'], picture: true },
  { id: 'product', label: 'Product picture (link)', aliases: ['product', 'product_image', 'product_url', 'product_photo'], picture: true },
  { id: 'service', label: 'Service picture (link)', aliases: ['service', 'service_image', 'service_url', 'service_photo'], picture: true },
  { id: 'contactPhoto', label: 'Contact photo (link)', aliases: ['photo', 'avatar', 'avatar_url', 'contact_photo', 'profile_image'], picture: true },
  { id: 'brandColor', label: 'Brand colour', aliases: ['brand_color', 'brand_colour', 'color', 'colour', 'primary_color', 'primary_colour'] },
  { id: 'headline', label: 'Headline', aliases: ['headline', 'title', 'heading'] },
  { id: 'subtitle', label: 'Subtitle', aliases: ['subtitle', 'subheadline', 'tagline', 'description'] },
  { id: 'offer', label: 'Offer', aliases: ['offer', 'promotion', 'promo', 'discount'] },
  { id: 'cta', label: 'Call to action', aliases: ['cta', 'cta_text', 'call_to_action', 'button', 'button_text'] },
  { id: 'landing', label: 'Landing page link', aliases: ['landing', 'landing_url', 'landing_page', 'video_url', 'video', 'page', 'link', 'page_url'] },
  { id: 'industry', label: 'Industry', aliases: ['industry', 'category', 'sector'] },
  { id: 'location', label: 'Location', aliases: ['location', 'city', 'town', 'region'] },
]

/** Fields that a column is matched to; `null` means "do not use this column". */
export type BulkMapping = Record<string, BulkFieldId | null>

const norm = (h: string) => h.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

/** Reads a delimited table. Quotes may hold the delimiter, a line break or a doubled quote. Comma or tab is detected from the first line. */
export function parseTable(text: string): string[][] {
  const src = String(text ?? '').replace(/^\uFEFF/, '')
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const tabs = (first.match(/\t/g) ?? []).length
  const commas = (first.match(/,/g) ?? []).length
  const semis = (first.match(/;/g) ?? []).length
  const d = tabs > commas && tabs >= semis ? '\t' : semis > commas && semis > tabs ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => { row.push(cell.slice(0, MAX_CELL).trim()); cell = '' }
  const endRow = () => { endCell(); if (row.some((c) => c !== '')) rows.push(row); row = [] }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === d) endCell()
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; endRow() }
    else cell += ch
    if (rows.length > MAX_BULK_ROWS + 1) break
  }
  if (cell !== '' || row.length) endRow()
  return rows
}

/** Matches each header to a field by its usual names. Each field is used once; unknown columns are left unmatched. */
export function guessMapping(headers: string[]): BulkMapping {
  const taken = new Set<BulkFieldId>()
  const out: BulkMapping = {}
  for (const h of headers) {
    const n = norm(h)
    const f = BULK_FIELDS.find((x) => !taken.has(x.id) && (x.aliases.includes(n) || norm(x.label) === n))
    if (f) { taken.add(f.id); out[h] = f.id } else out[h] = null
  }
  return out
}

export interface BulkContact {
  /** Stable key for the run, from the row number: "row-2" is the first row under the header. */
  key: string
  line: number
  values: Partial<Record<BulkFieldId, string>>
}

export function contactsFromTable(table: string[][], mapping: BulkMapping): { contacts: BulkContact[]; truncated: boolean } {
  if (table.length < 2) return { contacts: [], truncated: false }
  const headers = table[0]
  const body = table.slice(1)
  const truncated = body.length > MAX_BULK_ROWS
  const contacts = body.slice(0, MAX_BULK_ROWS).map((cells, i) => {
    const values: BulkContact['values'] = {}
    headers.forEach((h, c) => {
      const f = mapping[h]
      const v = (cells[c] ?? '').trim()
      if (f && v && values[f] === undefined) values[f] = v
    })
    return { key: `row-${i + 2}`, line: i + 2, values }
  })
  return { contacts, truncated }
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const NAMED = /^[0-9a-f]{6}$/i
const colour = (v: string | undefined): string => {
  const t = (v ?? '').trim()
  if (HEX.test(t)) return t
  return NAMED.test(t) ? `#${t}` : ''
}

/** Words typed once for the whole list; they may hold {{fields}} that are filled in for each contact. */
export interface BulkWording { headline?: string; subtitle?: string }

/**
 * The text fields a person can drop into wording, from the existing token list (no second token format). Image tokens are left
 * out: a picture is chosen with a column or in the designer, not typed into a sentence.
 */
export const FIELD_CHOICES: { key: string; label: string; token: string }[] = (TOKEN_DEFS as { key: string; label: string; kind?: string }[])
  .filter((d) => d.kind !== 'image' && ['firstName', 'lastName', 'fullName', 'businessName', 'company', 'website', 'industry', 'location', 'offer', 'callToAction'].includes(d.key))
  .map((d) => ({ key: d.key, label: d.label, token: `{{${d.key}}}` }))

export interface BulkBuilt { data: ThumbData; warnings: string[]; errors: string[] }

/**
 * One contact's thumbnail values. `base` is the open design's values: only the campaign wording, the presenter, the sender's own
 * font and the video length carry over, and only where the row is blank.
 */
export function contactData(c: BulkContact, base: ThumbData | null, wording: BulkWording = {}): BulkBuilt {
  const v = c.values
  const warnings: string[] = []
  const errors: string[] = []
  // The full name is normalised once and the missing parts are taken from it as they are, so {{firstName}} {{lastName}} and {{fullName}} always agree.
  const nameFull = fixPersonName(v.name ?? '')
  const split = nameFull.split(/\s+/).filter(Boolean)
  const firstName = v.firstName ? fixPersonName(v.firstName) : split[0] || ''
  const lastName = v.lastName ? fixPersonName(v.lastName) : (split.length > 1 ? split.slice(1).join(' ') : '')
  const fullName = nameFull || [firstName, lastName].filter(Boolean).join(' ')
  const pic = (id: BulkFieldId, raw: string | undefined): string => {
    if (!raw) return ''
    const label = BULK_FIELDS.find((f) => f.id === id)?.label.replace(/ \(.*/, '') ?? id
    // A pasted picture longer than a cell is cut off by the reader and would draw as a broken or blank picture; say so instead.
    if (raw.length >= MAX_CELL && /^data:/i.test(raw)) { warnings.push(`${label} ignored: the picture is too large to paste into a list. Use an https:// link to it instead`); return '' }
    const ok = safeImageUrl(raw)
    if (!ok) warnings.push(`${label} link ignored: it must start with https://`)
    return ok
  }
  const brandColor = colour(v.brandColor)
  if (v.brandColor && !brandColor) warnings.push('Brand colour ignored: use a value like #1a73e8')
  if (!fullName && !v.business) errors.push('Needs a contact name or a business name')
  const landing = (v.landing ?? '').trim()
  const landingUrl = /^https:\/\//i.test(landing) ? landing : ''
  if (landing && !landingUrl) warnings.push('Landing page link ignored: it must start with https://')
  const website = v.website ?? ''
  const data = toThumbData(null, {
    firstName, lastName, fullName,
    businessName: fixBusinessName(v.business ?? ''),
    website, domain: domainOf(website),
    industry: v.industry ?? '', location: v.location ?? '',
    headline: v.headline || base?.headline || '', subtitle: v.subtitle || base?.subtitle || '',
    offer: v.offer || base?.offer || '', cta: v.cta || base?.cta || '',
    landingUrl,
    durationSeconds: base?.durationSeconds ?? null,
    brandColor, accentColor: brandColor ? '' : base?.accentColor ?? '', brandFont: base?.brandFont ?? '',
    logoUrl: pic('logo', v.logo), screenshotUrl: pic('screenshot', v.screenshot),
    contactPhotoUrl: pic('contactPhoto', v.contactPhoto),
    presenterUrl: base?.presenterUrl ?? '',
    productUrls: v.product ? [pic('product', v.product)].filter(Boolean) : [],
    serviceUrls: v.service ? [pic('service', v.service)].filter(Boolean) : [],
    photoUrls: [], beforeUrl: '', afterUrl: '', qrUrl: '', custom: {},
  })
  // Wording may use {{fields}}. A line whose fields this contact does not have is dropped (the layout's own wording is used),
  // so a {{token}} can never reach the picture and nothing is invented to fill it.
  const worded = (own: string | undefined, shared: string | undefined, carried: string | undefined): string => pickWording([own || shared || carried || ''], data)
  data.headline = worded(v.headline, wording.headline, base?.headline)
  data.subtitle = worded(v.subtitle, wording.subtitle, base?.subtitle)
  // The open design's branding choice (their brand, my brand or both) is applied to every contact the same way, each with their own logo.
  const mode = base?.brandMode ?? 'prospect'
  const sender = base?.senderBrand ?? { logoUrl: '', color: '' }
  const branded = applyBranding(data, mode, sender)
  // "Both brands": a contact with a logo but no colour column gets the colours of their own logo (read when the thumbnail is made),
  // not the sender's. The sender's colours are only the fallback for a contact with neither a colour nor a readable logo.
  if (mode === 'both' && !brandColor && data.logoUrl) { branded.brandColor = ''; branded.secondaryColor = ''; branded.accentColor = '' }
  return { data: branded, warnings, errors }
}

/** Contacts that repeat an earlier row (same name, business and website). Returns key -> the line it repeats. */
export function findDuplicates(contacts: BulkContact[]): Record<string, number> {
  const seen = new Map<string, number>()
  const dup: Record<string, number> = {}
  const id = (c: BulkContact) => [c.values.name || [c.values.firstName, c.values.lastName].filter(Boolean).join(' '), c.values.business, c.values.website].map((s) => (s ?? '').toLowerCase().trim()).join('|')
  for (const c of contacts) {
    const k = id(c)
    if (k === '||') continue
    if (seen.has(k)) dup[c.key] = seen.get(k) as number
    else seen.set(k, c.line)
  }
  return dup
}

export interface ManifestRow { line: number; name: string; business: string; file: string; status: string; note: string; width?: number; height?: number; bytes?: number; landing?: string; /** The layout or your own template the picture was made from. */ template?: string }

const cell = (s: unknown): string => {
  let t = String(s ?? '')
  // A cell that starts with = + - @ would run as a formula in a spreadsheet: keep it as text.
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

export function manifestCsv(rows: ManifestRow[]): string {
  const head = ['row', 'contact', 'business', 'file', 'status', 'note', 'width', 'height', 'bytes', 'landing_page', 'template']
  const lines = rows.map((r) => [r.line, r.name, r.business, r.file, r.status, r.note, r.width ?? '', r.height ?? '', r.bytes ?? '', r.landing ?? '', r.template ?? ''].map(cell).join(','))
  return [head.join(','), ...lines].join('\r\n') + '\r\n'
}

export const CSV_TEMPLATE = 'name,business,website,logo,screenshot,brand_color,headline,offer,cta,landing_page\r\nPriya Nair,Nair Dental,https://nairdental.com,https://example.com/logo.png,,#1a73e8,A video for Priya,Free first visit,Watch your video,https://example.com/p/abc123\r\n'

/** The few fields of a saved Outreach contact that a thumbnail can use. */
export interface SavedContact { firstName?: string; lastName?: string; company?: string; website?: string }

const csvCell = (v: unknown) => {
  const s = String(v ?? '').replace(/\r?\n/g, ' ').trim()
  return /[",;\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Turns saved Outreach contacts (including Lead Finder results added to a campaign) into the same table the Bulk tab reads from a file. Rows with no name and no business are left out. */
export function savedContactsTable(contacts: readonly SavedContact[]): string {
  const rows = contacts
    .filter((c) => (c.firstName || c.lastName || c.company)?.toString().trim())
    .slice(0, MAX_BULK_ROWS)
    .map((c) => [c.firstName, c.lastName, c.company, c.website].map(csvCell).join(','))
  return rows.length ? ['first name,last name,business,website', ...rows].join('\n') : ''
}
