import type { BusinessProfileInput } from './contentPlan'

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : typeof v === 'string' && v.trim() ? v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean) : [])
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

/** Reads a stored brand in either naming style (camelCase in one app, snake_case in the other). Only what the brand holds is used. */
export function profileFromBrand(brand: Record<string, unknown> | null | undefined): BusinessProfileInput {
  const b = brand ?? {}
  const pick = (a: string, s: string): unknown => b[a] ?? b[s]
  return {
    name: text(pick('brandName', 'brand_name')) ?? text(b.name) ?? 'Your business',
    industry: text(b.industry),
    services: list(b.services).concat(list(pick('keyOfferings', 'key_offerings'))),
    products: list(b.products),
    audience: text(pick('targetAudience', 'target_audience')),
    tone: list(pick('toneOfVoice', 'tone_of_voice')),
    valueProposition: text(pick('valueProposition', 'value_proposition')),
    location: text(b.location),
    keyMessages: list(pick('keyMessages', 'key_messages')),
  }
}
