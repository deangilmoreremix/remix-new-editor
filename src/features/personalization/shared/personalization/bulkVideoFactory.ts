/**
 * SmartVideo output adapter for Postmill Bulk Create.
 *
 * Upstream Bulk Create (apps/frontend/.../designer/bulk-create-dialog.tsx, bulk-variables.ts) turns a design plus a table
 * of rows into one static PNG design per row. This adapter keeps that data model (a table of rows and a column → variable
 * mapping) and adds the one thing upstream lacks: a video output. Each approved row becomes one personalized
 * `PreviewInputProps` (the input the existing renderer `exportPersonalizedVideo` takes) cloned from an immutable master
 * project, which `bulkRenderQueue` renders one at a time. It adds no renderer, no personalization engine and no discovery
 * engine, and it never calls a paid service: generation is a separate, approved step (`createGenerationLedger`).
 */
import type { PreviewInputProps } from './preview/types'
import { withTextColumns } from './preview/textColumn'

export type FactoryMode = 'free' | 'hybrid' | 'full'

/** Where a column goes in the personalized video. Mirrors the fields of `PreviewInputProps['brand']` plus brand colors and media. */
export type FieldTarget =
  | 'businessName' | 'headline' | 'offer' | 'cta' | 'phone' | 'website' | 'contactExtra'
  | 'logoUrl' | 'productUrl' | 'serviceUrl' | 'backgroundUrl' | 'audioUrl'
  | 'primaryColor' | 'accentColor' | 'textColor'

export const FIELD_KIND: Record<FieldTarget, 'text' | 'image' | 'video' | 'audio' | 'color'> = {
  businessName: 'text', headline: 'text', offer: 'text', cta: 'text', phone: 'text', website: 'text', contactExtra: 'text',
  logoUrl: 'image', productUrl: 'image', serviceUrl: 'image', backgroundUrl: 'video', audioUrl: 'audio',
  primaryColor: 'color', accentColor: 'color', textColor: 'color',
}

/** Text fields a row may leave out: the master's value is kept. Business name is the one thing a row must supply. */
const REQUIRED: FieldTarget[] = ['businessName']

export type FieldMap = Record<string, FieldTarget | null>

const GUESSES: Array<[RegExp, FieldTarget]> = [
  [/^(business|company|brand)?[ _-]*name$|^business$|^company$/i, 'businessName'],
  [/logo/i, 'logoUrl'], [/product.*(image|photo|url)|^product[ _-]?image/i, 'productUrl'], [/service.*(image|photo|url)/i, 'serviceUrl'],
  [/background|bg[ _-]?(video|image)/i, 'backgroundUrl'], [/audio|music|sound/i, 'audioUrl'],
  [/(primary|brand)[ _-]*colou?r|^colou?r$/i, 'primaryColor'], [/accent/i, 'accentColor'], [/text[ _-]*colou?r/i, 'textColor'],
  [/head(line)?|title/i, 'headline'], [/offer|promo|deal|discount/i, 'offer'], [/cta|call[ _-]*to[ _-]*action|button/i, 'cta'],
  [/phone|tel/i, 'phone'], [/web(site)?|url|domain/i, 'website'], [/email|handle|contact/i, 'contactExtra'],
]

/** Suggest a mapping for a header; the person confirms or changes it. `null` = leave the column unused. */
export function inferFieldTarget(header: string): FieldTarget | null {
  const h = header.trim()
  for (const [re, target] of GUESSES) if (re.test(h)) return target
  return null
}

export function inferFieldMap(headers: string[]): FieldMap {
  const used = new Set<FieldTarget>()
  const map: FieldMap = {}
  for (const header of headers) {
    const t = inferFieldTarget(header)
    map[header] = t && !used.has(t) ? t : null
    if (map[header]) used.add(map[header]!)
  }
  return map
}

/** Spreadsheet formula injection: neutralise a leading = + - @ so a cell is data, never a formula, when exported or shown. */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

/** Upstream writes images as =IMAGE("https://…"). Read the URL out of that form; any other formula is neutralised as text. */
export function readCell(raw: unknown): string {
  const text = String(raw ?? '').trim()
  const image = /^=IMAGE\(\s*"([^"]*)"\s*\)$/i.exec(text)
  return image ? image[1].trim() : text
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
export const isHexColor = (v: string): boolean => HEX.test(v)

/** Remote media must be plain https URLs (no data:, javascript:, file:, credentials, or private hosts). */
export interface MediaUrlOptions {
  /**
   * Exact origins (e.g. `http://localhost:5199`) that may be used even though they are not public https. For local QA and
   * tests only: the production caller never passes it, and it never widens hosts, private ranges or schemes in general.
   */
  extraAllowedOrigins?: readonly string[]
}

export function isSafeMediaUrl(value: string, opts: MediaUrlOptions = {}): boolean {
  let u: URL
  try { u = new URL(value) } catch { return false }
  if (opts.extraAllowedOrigins?.includes(u.origin) && !u.username && !u.password) return true
  if (u.protocol !== 'https:' || u.username || u.password) return false
  const host = u.hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false
  if (/^\[/.test(host) || host.includes(':')) return false
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false
  }
  return true
}

export interface RowIssue { column: string; target: FieldTarget | null; message: string }
export interface ResolvedRow { values: Partial<Record<FieldTarget, string>>; issues: RowIssue[] }

/** Read one row through the mapping and validate it. Nothing is invented: a missing value stays missing. */
export function resolveRow(row: Record<string, unknown>, map: FieldMap, opts: MediaUrlOptions = {}): ResolvedRow {
  const values: Partial<Record<FieldTarget, string>> = {}
  const issues: RowIssue[] = []
  for (const [column, target] of Object.entries(map)) {
    if (!target) continue
    const value = readCell(row[column])
    if (!value) continue
    const kind = FIELD_KIND[target]
    if (kind === 'color' && !isHexColor(value)) { issues.push({ column, target, message: `“${value}” is not a hex color like #2B5CD3.` }); continue }
    if ((kind === 'image' || kind === 'video' || kind === 'audio') && !isSafeMediaUrl(value, opts)) { issues.push({ column, target, message: 'Media must be a public https URL.' }); continue }
    values[target] = kind === 'text' ? neutralizeFormula(value).replace(/^'/, '') : value
  }
  for (const target of REQUIRED) {
    if (!values[target] && !issues.some((i) => i.target === target)) {
      const column = Object.entries(map).find(([, t]) => t === target)?.[0] ?? target
      issues.push({ column, target, message: 'A business name is required for every row.' })
    }
  }
  return { values, issues }
}

/** Stable, order-independent fingerprint (FNV-1a over canonical JSON). Not a security hash: it names a request or a project. */
export function fingerprint(value: unknown): string {
  const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v
  const s = JSON.stringify(canon(value))
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}

/** Apply one resolved row to a copy of the master. The master is never mutated. */
export function applyRowToMaster(master: PreviewInputProps, values: ResolvedRow['values']): PreviewInputProps {
  const brand = { ...master.brand }
  for (const key of ['businessName', 'headline', 'offer', 'cta', 'phone', 'website', 'contactExtra'] as const) {
    if (values[key] !== undefined) brand[key] = values[key]!
  }
  if (values.logoUrl) brand.logoUrl = values.logoUrl
  if (values.productUrl) brand.productUrl = values.productUrl
  if (values.serviceUrl) brand.serviceUrl = values.serviceUrl
  const brandColors = { ...master.settings.brandColors }
  if (values.primaryColor) brandColors.primary = values.primaryColor
  if (values.accentColor) brandColors.accent = values.accentColor
  if (values.textColor) brandColors.text = values.textColor
  // A real master usually has text already written onto its layers (the preview seeds them), and a layer's own text beats the
  // brand fallback in the renderer: without this every row would still show the master's words. Only layers that carry text
  // are changed, and only for fields the row supplies.
  const LAYER_FIELD: Partial<Record<string, 'businessName' | 'headline' | 'offer' | 'cta'>> = { businessName: 'businessName', headline: 'headline', offer: 'offer', cta: 'cta' }
  const layers = Array.isArray(master.settings.layers) ? master.settings.layers.map((layer) => {
    const field = LAYER_FIELD[layer.kind]
    const next = { ...layer }
    if (field && layer.text !== undefined && layer.text !== '' && values[field] !== undefined) next.text = values[field]
    // The tagline is the business-name line when it still holds the master's business name.
    if (layer.kind === 'tagline' && values.businessName !== undefined && layer.text && layer.text === master.brand.businessName) next.text = values.businessName
    if (layer.imageUrl) {
      if (layer.kind === 'productImage' && values.productUrl) next.imageUrl = values.productUrl
      if (layer.kind === 'serviceImage' && values.serviceUrl) next.imageUrl = values.serviceUrl
      if (layer.kind === 'logo' && values.logoUrl) next.imageUrl = values.logoUrl
    }
    return next
  }) : master.settings.layers
  return {
    ...master,
    videoUrl: values.backgroundUrl ?? master.videoUrl,
    isImageSource: values.backgroundUrl ? false : master.isImageSource,
    audioUrl: values.audioUrl ?? master.audioUrl,
    brand,
    // Long headlines and two-line calls to action stay in their own column when a product / service picture sits beside them.
    settings: withTextColumns({ ...master.settings, layers, brandColors }),
  }
}

export interface FactoryProject {
  /** Stable id: the same master + the same row values always give the same id, so a retry or refresh never duplicates. */
  id: string
  /** Idempotency key for anything created on behalf of this project. */
  idempotencyKey: string
  rowIndex: number
  label: string
  inputProps: PreviewInputProps
  issues: RowIssue[]
  /** The row is valid and not a duplicate. Only these are offered for approval and rendering. */
  ready: boolean
  duplicateOf: string | null
}

export interface BuildResult { projects: FactoryProject[]; counts: { rows: number; ready: number; invalid: number; duplicates: number } }

/** Rows → one editable project each. Reports invalid rows and exact duplicates instead of silently dropping or merging them. */
export function buildFactoryProjects(masterId: string, master: PreviewInputProps, rows: Array<Record<string, unknown>>, map: FieldMap, opts: MediaUrlOptions = {}): BuildResult {
  const seen = new Map<string, string>()
  const projects = rows.map((row, rowIndex): FactoryProject => {
    const { values, issues } = resolveRow(row, map, opts)
    const key = fingerprint({ masterId, values })
    const id = `${masterId}:${key}`
    const duplicateOf = seen.get(key) ?? null
    if (!duplicateOf && issues.length === 0) seen.set(key, id)
    return {
      id: duplicateOf ? `${id}:dup${rowIndex}` : id, idempotencyKey: key, rowIndex,
      label: values.businessName ?? `Row ${rowIndex + 1}`,
      inputProps: applyRowToMaster(master, values), issues, ready: issues.length === 0 && !duplicateOf, duplicateOf,
    }
  })
  return {
    projects,
    counts: {
      rows: rows.length, ready: projects.filter((p) => p.ready).length,
      invalid: projects.filter((p) => p.issues.length > 0).length, duplicates: projects.filter((p) => p.duplicateOf).length,
    },
  }
}

// ---- Generation modes -----------------------------------------------------------------------------------------------

export interface GenerationRequest { kind: 'image' | 'video'; model: string; prompt: string; params?: Record<string, unknown>; /** Private to this row (full mode). */ rowKey?: string }
export interface GenerationApproval { approved: boolean; maxJobs: number; maxSpendUsd: number }
export interface GenerationPlan {
  mode: FactoryMode
  uniqueRequests: number
  requests: Array<GenerationRequest & { fingerprint: string }>
  /** `null` when the provider's price is unknown: it is never guessed. */
  estimatedCostUsd: number | null
  /** Why generation may not start yet. Empty = it may. */
  blockers: string[]
}

/**
 * Plan paid generation. Free: always zero requests. Hybrid: the shared request is fingerprinted once, however many rows use it.
 * Full: one request per row. `unitCostUsd` must come from the provider; without it the cost is unknown and approval cannot be checked.
 */
export function planGeneration(mode: FactoryMode, rowCount: number, shared: GenerationRequest | null, perRow: ((i: number) => GenerationRequest) | null,
  opts: { unitCostUsd?: number | null; approval?: GenerationApproval | null } = {}): GenerationPlan {
  const blockers: string[] = []
  let requests: GenerationPlan['requests'] = []
  if (mode === 'hybrid') {
    if (!shared) blockers.push('Hybrid mode needs one shared generation request.')
    else requests = [{ ...shared, rowKey: undefined, fingerprint: fingerprint({ ...shared, rowKey: undefined }) }]
  } else if (mode === 'full') {
    if (!perRow) blockers.push('Full AI mode needs a request for each row.')
    else requests = Array.from({ length: rowCount }, (_, i) => { const r = perRow(i); return { ...r, rowKey: r.rowKey ?? String(i), fingerprint: fingerprint(r) } })
    const dupes = requests.length - new Set(requests.map((r) => r.fingerprint)).size
    if (dupes > 0) requests = [...new Map(requests.map((r) => [r.fingerprint, r])).values()]
  }
  const unit = opts.unitCostUsd ?? null
  const cost = mode === 'free' ? 0 : unit === null ? null : requests.length * unit
  if (mode !== 'free') {
    const a = opts.approval
    if (!a?.approved) blockers.push('Paid generation needs your explicit approval.')
    else {
      if (requests.length > a.maxJobs) blockers.push(`${requests.length} generation requests exceed the approved maximum of ${a.maxJobs}.`)
      if (cost === null) blockers.push('The provider price is unknown, so the spending limit cannot be checked.')
      else if (cost > a.maxSpendUsd) blockers.push(`Estimated cost ${cost.toFixed(2)} exceeds the approved maximum of ${a.maxSpendUsd.toFixed(2)}.`)
    }
  }
  return { mode, uniqueRequests: requests.length, requests, estimatedCostUsd: cost, blockers }
}

export interface GenerationLedger {
  /** Run a planned request through the provider exactly once. Same fingerprint → the saved result, no second call. */
  run(request: GenerationRequest & { fingerprint: string }): Promise<{ url: string; reused: boolean }>
  stats(): { providerCalls: number; reused: number; spentUsd: number }
}

/**
 * The only path to a paid provider. Free mode has no provider at all, so a call throws; paid modes need an approved plan,
 * dedupe by fingerprint (including concurrent and repeated calls), stop at the approved job and spend limits, and never retry
 * a call whose outcome is unknown.
 */
export function createGenerationLedger(plan: GenerationPlan, provider: ((r: GenerationRequest) => Promise<{ url: string; costUsd?: number }>) | null,
  approval: GenerationApproval | null): GenerationLedger {
  const results = new Map<string, Promise<{ url: string }>>()
  let providerCalls = 0, reused = 0, spent = 0
  return {
    async run(request) {
      if (plan.mode === 'free' || !provider) throw new Error('Free Personalization mode makes no paid generation calls. Choose Hybrid or Full AI deliberately to generate.')
      if (plan.blockers.length || !approval?.approved) throw new Error(`Generation is not approved: ${plan.blockers[0] ?? 'approval missing'}`)
      if (!plan.requests.some((r) => r.fingerprint === request.fingerprint)) throw new Error('This request is not part of the approved plan.')
      const existing = results.get(request.fingerprint)
      if (existing) { reused++; return { ...(await existing), reused: true } }
      if (providerCalls >= approval.maxJobs) throw new Error('The approved maximum number of generation jobs has been reached.')
      if (spent >= approval.maxSpendUsd) throw new Error('The approved spending limit has been reached.')
      providerCalls++
      const pending = provider(request).then((r) => { spent += r.costUsd ?? 0; return { url: r.url } })
      results.set(request.fingerprint, pending)
      // A failed call is kept as failed: it is not silently re-sent (its billing state may be unknown). A new approved run decides.
      return { ...(await pending), reused: false }
    },
    stats: () => ({ providerCalls, reused, spentUsd: spent }),
  }
}
