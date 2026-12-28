/**
 * Batch overlay-video rendering: one finished MP4/WebM per recipient, from ONE approved template (layers, design, captions, brand fonts),
 * through the same queue as the spoken-line and talking-photo batches (`BatchPersonalizationQueue`: bounded concurrency, pause, cancel,
 * retry-failed, duplicate skipping, checkpoints).
 *
 * Per recipient, in this order, before any frame is rendered:
 *   1. tokens   - `{{business_name}}`-style tokens in layer text, design slot overrides, caption cues and brand copy are resolved from THAT
 *                 recipient's profile only. A token with no value fails the job; a raw `{{token}}` is never drawn into a file.
 *   2. fonts    - the brand fonts the template draws are loaded through ONE shared cache (`ensureBrandFonts`), so 25 recipients load them once.
 *   3. layout   - the text-layout engine measures every layer for the recipient's own copy and the placement engine's collision reflow moves
 *                 only the overlays that really collide (a long name wrapping into the headline), exactly as the editor does on load.
 *   4. render   - the in-browser web renderer (`exportPersonalizedVideo`). Only one render runs at a time (the renderer owns a single slot), so
 *                 steps 1-3 of the next recipient may overlap with this render when `concurrency` > 1, but renders are serialised by a gate
 *                 that honours cancel.
 * The finished file is stored under a key (the checkpoint holds only small metadata). Nothing here makes a network or paid AI request:
 * there is no import of any model client, and `batchOverlayNoNetwork.test.ts` asserts zero `fetch` calls.
 */
import type { BatchRecord, Processor } from './BatchPersonalizationQueue'
import type { AudioBlobStore } from './speechBatch'
import { resolveTemplate, type VariableProfile } from '../../registry/variableRegistry'
import { buildPlacementInput, reflowCollisions } from '../../preview/placement'
import { loadBrandFont, brandFontName } from '../../templates/brandFont'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../../preview/types'
import type { WebExportOptions, WebExportResult } from '../../webExport'

export interface OverlayJobResult {
  videoKey: string
  bytes: number
  mimeType: string
  extension: string
  /** Tokens resolved for this recipient (canonical keys). */
  tokensResolved: number
  /** Layers the collision reflow moved for this recipient's copy. */
  reflowed: number
  /** Milliseconds: token resolution + measured layout + reflow (excludes fonts). */
  layoutMs: number
  /** Milliseconds spent waiting for brand fonts (0 on a cache hit). */
  fontMs: number
  fontCacheHit: boolean
  renderMs: number
}

type Brand = PreviewInputProps['brand']
export type RenderFn = (options: WebExportOptions) => Promise<WebExportResult>

export interface OverlayBatchOptions {
  /** The approved project: settings (layers, design, captions, brandFonts) and the shared media. */
  template: PreviewInputProps
  batchId: string
  blobs: AudioBlobStore
  /** Defaults to the real in-browser export (loaded lazily). Injectable for tests. */
  render?: RenderFn
  /** Recipient-specific pictures (their own logo / product / service). Absent = the template's pictures. */
  mediaFor?: (record: BatchRecord) => Partial<Pick<Brand, 'logoUrl' | 'productUrl' | 'serviceUrl'>>
  /** Measured image aspects (w/h) by URL, so reflow sees pictures at their real shape. */
  imageAspects?: Record<string, number>
  /** Injectable clock for tests. */
  now?: () => number
}

const nonEmpty = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/** Which profile variable feeds which brand field. A field with no value keeps the template's own copy (resolved for tokens). */
const BRAND_FROM_PROFILE: ReadonlyArray<[keyof Brand, readonly string[]]> = [
  ['businessName', ['businessName', 'company', 'companyName']],
  ['phone', ['businessPhone', 'phone']],
  ['website', ['website']],
  ['offer', ['offer']],
  ['cta', ['callToAction']],
]

/** Tokens resolved in `text` for this recipient; collects what is missing so the caller can fail with one clear message. */
function resolveInto(text: string | undefined, profile: VariableProfile, missing: Set<string>, used: Set<string>): string | undefined {
  if (typeof text !== 'string' || !text.includes('{{')) return text
  const r = resolveTemplate(text, profile)
  r.missing.forEach((m) => missing.add(m))
  r.used.forEach((u) => used.add(u))
  return r.text
}

export interface RecipientInput { inputProps: PreviewInputProps; tokensResolved: number; reflowed: number }

/** Step 1 + 3: this recipient's own props. Throws `Missing <keys>` when a token has no value. Pure and deterministic. */
export function prepareRecipientInput(template: PreviewInputProps, record: BatchRecord, opts: Pick<OverlayBatchOptions, 'mediaFor' | 'imageAspects'> = {}): RecipientInput {
  const profile = record.profile
  const vars = (profile?.variables ?? {}) as Record<string, unknown>
  const missing = new Set<string>()
  const used = new Set<string>()

  const brand = { ...template.brand } as Record<string, unknown>
  for (const [field, keys] of BRAND_FROM_PROFILE) {
    const v = keys.map((k) => nonEmpty(vars[k])).find(Boolean)
    if (v) brand[field] = v
  }
  for (const [k, v] of Object.entries(brand)) if (typeof v === 'string') brand[k] = resolveInto(v, profile, missing, used)
  Object.assign(brand, opts.mediaFor?.(record) ?? {})
  if (!nonEmpty(brand.businessName)) missing.add('businessName')

  const s = template.settings
  const layers = s.layers.map((l) => {
    const next = { ...l }
    if (typeof l.text === 'string') next.text = resolveInto(l.text, profile, missing, used)
    if (l.textSlotOverrides) next.textSlotOverrides = Object.fromEntries(Object.entries(l.textSlotOverrides).map(([k, v]) => [k, resolveInto(v, profile, missing, used) ?? v]))
    return next
  })
  const captions = s.captions
    ? { ...s.captions, cues: s.captions.cues.map((c) => ({ ...c, text: resolveInto(c.text, profile, missing, used) ?? c.text })) }
    : s.captions
  if (missing.size) throw new Error(`Missing ${[...missing].join(', ')}`)

  let settings: PersonalizationPreviewSettings = { ...s, layers, ...(captions ? { captions } : {}) }
  // Measured layout + collision reflow for THIS recipient's copy (what the editor does when a project loads).
  const proposals = reflowCollisions(buildPlacementInput({ settings, brand: brand as Brand, imageAspects: opts.imageAspects }))
  const moves = new Map(proposals.filter((p) => p.moved).map((p) => [p.layerId, p]))
  if (moves.size) {
    settings = { ...settings, layers: settings.layers.map((l) => { const p = moves.get(l.id); return p ? { ...l, x: p.x, y: p.y, scale: p.scale, placementSource: 'recommended' as const } : l }) }
  }
  return { inputProps: { ...template, brand: brand as Brand, settings }, tokensResolved: used.size, reflowed: moves.size }
}

// ── Shared font cache ──────────────────────────────────────────────────────────────────────────────────────────────
const fontCache = new Map<string, Promise<boolean>>()
const fontKey = (bf: PersonalizationPreviewSettings['brandFonts']): string =>
  [bf?.heading, bf?.body].map((id) => brandFontName(id) ?? '').join('|') + `@${bf?.headingWeight ?? ''},${bf?.bodyWeight ?? ''}${bf?.headingStyle === 'italic' || bf?.bodyStyle === 'italic' ? 'i' : ''}`

/** Loads the template's brand fonts once for the whole batch; later calls reuse the same promise. Never rejects. */
export function ensureBrandFonts(bf: PersonalizationPreviewSettings['brandFonts']): { done: Promise<boolean>; hit: boolean } {
  const key = fontKey(bf)
  const cached = fontCache.get(key)
  if (cached) return { done: cached, hit: true }
  const italic = bf?.headingStyle === 'italic' || bf?.bodyStyle === 'italic'
  const jobs = [bf?.heading, bf?.body].filter(Boolean).map((id) => loadBrandFont(id, { weights: [bf?.headingWeight, bf?.bodyWeight].filter((w): w is number => typeof w === 'number'), italic }))
  const done = Promise.all(jobs).then((r) => r.length === 0 || r.some(Boolean)).catch(() => false)
  fontCache.set(key, done)
  return { done, hit: false }
}
export function resetBrandFontCache(): void { fontCache.clear() }

/** One render at a time (the web renderer owns a single slot). Waiters are released in order; a cancel releases them with an error. */
export function createRenderGate() {
  let tail: Promise<void> = Promise.resolve()
  return async function withGate<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
    const prev = tail
    let release!: () => void
    tail = new Promise<void>((r) => { release = r })
    try {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) return reject(new Error('Cancelled.'))
        const onAbort = () => reject(new Error('Cancelled.'))
        signal.addEventListener('abort', onAbort, { once: true })
        prev.then(() => { signal.removeEventListener('abort', onAbort); resolve() })
      })
      return await fn()
    } finally { release() }
  }
}

async function defaultRender(options: WebExportOptions): Promise<WebExportResult> {
  const { exportPersonalizedVideo } = await import('../../webExport')
  // The Animated GIF / Animated WebP choice of the export settings also applies to the batch (files are named .gif / .webp); MP4 and WebM stay as they were.
  // Size (720p/1080p), codec and quality of the export settings apply too, the same options a single render gets (`resolveExportOptions`).
  const { getExportPrefs, resolveExportOptions } = await import('../../exportPrefs')
  return exportPersonalizedVideo({ ...options, ...resolveExportOptions(getExportPrefs(), options.inputProps.settings) })
}

/** The queue processor: plug into `new BatchPersonalizationQueue({ processor, concurrency })`. */
export function overlayVideoProcessor(o: OverlayBatchOptions): Processor<OverlayJobResult> {
  const now = o.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
  const gate = createRenderGate()
  const render = o.render ?? defaultRender
  return async (rec, ctx) => {
    ctx.onProgress('Resolving details…')
    const t0 = now()
    const prepared = prepareRecipientInput(o.template, rec, { mediaFor: o.mediaFor, imageAspects: o.imageAspects })
    const layoutMs = now() - t0
    if (ctx.signal.aborted) throw new Error('Cancelled.')

    ctx.onProgress('Loading fonts…')
    const t1 = now()
    const fonts = ensureBrandFonts(prepared.inputProps.settings.brandFonts)
    await fonts.done
    const fontMs = now() - t1
    if (ctx.signal.aborted) throw new Error('Cancelled.')

    return gate(ctx.signal, async () => {
      ctx.onProgress('Rendering…')
      const t2 = now()
      const result = await render({ inputProps: prepared.inputProps, signal: ctx.signal, onProgress: (p) => ctx.onProgress(`Rendering ${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`) })
      if (!result.ok) throw new Error(result.reason === 'cancelled' ? 'Cancelled.' : result.error)
      const videoKey = `${o.batchId}/${rec.id}.${result.extension}`
      await o.blobs.put(videoKey, result.blob)
      return { videoKey, bytes: result.blob.size, mimeType: result.mimeType, extension: result.extension, tokensResolved: prepared.tokensResolved, reflowed: prepared.reflowed, layoutMs: +layoutMs.toFixed(2), fontMs: +fontMs.toFixed(2), fontCacheHit: fonts.hit, renderMs: Math.round(now() - t2) }
    })
  }
}

/**
 * Object URLs for previewing/downloading finished videos. Every URL it hands out is tracked and revoked by `revoke(key)` / `revokeAll()`;
 * call `revokeAll()` when the batch panel closes so no finished file stays pinned in memory.
 */
export class BatchObjectUrls {
  private urls = new Map<string, string>()
  constructor(private blobs: Pick<AudioBlobStore, 'get'>, private api: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL) {}
  get openCount(): number { return this.urls.size }
  async urlFor(key: string): Promise<string | null> {
    const have = this.urls.get(key)
    if (have) return have
    const blob = await this.blobs.get(key)
    if (!blob) return null
    const url = this.api.createObjectURL(blob)
    this.urls.set(key, url)
    return url
  }
  revoke(key: string): void { const u = this.urls.get(key); if (u) { this.api.revokeObjectURL(u); this.urls.delete(key) } }
  revokeAll(): void { for (const u of this.urls.values()) this.api.revokeObjectURL(u); this.urls.clear() }
}
