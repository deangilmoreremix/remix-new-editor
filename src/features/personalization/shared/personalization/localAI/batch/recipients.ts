/**
 * Recipients for a batch video run: where they come from (CSV, saved clients, saved contacts, the discovered business), how CSV columns
 * map to personalization tokens, and the checks that run BEFORE anything is generated (missing values, duplicates, unsupported language).
 *
 * A recipient owns its own values. Nothing here reads another recipient, so one person's details can never end up in another's video.
 */
import type { VariableProfile } from '../../registry/variableRegistry'
import { resolveTemplate, validateTemplates } from '../../registry/variableRegistry'
import type { BatchRecord } from './BatchPersonalizationQueue'
import { cleanCell } from './csvSafe'
// @ts-ignore -- untyped JS module: the speech registry is the one place voices and languages are listed
import { checkChoice, voicesFor } from '../../../../../../lib/editor/agent/speechRegistry.js'
// @ts-ignore -- untyped JS module
import { TOKEN_DEFS, canonicalTokenKey } from '../../../../../../components/personalize/tokenSchema.js'

/** What a CSV column can become besides a token. */
export type ControlField = '@id' | '@language' | '@voice' | '@pronunciation' | '@speed'
export const CONTROL_FIELDS: ReadonlyArray<{ key: ControlField; label: string }> = [
  { key: '@id', label: 'Recipient ID (optional)' },
  { key: '@language', label: 'Language' },
  { key: '@voice', label: 'Voice' },
  { key: '@pronunciation', label: 'Pronunciation (Name = how to say it)' },
  { key: '@speed', label: 'Speaking speed' },
]

export interface Recipient {
  id: string
  label: string
  /** Token values, keyed by canonical token key (or `custom_<name>`). */
  variables: Record<string, string>
  language?: string
  voice?: string
  pronunciation?: string
  speed?: number
  source: 'csv' | 'client' | 'contact' | 'discovered'
  /** Full saved profile when the recipient came from a saved contact (so nested fields still resolve). */
  profile?: Record<string, unknown>
  /** Notes made while reading the row (not errors). */
  notes?: string[]
}

export const recipientProfile = (r: Recipient): VariableProfile => (r.profile ? { ...(r.profile), variables: { ...((r.profile.variables as Record<string, unknown>) ?? {}), ...r.variables } } as VariableProfile : { variables: r.variables })
/**
 * Who counts as the same recipient: the same email; with no email, the same person at the same business and website.
 * (Two people at one business are two recipients, so the business alone is not enough.)
 */
export function recipientFingerprint(r: Recipient): string {
  const v = r.variables
  const n = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (n(v.email)) return `email:${n(v.email)}`
  const person = n(v.fullName) || n([v.firstName, v.lastName].filter(Boolean).join(' '))
  const biz = n(v.businessName ?? v.company)
  const site = n(v.website).replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')
  if (person || biz) return `p:${person}|${biz}|${site}`
  return `id:${r.id}`
}
export const toBatchRecord = (r: Recipient): BatchRecord => ({ id: r.id, label: r.label, profile: recipientProfile(r), fingerprint: recipientFingerprint(r) })

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const CONTROL_HINTS: Array<[ControlField, RegExp]> = [
  ['@id', /^(recipientid|id|uid|rowid|contactid)$/],
  ['@language', /^(language|lang|languagecode|locale|spokenlanguage)$/],
  ['@voice', /^(voice|voiceid|speaker|voicename)$/],
  ['@pronunciation', /^(pronunciation|pronounce|pronunciations|phonetic|phonetics|sayas|howtosay|namepronunciation)$/],
  ['@speed', /^(speed|speakingspeed|rate|voicespeed)$/],
]

/** Text (non-image) tokens a column can fill. */
export const TEXT_TOKENS: ReadonlyArray<{ key: string; label: string }> = (TOKEN_DEFS as Array<{ key: string; label: string; kind?: string }>).filter((d) => d.kind !== 'image').map((d) => ({ key: d.key, label: d.label }))

/** The target a header most likely means: a control field, a token key, or `custom_<slug>`. '' = leave out. */
export function guessTarget(header: string): string {
  const n = norm(header)
  if (!n) return ''
  for (const [field, re] of CONTROL_HINTS) if (re.test(n)) return field
  if (/^(offerdetails|promotion|promo|special|deal)$/.test(n)) return 'offer'
  if (/^(cta|calltoaction|callout|button|buttontext)$/.test(n)) return 'callToAction'
  if (/^(business|businessname|company|companyname|organisation|organization|practice|clinic|store|shop)$/.test(n)) return 'businessName'
  if (/^(first|firstname|givenname|forename)$/.test(n)) return 'firstName'
  if (/^(last|lastname|surname|familyname)$/.test(n)) return 'lastName'
  if (/^(name|fullname|contactname|contact|person|recipient)$/.test(n)) return 'fullName'
  if (/^(mobile|tel|telephone|phonenumber|cell)$/.test(n)) return 'businessPhone'
  const key = canonicalTokenKey(header)
  if (key) return TEXT_TOKENS.some((t) => t.key === key) ? key : ''
  return `custom_${slug(header)}`
}

export type ColumnMapping = Record<number, string>

/** First guess for every column. Two columns never claim the same target: the first keeps it, later ones are left out. */
export function autoMapColumns(headers: string[]): ColumnMapping {
  const map: ColumnMapping = {}
  const taken = new Set<string>()
  headers.forEach((h, i) => {
    const t = guessTarget(h)
    if (!t || taken.has(t)) { map[i] = ''; return }
    taken.add(t); map[i] = t
  })
  return map
}

const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/
const LANG_NAMES: Record<string, string> = { english: 'en', spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt', dutch: 'nl', arabic: 'ar', chinese: 'zh', mandarin: 'zh', japanese: 'ja', korean: 'ko', hindi: 'hi', russian: 'ru', turkish: 'tr', polish: 'pl', swedish: 'sv', ukrainian: 'uk', vietnamese: 'vi', indonesian: 'id' }
/** A language written as a code ("es", "pt-BR") or a name ("Spanish") → a 2-letter code. Unknown text → undefined (reported by validation). */
export function normalizeLanguage(v: string | undefined): string | undefined {
  const s = String(v ?? '').trim()
  if (!s) return undefined
  const byName = LANG_NAMES[s.toLowerCase()]
  if (byName) return byName
  if (LANG_RE.test(s)) return s.toLowerCase().split('-')[0]
  return undefined
}

/** Remove the characters that would let a cell inject a second token into a script or a layer. */
export const safeValue = (v: string): string => cleanCell(v).value.replace(/[{}]/g, '')

export interface BuildResult { recipients: Recipient[]; skipped: Array<{ row: number; reason: string }> }

export function recipientsFromCsv(headers: string[], rows: string[][], mapping: ColumnMapping): BuildResult {
  const recipients: Recipient[] = []
  const skipped: BuildResult['skipped'] = []
  const used = new Set<string>()
  rows.forEach((cells, ri) => {
    const variables: Record<string, string> = {}
    const r: Partial<Recipient> = { source: 'csv', notes: [] }
    let providedId = ''
    headers.forEach((_, ci) => {
      const target = mapping[ci]
      const raw = cells[ci] ?? ''
      if (!target || !raw) return
      const v = safeValue(raw)
      if (!v) return
      if (target === '@id') providedId = v
      else if (target === '@language') {
        const code = normalizeLanguage(v)
        if (code) r.language = code
        else r.notes!.push(`Language “${v.slice(0, 20)}” is not recognised.`)
      } else if (target === '@voice') r.voice = v
      else if (target === '@pronunciation') r.pronunciation = v.slice(0, 300)
      else if (target === '@speed') { const n = Number(v); if (Number.isFinite(n) && n >= 0.5 && n <= 2) r.speed = n; else r.notes!.push('Speed must be a number from 0.5 to 2.') }
      else variables[target] = v
    })
    if (!Object.keys(variables).length) { skipped.push({ row: ri + 2, reason: 'The row has no mapped values.' }); return }
    // A name given as first + last also fills the full name, and the other way round, so scripts may use either.
    if (!variables.fullName && variables.firstName) variables.fullName = [variables.firstName, variables.lastName].filter(Boolean).join(' ')
    if (variables.businessName) { variables.company ??= variables.businessName; variables.companyName ??= variables.businessName }
    let id = providedId ? slug(providedId).slice(0, 60) : `row-${ri + 2}`
    if (!id) id = `row-${ri + 2}`
    if (used.has(id)) id = `${id}-r${ri + 2}`
    used.add(id)
    recipients.push({ id, label: variables.businessName || variables.fullName || variables.firstName || id, variables, source: 'csv', language: r.language, voice: r.voice, pronunciation: r.pronunciation, speed: r.speed, notes: r.notes })
  })
  return { recipients, skipped }
}

/** Saved contact/business profiles (the contact store) as recipients. Each keeps its own full profile. */
export function recipientsFromProfiles(profiles: Array<Record<string, unknown>>, source: Recipient['source'] = 'contact'): Recipient[] {
  return profiles.filter((p) => p && p.id).map((p) => {
    const vars = ((p.variables as Record<string, unknown>) ?? {})
    const variables: Record<string, string> = {}
    for (const [k, v] of Object.entries(vars)) if (typeof v === 'string' && v.trim()) variables[k] = safeValue(v)
    const name = String(p.name ?? variables.businessName ?? variables.fullName ?? p.id)
    return { id: slug(String(p.id)) || String(p.id), label: safeValue(name) || String(p.id), variables, source, profile: p }
  })
}

export interface RecipientCheck {
  id: string
  /** Token keys the script or on-screen texts need that this recipient lacks. */
  missing: string[]
  /** Other problems (language the voice cannot speak, text too long...). */
  problems: string[]
  duplicateOf?: string
  /** The line that will be spoken, tokens filled. Empty when values are missing. */
  spokenText: string
}

export interface CheckConfig {
  script: string
  /** On-screen text templates (headline, offer, ...) that also need values. */
  visualTemplates: string[]
  maxChars: number
  /** Languages the chosen voice can speak (codes). Empty = any. */
  languages?: string[]
  defaultLanguage: string
  /** True when each recipient's line is translated into their language and spoken with a voice of that language: a language with no voice is a problem shown before anything is made. */
  translate?: boolean
  /** Engine and default voice: a recipient's own voice (the CSV voice column) is checked against them, never swapped for another voice. */
  provider?: string
}

/** Everything that can be known about each recipient before a single voice or frame is made. */
export function checkRecipients(recipients: Recipient[], cfg: CheckConfig): RecipientCheck[] {
  const seen = new Map<string, string>()
  return recipients.map((r) => {
    const profile = recipientProfile(r)
    const issues = validateTemplates([cfg.script, ...cfg.visualTemplates.filter(Boolean)], profile).filter((i) => i.severity === 'missing')
    const missing = issues.map((i) => i.key)
    const problems: string[] = [...(r.notes ?? [])]
    const resolved = resolveTemplate(cfg.script, profile)
    const spokenText = missing.length ? '' : resolved.text.replace(/\s{2,}/g, ' ').trim()
    if (spokenText.length > cfg.maxChars) problems.push(`The line is ${spokenText.length} characters; this voice allows ${cfg.maxChars}.`)
    const lang = r.language ?? cfg.defaultLanguage
    if (cfg.languages?.length && !cfg.languages.includes(lang)) problems.push(`This voice cannot speak “${lang}”.`)
    if (cfg.translate && cfg.provider && !r.voice && lang !== cfg.defaultLanguage) {
      if (!(voicesFor(cfg.provider, lang) as unknown[]).length) problems.push(`No working ${cfg.provider} voice speaks “${lang}”, so this recipient cannot be translated and spoken.`)
    }
    if (cfg.provider && r.voice) {
      const c = checkChoice({ provider: cfg.provider, voice: r.voice, language: lang }) as { ok: boolean; reason?: string }
      if (!c.ok) problems.push(`Voice column: ${c.reason}`)
    }
    const fp = recipientFingerprint(r)
    const dupe = seen.get(fp)
    if (!dupe) seen.set(fp, r.id)
    return { id: r.id, missing, problems, duplicateOf: dupe, spokenText }
  })
}

/** Respelling for names: `Nguyen = win; Siobhan = shivawn` (or one pair per line). Returns the text a voice should read. Visuals keep the real spelling. */
export function parsePronunciationPairs(text: string | undefined): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (const part of String(text ?? '').split(/[;\n]+/)) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const from = part.slice(0, i).trim(), to = part.slice(i + 1).trim()
    if (from && to) out.push([from, to])
  }
  return out.slice(0, 20)
}
export function applyPronunciations(text: string, pairs: Array<[string, string]>): string {
  let out = text
  for (const [from, to] of pairs) {
    const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'gu'), to)
  }
  return out
}

/** A short stable signature of the approved recipient list, so a change after approval is noticed. */
export function recipientsSignature(recipients: Recipient[], extra = ''): string {
  let h = 2166136261
  const s = JSON.stringify([extra, recipients.map((r) => [r.id, r.variables, r.language, r.voice, r.pronunciation, r.speed])])
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0).toString(36)
}
