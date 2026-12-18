/**
 * Request handling for POST /api/bizintel/public-intel, shared by the Netlify function and the Next route.
 * Validates the body, applies a per-client rate limit, and runs the public-intel orchestration.
 */
import { runPublicIntel, type PublicIntelDeps, type PublicIntelInput, type PublicIntelResult } from './publicIntelCore'

export const MAX_FIELD = 2048
export const CLIENT_PER_MINUTE = 10
const clientHits = new Map<string, number[]>()

export function clientRateLimited(key: string, now: number, max = CLIENT_PER_MINUTE): boolean {
  const recent = (clientHits.get(key) ?? []).filter((t) => now - t < 60_000)
  if (recent.length >= max) { clientHits.set(key, recent); return true }
  recent.push(now)
  clientHits.set(key, recent)
  if (clientHits.size > 500) for (const [k, v] of clientHits) if (!v.some((t) => now - t < 60_000)) clientHits.delete(k)
  return false
}

export type HandlerResult = { status: number; body: PublicIntelResult | { ok: false; error: string } }

const str = (v: unknown, max = MAX_FIELD): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

export function parseInput(raw: unknown): PublicIntelInput | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'Invalid JSON body' }
  const b = raw as Record<string, unknown>
  for (const k of ['competitorUrl', 'ownUrl']) {
    const v = b[k]
    if (typeof v === 'string' && v.trim().length > MAX_FIELD) return { error: 'That web address is too long.' }
  }
  return {
    competitorUrl: str(b.competitorUrl), ownUrl: str(b.ownUrl), competitorBlueskyHandle: str(b.competitorBlueskyHandle, 253), ownBlueskyHandle: str(b.ownBlueskyHandle, 253),
    gdeltQuery: str(b.gdeltQuery, 200), ownText: str(b.ownText, 20_000),
  }
}

export async function handlePublicIntel(body: unknown, clientKey: string, deps: PublicIntelDeps): Promise<HandlerResult> {
  if (clientRateLimited(clientKey, deps.now())) return { status: 429, body: { ok: false, error: 'Too many requests. Wait a minute and try again.' } }
  const input = parseInput(body)
  if ('error' in input) return { status: 400, body: { ok: false, error: input.error } }
  const result = await runPublicIntel(input, deps)
  return result.ok ? { status: 200, body: result } : { status: 400, body: result }
}
