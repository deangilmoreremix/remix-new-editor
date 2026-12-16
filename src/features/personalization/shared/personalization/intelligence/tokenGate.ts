/** Raw personalization placeholders ({{firstname}} and friends): find them, suggest honest fallback text, and replace on request. */
import { findUnresolvedTokens, resolveTokens } from './textIntel'

export interface TokenSource { layers: { text?: string; visible?: boolean }[]; brand?: Partial<Record<string, string | null | undefined>>; clientForm?: Record<string, unknown> }

/** Every distinct raw placeholder that would appear in the video or its text fields. */
export function collectTokens(src: TokenSource): string[] {
  const texts: string[] = []
  for (const l of src.layers ?? []) if (l.visible !== false && typeof l.text === 'string') texts.push(l.text)
  for (const v of Object.values(src.brand ?? {})) if (typeof v === 'string') texts.push(v)
  for (const v of Object.values(src.clientForm ?? {})) if (typeof v === 'string') texts.push(v)
  return [...new Set(texts.flatMap((t) => findUnresolvedTokens(t)))]
}

const norm = (t: string) => t.replace(/[{}\[\]<>%\s]/g, '').toLowerCase().replace(/[-_.]/g, '')

/**
 * A fallback worth offering for a placeholder, or '' when there is none (then the customer must type one). Only things that are
 * true: the details already entered, or a neutral greeting for a missing first name.
 */
export function suggestFallback(token: string, facts: { businessName?: string; phone?: string; website?: string; email?: string; location?: string }): string {
  const n = norm(token)
  if (['firstname', 'first', 'name', 'fullname', 'contact', 'contactname', 'recipient'].includes(n)) return 'there'
  if (['company', 'business', 'businessname', 'companyname'].includes(n)) return facts.businessName ?? ''
  if (n === 'phone' || n === 'phonenumber') return facts.phone ?? ''
  if (n === 'website' || n === 'url' || n === 'site') return facts.website ?? ''
  if (n === 'email') return facts.email ?? ''
  if (['city', 'location', 'town'].includes(n)) return (facts.location ?? '').split(',')[0]!.trim()
  return ''
}

/** `text` with one placeholder replaced; the others are left untouched. */
export function replaceToken(text: string, token: string, value: string): string {
  return resolveTokens(text, { [token]: value }).text
}

/** Everywhere a placeholder is used, so the customer can see what will change before it does. */
export function tokenUses(src: TokenSource, token: string): number {
  let n = 0
  const has = (t: unknown) => typeof t === 'string' && findUnresolvedTokens(t).includes(token)
  for (const l of src.layers ?? []) if (has(l.text)) n++
  for (const v of Object.values(src.clientForm ?? {})) if (has(v)) n++
  return n
}
