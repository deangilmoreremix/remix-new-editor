/**
 * Cache for generated speech so a preview and an export of the same line never synthesize twice.
 * Backed by IndexedDB (idb-keyval) when available, otherwise memory only. The store is injectable for tests.
 * Cached audio never leaves the browser.
 */
export interface CachedAudio { samples: Float32Array; sampleRate: number }

export interface VoiceCacheStore {
  get(key: string): Promise<CachedAudio | undefined>
  set(key: string, value: CachedAudio): Promise<void>
  delete(key: string): Promise<void>
}

export function memoryStore(max = 64): VoiceCacheStore {
  const m = new Map<string, CachedAudio>()
  return {
    async get(k) { const v = m.get(k); if (v) { m.delete(k); m.set(k, v) } return v },
    async set(k, v) { m.delete(k); m.set(k, v); while (m.size > max) m.delete(m.keys().next().value as string) },
    async delete(k) { m.delete(k) },
  }
}

/** IndexedDB store; falls back to memory when IndexedDB is missing or blocked (private mode). */
export function idbStore(prefix = 'personalization-voice:'): VoiceCacheStore {
  const fallback = memoryStore()
  let kv: Promise<typeof import('idb-keyval') | null> | null = null
  const load = () => (kv ??= import('idb-keyval').catch(() => null))
  const usable = typeof indexedDB !== 'undefined'
  return {
    async get(k) { if (!usable) return fallback.get(k); try { const m = await load(); return m ? await m.get<CachedAudio>(prefix + k) : fallback.get(k) } catch { return fallback.get(k) } },
    async set(k, v) { if (!usable) return fallback.set(k, v); try { const m = await load(); if (m) await m.set(prefix + k, v); else await fallback.set(k, v) } catch { await fallback.set(k, v) } },
    async delete(k) { await fallback.delete(k); if (!usable) return; try { const m = await load(); await m?.del(prefix + k) } catch { /* ignore */ } },
  }
}

/** FNV-1a 53-bit-ish hash of the synthesis inputs (not security sensitive). */
export function cacheKey(parts: { model: string; voice: string; speed: number; text: string }): string {
  const s = JSON.stringify([parts.model, parts.voice, Math.round(parts.speed * 100), parts.text])
  let h1 = 0x811c9dc5, h2 = 0xdeadbeef
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519) }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}-${s.length}`
}
