/**
 * Shared personalization variable registry.
 *
 * ONE variable system for every personalization type (text overlays, spoken audio, captions, landing pages, CTAs,
 * lead forms). It does not define its own keys: it wraps `src/components/personalize/tokenSchema.js`, the project's single
 * source of truth, so `{{first_name}}`, `{{First Name}}` and `{{firstName}}` are the same variable everywhere.
 *
 * Adds on top of the schema:
 *  - fallback values and preview (sample) data,
 *  - missing-value validation,
 *  - custom variables the user creates,
 *  - per-occurrence overrides: a business-name change propagates to every occurrence unless that occurrence is overridden.
 */
// @ts-ignore -- untyped JS module
import { TOKEN_DEFS, TOKEN_PATTERN, canonicalTokenKey, resolveToken, resolveTokensInText, extractTokens } from '../../../../../components/personalize/tokenSchema.js'

export interface VariableDef {
  /** Canonical key (camelCase) or `custom_<name>` for user-created variables. */
  key: string
  label: string
  custom?: boolean
  kind?: 'text' | 'image'
}

export interface VariableProfile {
  variables?: Record<string, unknown>
  [path: string]: unknown
}

/** Sample values for previewing before a real prospect is chosen. Never used for export unless asked. */
export const PREVIEW_DATA: Readonly<Record<string, string>> = {
  firstName: 'Alex',
  lastName: 'Morgan',
  fullName: 'Alex Morgan',
  company: 'ABC Roofing',
  companyName: 'ABC Roofing',
  businessName: 'ABC Roofing',
  title: 'Owner',
  industry: 'Roofing',
  location: 'Austin',
  state: 'TX',
  country: 'USA',
  website: 'abcroofing.example',
  businessPhone: '(555) 010-0199',
  email: 'alex@abcroofing.example',
  productName: 'Roof Inspection',
  serviceName: 'Storm Damage Repair',
  offer: '15% off this month',
  discount: '15%',
  price: '$99',
  callToAction: 'Book your free estimate',
  bookingUrl: 'https://example.com/book',
}

export interface ResolveOptions {
  /** Per-variable fallback used when the profile has no value (also written inline as `{{d name "fallback"}}`). */
  fallbacks?: Record<string, string>
  /** User-created variables, resolved after the profile. */
  custom?: Record<string, string>
  /** Value overrides for specific occurrences, keyed `occurrenceId` -> `variableKey` -> value. */
  overrides?: Record<string, Record<string, string>>
  /** Which occurrence (text overlay, spoken segment, caption...) is being rendered; selects `overrides[occurrenceId]`. */
  occurrenceId?: string
  /** Fill gaps from PREVIEW_DATA (preview only). */
  usePreviewData?: boolean
}

export interface ResolveResult {
  text: string
  /** Canonical keys (or raw names) that had no value and no fallback. They are left as visible `{{token}}` text. */
  missing: string[]
  /** Canonical keys that were substituted. */
  used: string[]
}

interface ParsedToken { up: boolean; inline?: string; name: string }

/** Same grammar as the shared resolver (tokenSchema.resolveTokensInText): `d name "x"`, `up name`, or a plain (possibly spaced) name. */
function parseTokenBody(raw: string): ParsedToken {
  const body = raw.trim()
  const d = body.match(/^(?:d|default)\s+(\S+)\s+(["'])(.*)\2$/)
  if (d) return { up: false, inline: d[3], name: d[1] }
  const u = body.match(/^(?:up|uppercase)\s+(\S+)$/)
  if (u) return { up: true, name: u[1] }
  return { up: false, name: body }
}

const hasInlineDefault = (raw: string) => parseTokenBody(raw).inline !== undefined

/** The list of variables a picker should offer: every schema token plus the user's custom ones. */
export function listVariables(custom: Record<string, string> = {}): VariableDef[] {
  const base: VariableDef[] = (TOKEN_DEFS as Array<{ key: string; label: string; kind?: string }>).map((d) => ({
    key: d.key,
    label: d.label,
    kind: d.kind === 'image' ? 'image' : 'text',
  }))
  const extra = Object.keys(custom).map((k) => ({ key: `custom_${slug(k)}`, label: k, custom: true, kind: 'text' as const }))
  return [...base, ...extra]
}

const slug = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

/** Make a custom variable name valid and unique against the schema. Returns the key to store it under. */
export function customVariableKey(name: string): string {
  const s = slug(name)
  if (!s) throw new Error('A custom variable needs a name.')
  return `custom_${s}`
}

function lookupCustom(custom: Record<string, string> | undefined, raw: string): string | undefined {
  if (!custom) return undefined
  const want = slug(raw.replace(/^custom_/, ''))
  for (const [k, v] of Object.entries(custom)) if (slug(k.replace(/^custom_/, '')) === want && String(v ?? '').trim()) return String(v)
  return undefined
}

/**
 * Resolve every token in `template`. Profile values, `{{up x}}` and inline `{{d x "fallback"}}` are resolved by the SAME function the
 * text overlays and Smart Speech use (tokenSchema.resolveTokensInText); this layer adds, in this order of precedence:
 *   occurrence override -> profile value -> custom variable -> registered fallback -> preview data (opt-in) -> left as-is (reported missing).
 */
export function resolveTemplate(template: string, profile: VariableProfile | null | undefined, opts: ResolveOptions = {}): ResolveResult {
  const source = String(template ?? '')
  const overrides = opts.occurrenceId ? opts.overrides?.[opts.occurrenceId] : undefined
  const keyOf = (name: string): string => canonicalTokenKey(name) || (lookupCustom(opts.custom, name) !== undefined ? `custom_${slug(name)}` : name)

  // 1) per-occurrence overrides beat the shared value
  let text = overrides && Object.keys(overrides).length
    ? source.replace(TOKEN_PATTERN, (whole: string, raw: string) => {
        const t = parseTokenBody(raw)
        const v = overrides[keyOf(t.name)]
        return v === undefined || v === '' ? whole : t.up ? String(v).toUpperCase() : String(v)
      })
    : source

  // 2) the shared resolver (profile values, up, inline default)
  text = resolveTokensInText(text, profile ?? null) as string

  // 3) what is still a token: custom variable -> registered fallback -> preview data -> missing
  const missing: string[] = []
  text = text.replace(TOKEN_PATTERN, (whole: string, raw: string) => {
    const t = parseTokenBody(raw)
    const key = keyOf(t.name)
    const value = lookupCustom(opts.custom, t.name) ?? opts.fallbacks?.[key] ?? (opts.usePreviewData ? PREVIEW_DATA[key] : undefined)
    if (value === undefined || !String(value).trim()) { if (!missing.includes(key)) missing.push(key); return whole }
    return t.up ? String(value).toUpperCase() : String(value)
  })

  const used = variablesIn(source).filter((k) => !missing.includes(k))
  return { text, missing, used }
}

export interface ValidationIssue {
  key: string
  /** `missing` blocks a send/export; `fallback` is a warning (a fallback value will be spoken/shown instead). */
  severity: 'missing' | 'fallback'
}

/**
 * Check a set of templates (overlay texts, spoken scripts, captions, CTA labels...) against a record BEFORE generating anything
 * (spoken audio especially: a literal "curly brace first name" must never be synthesized).
 */
export function validateTemplates(templates: string[], profile: VariableProfile | null | undefined, opts: ResolveOptions = {}): ValidationIssue[] {
  const issues = new Map<string, ValidationIssue>()
  for (const t of templates) {
    const { missing } = resolveTemplate(t, profile, opts)
    for (const key of missing) issues.set(key, { key, severity: 'missing' })
    // a token that only resolves via fallback is worth a warning
    for (const raw of extractTokens(t) as string[]) {
      const { name } = parseTokenBody(raw)
      const key = canonicalTokenKey(name) || name
      if (issues.has(key)) continue
      const real = profile ? resolveToken(profile, name) : null
      if (!real && !lookupCustom(opts.custom, name) && (opts.fallbacks?.[key] || hasInlineDefault(raw))) {
        issues.set(key, { key, severity: 'fallback' })
      }
    }
  }
  return [...issues.values()]
}

/** Distinct variable keys referenced by a template, canonicalized. Used to map occurrences to one shared value. */
export function variablesIn(template: string): string[] {
  const keys: string[] = []
  for (const raw of extractTokens(template) as string[]) {
    const { name } = parseTokenBody(raw)
    const key = canonicalTokenKey(name) || (lookupCustom(undefined, name) ?? name)
    if (!keys.includes(key)) keys.push(key)
  }
  return keys
}

/**
 * Set (or clear with `undefined`) an override for ONE occurrence. Returns a new overrides map; other occurrences keep following the shared value.
 */
export function setOccurrenceOverride(
  overrides: Record<string, Record<string, string>>,
  occurrenceId: string,
  key: string,
  value: string | undefined,
): Record<string, Record<string, string>> {
  const next = { ...overrides, [occurrenceId]: { ...(overrides[occurrenceId] ?? {}) } }
  if (value === undefined || value === '') delete next[occurrenceId][key]
  else next[occurrenceId][key] = value
  if (!Object.keys(next[occurrenceId]).length) delete next[occurrenceId]
  return next
}

/**
 * Map a lead / business record (Lead Finder result) onto a profile shape that `resolveToken` understands, without touching the
 * existing Lead Finder flow. Only fields that exist are set.
 */
export interface LeadLike {
  name?: string
  businessName?: string
  contactName?: string
  firstName?: string
  lastName?: string
  title?: string
  industry?: string
  category?: string
  city?: string
  state?: string
  country?: string
  website?: string
  phone?: string
  email?: string
}

export function profileFromLead(lead: LeadLike): VariableProfile {
  const business = lead.businessName || lead.name || ''
  const contact = (lead.contactName || '').trim()
  const [first, ...rest] = contact ? contact.split(/\s+/) : []
  const variables: Record<string, string> = {}
  const set = (k: string, v?: string) => { if (v && v.trim()) variables[k] = v.trim() }
  set('businessName', business)
  set('company', business)
  set('companyName', business)
  set('firstName', lead.firstName || first)
  set('lastName', lead.lastName || rest.join(' '))
  set('fullName', contact || [lead.firstName, lead.lastName].filter(Boolean).join(' '))
  set('title', lead.title)
  set('industry', lead.industry || lead.category)
  set('location', lead.city)
  set('state', lead.state)
  set('country', lead.country)
  set('website', lead.website)
  set('businessPhone', lead.phone)
  set('email', lead.email)
  return { variables }
}

/** The subset of the modal's ClientProfile this registry reads (kept structural so the registry has no dependency on modal types). */
export interface ClientLike {
  name?: string
  businessName?: string
  industry?: string
  location?: string
  productService?: string
  offer?: string
  callToAction?: string
  phone?: string
  website?: string
  email?: string
  brandDescription?: string
}

/** Map the modal's business/client form onto the variable profile, so typed edits and Lead Finder data feed the same variables. */
export function profileFromClient(client: ClientLike | null | undefined, extra: Record<string, string> = {}): VariableProfile {
  const c = client ?? {}
  const [first, ...rest] = String(c.name ?? '').trim().split(/\s+/).filter(Boolean)
  const variables: Record<string, string> = {}
  const set = (k: string, v?: string) => { if (v && String(v).trim()) variables[k] = String(v).trim() }
  set('businessName', c.businessName); set('company', c.businessName); set('companyName', c.businessName)
  set('fullName', c.name); set('firstName', first); set('lastName', rest.join(' '))
  set('industry', c.industry); set('location', c.location)
  set('productName', c.productService); set('offer', c.offer); set('callToAction', c.callToAction)
  set('businessPhone', c.phone); set('website', c.website); set('email', c.email)
  for (const [k, v] of Object.entries(extra)) set(k, v)
  return { variables }
}
