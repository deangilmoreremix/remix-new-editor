/** Pure model for the Openverse audio picker: filters, search params, waveform data, favourites, rate-limit state. */
import type { OpenverseItem } from './openverseMedia'

export type AudioCategory = 'music' | 'sound-effect' | 'ambient'
export type AudioLength = 'any' | 'shortest' | 'short' | 'medium' | 'long'

export const AUDIO_CATEGORIES: Array<{ id: AudioCategory; label: string }> = [
  { id: 'music', label: 'Music' },
  { id: 'sound-effect', label: 'Sound effects' },
  { id: 'ambient', label: 'Ambient' },
]

/** Openverse's own length buckets (shortest under 30 s, short to 2 min, medium to 10 min, long beyond). */
export const AUDIO_LENGTHS: Array<{ id: AudioLength; label: string }> = [
  { id: 'any', label: 'Any length' },
  { id: 'shortest', label: 'Under 30 s' },
  { id: 'short', label: '30 s to 2 min' },
  { id: 'medium', label: '2 to 10 min' },
  { id: 'long', label: 'Over 10 min' },
]

/** Query and params for the /api/openverse/picker/audio/search proxy. Commercial licences are the proxy default and are sent explicitly. */
export function audioSearchParams(category: AudioCategory, length: AudioLength, editableOnly: boolean, query: string): { q: string; params: Record<string, string> } {
  const params: Record<string, string> = {}
  let q = query.trim()
  // Openverse has no "ambient" category: it is searched as a word within music.
  if (category === 'music') params.category = 'music'
  else if (category === 'sound-effect') params.category = 'sound_effect'
  else if (q && !/\bambient\b/i.test(q)) q = `${q} ambient`
  else if (!q) q = 'ambient'
  if (length !== 'any') params.length = length
  // Commercial use is always required (the proxy enforces it too). "Editable" narrows further to licences that allow changes (no ND).
  params.license_type = editableOnly ? 'commercial,modification' : 'commercial'
  return { q, params }
}

/** Filters a result list on the client: the hard rules (commercial) plus the optional ones. */
export function filterAudio(items: OpenverseItem[], opts: { commercialOnly: boolean; maxSeconds?: number; minSeconds?: number }): OpenverseItem[] {
  return items.filter((i) => {
    if (opts.commercialOnly && !i.commercialOk) return false
    if (i.duration !== undefined) {
      if (opts.maxSeconds !== undefined && i.duration > opts.maxSeconds) return false
      if (opts.minSeconds !== undefined && i.duration < opts.minSeconds) return false
    }
    return true
  })
}

export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const t = Math.floor(sec)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

// ---- waveform ----

export const WAVE_BARS = 64

/**
 * Bars in 0..1 from decoded audio: peak per bucket, normalised. Only ever called with real decoded samples.
 */
export function waveformFromChannel(data: ArrayLike<number>, bars = WAVE_BARS): number[] {
  const n = data.length
  if (!n) return Array(bars).fill(0)
  const out: number[] = []
  const size = Math.max(1, Math.floor(n / bars))
  for (let b = 0; b < bars; b += 1) {
    let peak = 0
    const end = Math.min(n, (b + 1) * size)
    for (let i = b * size; i < end; i += 1) peak = Math.max(peak, Math.abs(data[i]))
    out.push(peak)
  }
  const max = Math.max(...out) || 1
  return out.map((v) => v / max)
}

/**
 * Placeholder bars when the real audio cannot be decoded (the host blocks cross-origin fetches). They are a deterministic
 * function of the item id only: they say nothing about the sound and the UI labels them "Preview shape, not the audio".
 */
export function placeholderBars(id: string, bars = WAVE_BARS): number[] {
  let h = 2166136261
  for (let i = 0; i < id.length; i += 1) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
  const out: number[] = []
  for (let b = 0; b < bars; b += 1) {
    h ^= b + 1; h = Math.imul(h, 16777619) >>> 0
    out.push(0.25 + (h % 1000) / 1000 * 0.6)
  }
  return out
}

/** Decode with WebAudio when the file can be fetched cross-origin. Resolves null on any failure (CORS, size, codec, no AudioContext). */
export async function decodeWaveform(url: string, opts: { fetchImpl?: typeof fetch; signal?: AbortSignal; maxBytes?: number; AudioCtx?: typeof AudioContext } = {}): Promise<number[] | null> {
  const Ctx = opts.AudioCtx ?? (typeof window !== 'undefined' ? ((window as unknown as { AudioContext?: typeof AudioContext }).AudioContext) : undefined)
  if (!Ctx) return null
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, { signal: opts.signal })
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    if (buf.byteLength > (opts.maxBytes ?? 25_000_000)) return null
    const ctx = new Ctx()
    try {
      const audio = await ctx.decodeAudioData(buf)
      return waveformFromChannel(audio.getChannelData(0))
    } finally {
      void ctx.close?.()
    }
  } catch {
    return null
  }
}

// ---- favourites ----

export const FAVORITES_KEY = 'smartvideo.openverse.audioFavorites.v1'
const MAX_FAVORITES = 100

export function loadFavorites(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): OpenverseItem[] {
  try {
    const raw = storage?.getItem(FAVORITES_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter((x): x is OpenverseItem => !!x && typeof x.id === 'string' && typeof x.src === 'string' && /^https:\/\//i.test(x.src) && x.kind === 'audio').slice(0, MAX_FAVORITES)
  } catch { return [] }
}

export function toggleFavorite(current: OpenverseItem[], item: OpenverseItem, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): OpenverseItem[] {
  const has = current.some((f) => f.id === item.id)
  const next = has ? current.filter((f) => f.id !== item.id) : [item, ...current].slice(0, MAX_FAVORITES)
  try { storage?.setItem(FAVORITES_KEY, JSON.stringify(next)) } catch { /* private mode / quota: favourites just last this session */ }
  return next
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

// ---- rate limiting ----

export const DEFAULT_RETRY_SECONDS = 60

/** "Retry-After" is seconds or an HTTP date. Falls back to a minute (anonymous bursts were seen to clear within that). */
export function parseRetryAfter(value: string | null | undefined, now: number = Date.now()): number {
  if (!value) return DEFAULT_RETRY_SECONDS
  const n = Number(value)
  if (Number.isFinite(n) && n >= 0) return Math.min(3600, Math.max(1, Math.ceil(n)))
  const t = Date.parse(value)
  if (Number.isFinite(t)) return Math.min(3600, Math.max(1, Math.ceil((t - now) / 1000)))
  return DEFAULT_RETRY_SECONDS
}
