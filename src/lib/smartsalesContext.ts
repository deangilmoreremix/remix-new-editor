import { encodeDiscovered } from './smartsales/discovered'

// The practice context a deep link carries into the SmartSales AI pod (ported from the reference SmartSalesPage.js).
// Only known keys, only non-empty strings (numeric scenario ids are accepted and stringified), each capped at 200 characters.
// Used by the studio (to build the request) AND by /api/smartsales/session (to validate it again: the browser is not trusted).
export const CONTEXT_KEYS = [
  'source', 'businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'difficulty', 'lessonId', 'scenarioId',
  // The 40-scenario registry (src/data/smartsales/salesScenarios.js): its scenario id and a training deal size. `scenarioId` stays the pod's own integer id.
  'playbookId', 'dealValue',
] as const
export type PracticeContextKey = (typeof CONTEXT_KEYS)[number]
// `discovered` rides next to the keys: compact JSON of the facts the studio already found (see ./smartsales/discovered.ts). It has its
// own caps, so it never eats the 1000-character budget of the ids above.
export type PracticeContext = Partial<Record<PracticeContextKey, string>> & { discovered?: string }

export const CONTEXT_VALUE_MAX = 200
export const CONTEXT_TOTAL_MAX = 1000

export function practiceContext(params: unknown = {}): PracticeContext {
  const out: PracticeContext = {}
  if (!params || typeof params !== 'object' || Array.isArray(params)) return out
  const src = params as Record<string, unknown>
  let total = 0
  for (const key of CONTEXT_KEYS) {
    const raw = Object.prototype.hasOwnProperty.call(src, key) ? src[key] : undefined
    const value = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw
    if (typeof value !== 'string' || !value.trim()) continue
    // eslint-disable-next-line no-control-regex
    const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, CONTEXT_VALUE_MAX)
    if (!clean) continue
    total += clean.length
    if (total > CONTEXT_TOTAL_MAX) break
    out[key] = clean
  }
  // The pod ignores a context with no source, so do not send one.
  if (!out.source) return {}
  const discovered = encodeDiscovered(src.discovered)
  if (discovered) out.discovered = discovered
  return out
}

export function withContext(baseUrl: string, context: PracticeContext = {}): string {
  const url = new URL(baseUrl)
  for (const [key, value] of Object.entries(context)) url.searchParams.set(key, value as string)
  return url.toString()
}
