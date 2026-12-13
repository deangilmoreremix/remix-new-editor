/**
 * SpeechProviderRegistry: knows every free speech engine and picks the best one for a request. The answer is derived from the real
 * capabilities of the provider, voice and this browser, never from a static promise. Paid providers (OpenAI, MiniMax) are not in this
 * registry and cannot be chosen by it: free local generation never silently becomes a paid call.
 */
import type { SpeechCapabilities, SpeechProvider, SpeechVoice, ExecutionEnv } from './SpeechProvider'
import type { BrowserCapabilities } from './browserCapabilities'

export interface SelectNeeds {
  wordTimestamps?: boolean
  phonemeTimestamps?: boolean
  visemes?: boolean
  speed?: boolean
  pronunciation?: boolean
}

export interface SelectRequest {
  /** BCP-47 ('es-MX') or bare ('es'). A bare language matches any region. */
  language: string
  voice?: string
  needs?: SelectNeeds
  /** Restrict to a provider the user picked. */
  providerId?: string
  /** Only engines already downloaded (avoid triggering a download). */
  installedOnly?: boolean
}

export interface Selection { provider: SpeechProvider; voice: SpeechVoice; env: ExecutionEnv; reasons: string[] }
export type SelectResult = { ok: true; selection: Selection } | { ok: false; reason: string }

export const langMatches = (voiceLang: string, wanted: string): boolean => {
  const a = voiceLang.toLowerCase(), b = wanted.toLowerCase()
  return a === b || (!b.includes('-') && a.split('-')[0] === b)
}

/** Best environment the browser can actually run for this provider. */
export function pickEnv(p: SpeechProvider, caps: BrowserCapabilities): ExecutionEnv | null {
  for (const e of p.environments) {
    if (e === 'webgpu' && caps.webgpu) return e
    if (e === 'wasm' && caps.wasm) return e
    if (e === 'worker') continue // optional paid-compute worker path is never auto-selected
  }
  return null
}

/** Capabilities after merging the provider's with a voice's own limits. */
export function effectiveCapabilities(p: SpeechProvider, v: SpeechVoice): SpeechCapabilities {
  return { ...p.capabilities, ...(v.capabilities ?? {}) }
}

export function supportsNeeds(c: SpeechCapabilities, n: SelectNeeds): string | null {
  if (n.wordTimestamps && !c.wordTimestamps) return 'no word timestamps'
  if (n.phonemeTimestamps && !c.phonemeTimestamps) return 'no phoneme timestamps'
  if (n.visemes && !c.visemes) return 'no visemes'
  if (n.speed && !c.speed) return 'no speed control'
  if (n.pronunciation && !c.pronunciation) return 'no pronunciation control'
  return null
}

const RANK: Record<SpeechProvider['status'], number> = { production: 0, experimental: 1, research: 9, blocked: 9 }

export class SpeechProviderRegistry {
  private providers = new Map<string, SpeechProvider>()
  constructor(private getCaps: () => BrowserCapabilities) {}

  register(p: SpeechProvider): this { this.providers.set(p.id, p); return this }
  get(id: string): SpeechProvider | undefined { return this.providers.get(id) }
  list(): SpeechProvider[] { return [...this.providers.values()] }

  /** Providers whose status allows use in the product (never research/blocked). */
  usable(): SpeechProvider[] { return this.list().filter((p) => RANK[p.status] < 9) }

  /** Every language any usable provider can speak, from the providers' own voice lists. */
  languages(): string[] {
    return [...new Set(this.usable().flatMap((p) => p.languages()))].sort()
  }

  voicesFor(language: string): Array<{ provider: SpeechProvider; voice: SpeechVoice }> {
    return this.usable().flatMap((p) => p.listVoices().filter((v) => langMatches(v.language, language)).map((voice) => ({ provider: p, voice })))
  }

  async select(req: SelectRequest): Promise<SelectResult> {
    const caps = this.getCaps()
    const needs = req.needs ?? {}
    const skipped: string[] = []
    const candidates: Array<{ provider: SpeechProvider; voice: SpeechVoice; env: ExecutionEnv; score: number }> = []

    for (const p of this.usable()) {
      if (req.providerId && p.id !== req.providerId) continue
      const env = pickEnv(p, caps)
      if (!env) { skipped.push(`${p.name}: cannot run in this browser`); continue }
      if (req.installedOnly && !(await p.isInstalled())) { skipped.push(`${p.name}: not downloaded`); continue }
      const voices = p.listVoices().filter((v) => langMatches(v.language, req.language) && (!req.voice || v.id === req.voice))
      if (!voices.length) { skipped.push(`${p.name}: no ${req.language} voice${req.voice ? ` "${req.voice}"` : ''}`); continue }
      for (const voice of voices) {
        const why = supportsNeeds(effectiveCapabilities(p, voice), needs)
        if (why) { skipped.push(`${p.name}/${voice.id}: ${why}`); continue }
        // Prefer: production over experimental, native timestamps, WebGPU, smaller download.
        const c = effectiveCapabilities(p, voice)
        const score = RANK[p.status] * 100 + (c.wordTimestamps === 'native' ? 0 : c.wordTimestamps ? 10 : 20) + (env === 'webgpu' ? 0 : 5) + Math.min(4, p.model.downloadMB / 500)
        candidates.push({ provider: p, voice, env, score })
      }
    }
    if (!candidates.length) {
      return { ok: false, reason: `No free local voice can do this in this browser${skipped.length ? ` (${skipped.slice(0, 4).join('; ')})` : ''}.` }
    }
    candidates.sort((a, b) => a.score - b.score)
    const best = candidates[0]
    return { ok: true, selection: { provider: best.provider, voice: best.voice, env: best.env, reasons: [`${best.provider.name} on ${best.env}`] } }
  }
}
