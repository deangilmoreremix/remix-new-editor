/**
 * Free, on-device translation providers behind one interface, and the choice between them.
 *
 *   1. the browser's own Translator (nothing to download here; only used when it already has the language pair),
 *   2. an OPUS-MT pair model (about 120 MB for one language pair, downloaded only for the pairs used),
 *   3. M2M100 (about 480 MB, one model for every pair it knows).
 *
 * Nothing here calls a paid service. A provider that cannot do a pair is never offered for it.
 */

export type TranslateStage = 'idle' | 'not-downloaded' | 'downloading' | 'initializing' | 'ready' | 'translating' | 'complete' | 'failed' | 'cancelled'
export interface TranslateStatus { stage: TranslateStage; provider?: string; progress?: number; bytesPerSec?: number; message?: string }
export interface TranslateRun { signal?: AbortSignal; onStatus?: (s: TranslateStatus) => void }

export type Availability = 'ready' | 'downloadable' | 'unavailable'
export interface TranslationProvider {
  id: 'browser' | 'opus-mt' | 'm2m100'
  label: string
  /** Approximate one-time download for this pair, in MB (0 when nothing is downloaded by this app). */
  sizeMB: (from: string, to: string) => number
  /** Roughly the memory the model needs while translating. */
  memoryMB: number
  availability: (from: string, to: string) => Promise<Availability>
  translate: (texts: string[], from: string, to: string, run: TranslateRun) => Promise<string[]>
  /**
   * How good this provider's output was measured to be for the pair, higher is better (default 1). Used to choose between providers that both
   * need a download; one that is already on the device always wins over one that is not.
   */
  quality?: (from: string, to: string) => number
}

/** Pairs with a published OPUS-MT ONNX checkpoint (Xenova/opus-mt-<from>-<to>), each checked to exist on the model hub. */
export const OPUS_PAIRS: ReadonlySet<string> = new Set([
  'en-es', 'en-fr', 'en-de', 'en-it', 'en-ru', 'en-zh', 'en-ar', 'en-hi', 'en-nl', 'en-sv', 'en-vi', 'en-id', 'en-uk', 'en-fi', 'en-da', 'en-cs', 'en-ro', 'en-hu',
  'es-en', 'fr-en', 'de-en', 'ja-en', 'zh-en', 'ar-en',
])
/** Pairs whose licence (CC BY 4.0) asks for credit wherever the translation is used; the others are Apache-2.0. Read from the model hub tags. */
export const OPUS_ATTRIBUTION: ReadonlySet<string> = new Set(['en-de', 'zh-en'])
export const opusAttribution = (from: string, to: string): string | undefined => (OPUS_ATTRIBUTION.has(`${from}-${to}`) ? `Translation: Helsinki-NLP OPUS-MT ${from}-${to} (CC BY 4.0)` : undefined)
export const opusModelId = (from: string, to: string) => `Xenova/opus-mt-${from}-${to}`
export const OPUS_SIZE_MB = 120
export const M2M100_SIZE_MB = 480

/** True when a transformers.js model is already in this browser's cache, so nothing needs downloading. */
export async function modelCached(modelId: string, cacheName = 'transformers-cache'): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false
    return (await (await caches.open(cacheName)).keys()).some((r) => r.url.includes(`/${modelId}/`))
  } catch { return false }
}

export interface SelectOptions {
  providers: readonly TranslationProvider[]
  from: string
  to: string
  /** Low-memory mode: leave out providers that need more than this many MB. */
  maxMemoryMB?: number
  /** Provider ids the person has turned off. */
  disabled?: readonly string[]
  /** How long to wait for a provider to say what it can do (default 2 s). */
  availabilityTimeoutMs?: number
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(fallback), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}
export interface Candidate { provider: TranslationProvider; availability: Availability; sizeMB: number }

/**
 * Providers that can do this pair, best first: ready now beats a download, then the better measured output, then the smaller download,
 * then the one that needs less memory. Browser-native comes first when it is ready.
 */
export async function rankProviders({ providers, from, to, maxMemoryMB, disabled = [], availabilityTimeoutMs = 2000 }: SelectOptions): Promise<Candidate[]> {
  const out: Candidate[] = []
  for (const provider of providers) {
    if (disabled.includes(provider.id)) continue
    if (maxMemoryMB !== undefined && provider.memoryMB > maxMemoryMB) continue
    let availability: Availability
    // a provider that never answers (a browser translator that hangs) counts as unavailable instead of freezing the window
    try { availability = await withTimeout(provider.availability(from, to), availabilityTimeoutMs, 'unavailable') } catch { availability = 'unavailable' }
    if (availability === 'unavailable') continue
    out.push({ provider, availability, sizeMB: availability === 'ready' ? 0 : provider.sizeMB(from, to) })
  }
  const rank = (c: Candidate) => (c.availability === 'ready' ? 0 : 1)
  const q = (c: Candidate) => c.provider.quality?.(from, to) ?? 1
  return out.sort((a, b) => rank(a) - rank(b) || q(b) - q(a) || a.sizeMB - b.sizeMB || a.provider.memoryMB - b.provider.memoryMB)
}

/** Turns the worker's real download progress into status events, with a measured speed (no simulated progress). */
export function statusFromProgress(provider: string, sizeMB: number, onStatus?: (s: TranslateStatus) => void) {
  let t0 = 0
  let lastP = 0
  return (p: { stage?: string; progress?: number }) => {
    const now = Date.now()
    const frac = Math.min(1, Math.max(0, p.progress ?? 0))
    if (p.stage === 'download') {
      if (!t0) t0 = now
      const sec = (now - t0) / 1000
      const bytesPerSec = sec > 0.5 && frac > lastP ? ((frac * sizeMB * 1e6) / sec) : undefined
      lastP = frac
      onStatus?.({ stage: frac >= 1 ? 'initializing' : 'downloading', provider, progress: frac, bytesPerSec })
    } else if (p.stage === 'process') onStatus?.({ stage: 'translating', provider, progress: frac })
  }
}
