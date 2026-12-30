/**
 * Speech cache for batch runs, keyed so that one recipient's audio can never be handed to another.
 *
 * The key covers everything that changes the sound: recipient + provider + model revision + voice + language + speed + pronunciation +
 * the resolved text. Two recipients with the same line still get separate entries (the recipient is part of the key), so a cached entry
 * is only ever reused for the same person after a retry, a resume or a re-run, never across people.
 *
 * What IS shared across recipients is the work that has nothing personal in it: the template analysis (source video size and length,
 * codec support) is done once for the batch. See `personalizedVideoBatch.ts`.
 */
import { SUPERTONIC_REVISION } from '../speech/providers/supertonicCore'

export interface SpeechKeyParts {
  recipientId: string
  provider: string
  modelRevision: string
  voice: string
  language: string
  speed: number
  pronunciation: string
  text: string
}

/** Pinned model revisions where the engine pins one; the others say plainly that the model is not pinned. */
export function modelRevisionFor(provider: string): string {
  switch (provider) {
    case 'multi': return `supertonic-3@${SUPERTONIC_REVISION}`
    case 'piper': return 'piper-voices@840e38a7e26d813bd6221b78cfbaefa3585b3f71+vits-web@vendored'
    case 'head': return 'headtts-kokoro-q8@package'
    case 'local': return 'kokoro-82m-q8@package'
    default: return `${provider}@unknown`
  }
}

export async function speechCacheKey(parts: SpeechKeyParts): Promise<string> {
  const json = JSON.stringify([parts.recipientId, parts.provider, parts.modelRevision, parts.voice, parts.language, parts.speed, parts.pronunciation, parts.text])
  const bytes = new TextEncoder().encode(json)
  if (globalThis.crypto?.subtle) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
  }
  // No SubtleCrypto (very old browser, insecure origin): FNV-1a x2 is not a hash for security, only a key, and the entry also stores the parts to compare.
  let a = 2166136261, b = 5381
  for (const c of bytes) { a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0 }
  return `f${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`
}

export interface CachedSpeech {
  wav: Blob
  durationSec: number
  /** Native word timing the voice reported itself (seconds), when it did. */
  nativeTiming?: unknown
  /** The key parts, stored so a weak-hash collision is detected rather than trusted. */
  parts: SpeechKeyParts
}

export interface SpeechKv {
  get(key: string): Promise<CachedSpeech | undefined>
  set(key: string, v: CachedSpeech): Promise<void>
  del(key: string): Promise<void>
  keys(): Promise<string[]>
}

export function memorySpeechKv(): SpeechKv {
  const m = new Map<string, CachedSpeech>()
  return { async get(k) { return m.get(k) }, async set(k, v) { m.set(k, v) }, async del(k) { m.delete(k) }, async keys() { return [...m.keys()] } }
}

export function idbSpeechKv(prefix = 'personalization-batch-speech:'): SpeechKv {
  const mem = memorySpeechKv()
  const usable = typeof indexedDB !== 'undefined'
  const kv = () => import('idb-keyval')
  return {
    async get(k) { if (!usable) return mem.get(k); try { return (await (await kv()).get<CachedSpeech>(prefix + k)) ?? (await mem.get(k)) } catch { return mem.get(k) } },
    async set(k, v) { if (!usable) return mem.set(k, v); try { await (await kv()).set(prefix + k, v) } catch { await mem.set(k, v) } },
    async del(k) { await mem.del(k); if (!usable) return; try { await (await kv()).del(prefix + k) } catch { /* ignore */ } },
    async keys() { if (!usable) return mem.keys(); try { return (await (await kv()).keys()).map(String).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)) } catch { return mem.keys() } },
  }
}

export interface SpeechCacheStats { hits: number; misses: number; stored: number }

const sameParts = (a: SpeechKeyParts, b: SpeechKeyParts) => JSON.stringify(a) === JSON.stringify(b)

export class SpeechCache {
  private stats: SpeechCacheStats = { hits: 0, misses: 0, stored: 0 }
  constructor(private kv: SpeechKv = idbSpeechKv(), private maxEntries = 400) {}

  async get(parts: SpeechKeyParts): Promise<{ key: string; hit: CachedSpeech | null }> {
    const key = await speechCacheKey(parts)
    const v = await this.kv.get(key)
    if (v && sameParts(v.parts, parts) && v.wav.size > 0) { this.stats.hits++; return { key, hit: v } }
    this.stats.misses++
    return { key, hit: null }
  }

  async put(key: string, v: CachedSpeech): Promise<void> {
    await this.kv.set(key, v)
    this.stats.stored++
    // Bounded: drop the oldest entries beyond the limit (insertion order of the key list).
    if (this.stats.stored % 20 === 0) {
      const keys = await this.kv.keys()
      for (const k of keys.slice(0, Math.max(0, keys.length - this.maxEntries))) await this.kv.del(k)
    }
  }

  /**
   * Deletes every cached line that was spoken for one of these recipients (the entry holds the spoken text, which has the person's name in it).
   * Used by "Clear batch", so nothing of a cleared batch's recipients stays in this browser. Returns how many entries were removed.
   */
  async purgeRecipients(ids: ReadonlySet<string>): Promise<number> {
    let removed = 0
    for (const k of await this.kv.keys()) {
      let v: CachedSpeech | undefined
      try { v = await this.kv.get(k) } catch { v = undefined }
      if (v && ids.has(v.parts?.recipientId)) { await this.kv.del(k); removed++ }
    }
    return removed
  }

  snapshot(): SpeechCacheStats & { hitRate: number } {
    const total = this.stats.hits + this.stats.misses
    return { ...this.stats, hitRate: total ? this.stats.hits / total : 0 }
  }
  resetStats() { this.stats = { hits: 0, misses: 0, stored: 0 } }
}
