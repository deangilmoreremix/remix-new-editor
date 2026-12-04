/**
 * Ideas drawn from keywords. Keywords come only from what the customer already wrote (their details, offer and, when there are
 * captions, the transcript), so every suggestion is made of their own words: a tagline from their own terms, a layout that fits
 * the kind of thing they describe, and the words worth emphasising in captions. Nothing is invented.
 */
import { extractKeywords } from './transcriptIntel'
import type { PreviewLayoutId } from '../preview/types'

const THEMES: { layout: PreviewLayoutId; label: string; words: RegExp }[] = [
  { layout: 'product-showcase', label: 'Product showcase', words: /\b(product|products|shop|store|menu|collection|order|buy|sale|flavou?r|handmade|gift|merch|wine|coffee|pizza|bakery|jewelry|clothing|boutique|retail)\b/i },
  { layout: 'service-promotion', label: 'Service promotion', words: /\b(service|services|repair|cleaning|plumb|electric|consult|clinic|dental|salon|spa|massage|lawn|install|appointment|booking|coach|tutor|lawyer|agency|contractor)\b/i },
  { layout: 'special-offer', label: 'Special offer', words: /\b(offer|deal|discount|coupon|promo|promotion|special|% off|save)\b/i },
]

export interface KeywordIdeas { keywords: string[]; tagline: string | null; layouts: { layout: PreviewLayoutId; label: string; because: string }[]; emphasize: string[] }

export function keywordIdeas(sources: { details?: string; transcript?: string }): KeywordIdeas {
  const text = [sources.details, sources.transcript].filter(Boolean).join('. ')
  const keywords = extractKeywords(text, 8).filter((k) => !k.includes(' ') || text.toLowerCase().includes(k))
  const single = keywords.filter((k) => !k.includes(' ')).slice(0, 3)
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)
  const tagline = single.length >= 2 ? `${single.slice(0, -1).map(cap).join(', ')} & ${cap(single.at(-1)!)}` : null
  const layouts = THEMES.flatMap((t) => { const hit = (text.match(new RegExp(t.words.source, 'gi')) ?? []).map((m) => m.toLowerCase()); return hit.length ? [{ layout: t.layout, label: t.label, because: `you mention ${[...new Set(hit)].slice(0, 3).join(', ')}` }] : [] })
  return { keywords, tagline, layouts, emphasize: keywords.slice(0, 5) }
}
