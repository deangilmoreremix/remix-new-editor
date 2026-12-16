/**
 * Local translation (OPUS-MT through Transformers.js), in the browser: free per use, text never leaves the device.
 *
 * Measured in Chromium (see docs/personalization/expansion-audit.md): raw `{{variable}}` braces are NOT safe to translate (Spanish produced a
 * runaway garbage loop, German dropped a brace) and names get "translated" when left inline ("Zed Plumbing" -> "Zed Plombin"). So:
 *   - entity variables (names, business, places, contact details) are swapped for simple `[n]` placeholders before translating and put back after;
 *   - other variables (discount, price, offer, CTA...) are resolved first and translated as ordinary text, so "15% off" becomes "15% de descuento";
 *   - every placeholder must come back exactly as often as it went in, or the result is flagged `ok: false` and never presented as safe.
 */
import { canonicalTokenKey } from '../../registry/tokenKey'
// @ts-ignore -- untyped JS module
import { TOKEN_PATTERN, resolveToken } from '../../../../../../components/personalize/tokenSchema.js'
import type { VariableProfile } from '../../registry/variableRegistry'
import { checkTranslation, type QualityProblem } from './translationQuality'

export type LangCode = 'en' | 'es' | 'fr' | 'de'

export interface TranslationPair {
  from: LangCode
  to: LangCode
  /** Transformers.js model id. */
  model: string
  /** Approximate one-time download (quantized encoder + merged decoder), MB. */
  sizeMB: number
  /** Licence of the upstream Helsinki-NLP model, read from its Hugging Face tags. */
  license: { id: string; attributionRequired: boolean }
  /** true only after the pair was run in a real browser and produced a sensible result. */
  verified: boolean
}

const attribution = (id: string) => id === 'cc-by-4.0'

const pair = (from: LangCode, to: LangCode, id: string, verified: boolean, sizeMB = 110): TranslationPair => ({
  from, to, model: `Xenova/opus-mt-${from}-${to}`, sizeMB, license: { id, attributionRequired: attribution(id) }, verified,
})

/** Licences read from huggingface.co/api/models/Helsinki-NLP/opus-mt-<pair>. `verified` is set from the browser runs recorded in the audit doc. */
export const TRANSLATION_PAIRS: readonly TranslationPair[] = [
  pair('en', 'es', 'apache-2.0', true),
  pair('en', 'fr', 'apache-2.0', true),
  pair('en', 'de', 'cc-by-4.0', true),
  pair('es', 'en', 'apache-2.0', true),
  pair('fr', 'en', 'apache-2.0', true),
  pair('de', 'en', 'apache-2.0', true),
]

export const LANGUAGE_NAMES: Record<LangCode, string> = { en: 'English', es: 'Spanish', fr: 'French', de: 'German' }

export const findPair = (from: LangCode, to: LangCode) => TRANSLATION_PAIRS.find((p) => p.from === from && p.to === to)
/** Pairs the UI may offer: only ones verified in a browser. Unsupported languages are never advertised. */
export const verifiedPairs = () => TRANSLATION_PAIRS.filter((p) => p.verified)

/** Variables that are names or contact details: kept out of the translator and restored afterwards. */
const ENTITY_KEYS = new Set([
  'firstName', 'lastName', 'fullName', 'company', 'companyName', 'businessName', 'title', 'email', 'businessPhone', 'website',
  'location', 'state', 'country', 'productName', 'serviceName', 'product', 'service', 'bookingUrl', 'github', 'linkedin', 'twitter',
])
export const isEntityVariable = (key: string) => ENTITY_KEYS.has(key) || key.startsWith('custom_')

export interface Protected {
  /** Text to translate: entity variables as `[n]`, everything else resolved. */
  text: string
  entities: Array<{ placeholder: string; key: string; value: string; count: number }>
  /** Variables with no value (cannot be translated or restored). */
  missing: string[]
}

export function protectVariables(template: string, profile: VariableProfile | null | undefined): Protected {
  const entities: Protected['entities'] = []
  const missing: string[] = []
  const text = String(template ?? '').replace(TOKEN_PATTERN, (whole: string, raw: string) => {
    const body = raw.trim()
    const inline = body.match(/^(?:d|default)\s+(\S+)\s+(["'])(.*)\2$/)
    const up = body.match(/^(?:up|uppercase)\s+(\S+)$/)
    const name = inline ? inline[1] : up ? up[1] : body
    const key = canonicalTokenKey(name) ?? (/^custom_[a-z0-9_]+$/.test(name) ? name : null)
    const value: string | null = profile ? (resolveToken(profile, name) as string | null) : null
    const shown = value ?? (inline ? inline[3] : null)
    if (shown === null || shown === undefined || !String(shown).trim()) { if (!missing.includes(key ?? name)) missing.push(key ?? name); return whole }
    const final = up ? String(shown).toUpperCase() : String(shown)
    if (!key || !isEntityVariable(key)) return final
    let e = entities.find((x) => x.key === key && x.value === final)
    if (!e) { e = { placeholder: `[${entities.length + 1}]`, key, value: final, count: 0 }; entities.push(e) }
    e.count++
    return e.placeholder
  })
  return { text, entities, missing }
}

export interface RestoreResult { text: string; ok: boolean; lost: string[] }

/** Put the entity values back. Every placeholder must appear exactly as often as it was sent. */
export function restoreVariables(translated: string, p: Protected): RestoreResult {
  const lost: string[] = []
  let text = translated
  for (const e of p.entities) {
    const seen = text.split(e.placeholder).length - 1
    if (seen !== e.count) lost.push(`${e.key} (sent ${e.count}, got ${seen})`)
    text = text.split(e.placeholder).join(e.value)
  }
  return { text, ok: lost.length === 0, lost }
}

/** The French model split "j’ai" at a typographic apostrophe ("Hello, Sam, I, created"); straight quotes translate correctly. */
export const normalizeQuotes = (text: string): string => text.replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"')

/** Translators handle about a paragraph at a time; sentence-sized pieces are safer and let long scripts be cancelled between pieces. */
export const splitSentences = (text: string): string[] => {
  // a dot between digits ("$99.99", "3.5%") is a decimal point, not the end of a sentence
  const DOT = '\u0001'
  return text.replace(/\s+/g, ' ').trim().replace(/(\d)\.(?=\d)/g, `$1${DOT}`).match(/[^.!?…]+[.!?…]*\s*/g)?.map((s) => s.trim().split(DOT).join('.')).filter(Boolean) ?? []
}

export type TranslateFn = (text: string) => Promise<string>
export interface TranslationLoader { load(pair: TranslationPair, onProgress?: (message: string, fraction?: number) => void): Promise<TranslateFn> }

export class TranslationError extends Error {
  constructor(public code: 'unsupported-pair' | 'missing-variables' | 'cancelled' | 'declined', message: string, public detail?: string[]) {
    super(message)
    this.name = 'TranslationError'
  }
}

export interface TranslateRequest {
  template: string
  profile: VariableProfile | null | undefined
  from: LangCode
  to: LangCode
  signal?: AbortSignal
  onProgress?: (message: string, fraction?: number) => void
}

export interface TranslateResult {
  /** What the output check found (repeats, wrong writing system, left-over source language...). Empty = nothing wrong shape-wise; the person still reviews the meaning. */
  quality: QualityProblem[]
  /** Final text with names restored. When `ok` is false something was lost: show it for editing, do not ship it unchecked. */
  text: string
  ok: boolean
  lost: string[]
  pair: TranslationPair
  /** Shown wherever the translation is used when the model's licence asks for attribution. */
  attribution?: string
}

export class LocalTranslationEngine {
  private cache = new Map<string, Promise<TranslateFn>>()
  constructor(private loader: TranslationLoader, private confirmDownload: (p: TranslationPair) => Promise<boolean> = async () => true) {}

  /** Only verified pairs are offered. */
  supports(from: LangCode, to: LangCode): boolean { return !!findPair(from, to)?.verified }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const p = findPair(req.from, req.to)
    if (!p || !p.verified) throw new TranslationError('unsupported-pair', `${LANGUAGE_NAMES[req.from] ?? req.from} to ${LANGUAGE_NAMES[req.to] ?? req.to} has not been verified in a browser, so it is not offered.`)
    const prot = protectVariables(req.template, req.profile)
    if (prot.missing.length) throw new TranslationError('missing-variables', `Fill in ${prot.missing.join(', ')} before translating.`, prot.missing)

    let run = this.cache.get(p.model)
    if (!run) {
      if (!(await this.confirmDownload(p))) throw new TranslationError('declined', `The ${LANGUAGE_NAMES[p.from]} to ${LANGUAGE_NAMES[p.to]} model (${p.sizeMB} MB) was not downloaded.`)
      run = this.loader.load(p, req.onProgress)
      this.cache.set(p.model, run)
      run.catch(() => this.cache.delete(p.model)) // a failed load can be retried
    }
    const fn = await run
    const pieces = splitSentences(normalizeQuotes(prot.text))
    const out: string[] = []
    const quality: QualityProblem[] = []
    for (const [i, piece] of pieces.entries()) {
      if (req.signal?.aborted) throw new TranslationError('cancelled', 'Cancelled.')
      req.onProgress?.(`Translating ${i + 1} of ${pieces.length}…`, i / pieces.length)
      const translated = (await fn(piece)).trim()
      out.push(translated)
      for (const problem of checkTranslation(piece, translated, req.to).problems) if (!quality.some((q) => q.code === problem.code)) quality.push(problem)
    }
    const restored = restoreVariables(out.join(' '), prot)
    return { text: restored.text, ok: restored.ok && quality.length === 0, lost: restored.lost, quality, pair: p, ...(p.license.attributionRequired ? { attribution: `Translation: Helsinki-NLP OPUS-MT ${p.from}-${p.to} (CC BY 4.0)` } : {}) }
  }
}

/** Real loader: Transformers.js, imported on first use only, WASM (works without WebGPU). */
export const transformersLoader: TranslationLoader = {
  async load(p, onProgress) {
    const { pipeline, env } = await import('@huggingface/transformers')
    env.allowLocalModels = false
    env.useBrowserCache = true
    const files = new Map<string, number>()
    const tr = await pipeline('translation', p.model, {
      dtype: 'q8', device: 'wasm',
      progress_callback: (e: { status?: string; file?: string; loaded?: number }) => {
        if (e.status !== 'progress' || !e.file || typeof e.loaded !== 'number') return
        files.set(e.file, e.loaded)
        const got = [...files.values()].reduce((a, b) => a + b, 0)
        onProgress?.(`Downloading ${LANGUAGE_NAMES[p.from]} to ${LANGUAGE_NAMES[p.to]} (${Math.round(got / 1e6)} of about ${p.sizeMB} MB)`, Math.min(0.99, got / (p.sizeMB * 1e6)))
      },
    } as never)
    return async (text: string) => {
      const out = (await (tr as unknown as (t: string, o: object) => Promise<Array<{ translation_text: string }>>)(text, { max_new_tokens: 256 }))
      return out[0]?.translation_text ?? ''
    }
  },
}

export const defaultConfirmDownload = async (p: TranslationPair): Promise<boolean> =>
  typeof globalThis.confirm === 'function'
    ? globalThis.confirm(`Translating ${LANGUAGE_NAMES[p.from]} to ${LANGUAGE_NAMES[p.to]} runs in this browser and needs a one-time ${p.sizeMB} MB download (OPUS-MT, ${p.license.id}). Your text stays on your device. Download now?`)
    : false
