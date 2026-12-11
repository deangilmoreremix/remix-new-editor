/**
 * What a person decided about each business in a bulk run: the photos they swapped and the plan they approved.
 * Kept in this browser, keyed by the business's website host, and only ever read back. A new run reads and keeps
 * it; nothing here is overwritten by discovery. Never holds anything but the person's own choices.
 */
import { hostOf } from './savedProfile'
import type { BusinessReview, PhotoView, SlotKey } from './bulkPrep'

const KEY = 'personalization.bulkReview.v1'
const SLOTS = new Set<SlotKey>(['logo', 'product-1', 'product-2', 'product-3', 'service', 'background', 'opening', 'closing'])
const MAX_BUSINESSES = 600

const https = (v: unknown): v is string => typeof v === 'string' && /^https:\/\//i.test(v) && v.length <= 600
const text = (v: unknown, n: number): string => (typeof v === 'string' ? v.slice(0, n) : '')

function cleanPhoto(v: unknown): PhotoView | null {
  if (!v || typeof v !== 'object') return null
  const p = v as Record<string, unknown>
  if (!https(p.url) || !https(p.sourcePage) || typeof p.refId !== 'string' || !p.refId) return null
  return {
    refId: text(p.refId, 80), url: p.url, sourcePage: p.sourcePage, label: text(p.label, 120) || 'Photo from the website',
    reasons: Array.isArray(p.reasons) ? p.reasons.filter((r): r is string => typeof r === 'string').slice(0, 3).map((r) => r.slice(0, 120)) : [],
    category: text(p.category, 30),
  }
}

export function cleanReview(v: unknown): BusinessReview {
  if (!v || typeof v !== 'object') return {}
  const r = v as Record<string, unknown>
  const out: BusinessReview = {}
  if (typeof r.approvedSig === 'string' && r.approvedSig) { out.approvedSig = r.approvedSig.slice(0, 400); out.approvedAt = text(r.approvedAt, 40) }
  if (r.overrides && typeof r.overrides === 'object') {
    const o: NonNullable<BusinessReview['overrides']> = {}
    for (const [k, val] of Object.entries(r.overrides as Record<string, unknown>)) {
      if (!SLOTS.has(k as SlotKey)) continue
      if (val === null) o[k as SlotKey] = null
      else { const photo = cleanPhoto(val); if (photo) o[k as SlotKey] = photo }
    }
    if (Object.keys(o).length > 0) out.overrides = o
  }
  return out
}

export function loadReviews(storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null): Record<string, BusinessReview> {
  try {
    const raw = storage?.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: Record<string, BusinessReview> = {}
    for (const [host, v] of Object.entries(parsed).slice(0, MAX_BUSINESSES)) out[host] = cleanReview(v)
    return out
  } catch { return {} }
}

export function saveReviews(all: Record<string, BusinessReview>, storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null): void {
  try {
    const entries = Object.entries(all).filter(([, r]) => r.approvedSig || (r.overrides && Object.keys(r.overrides).length > 0)).slice(0, MAX_BUSINESSES)
    storage?.setItem(KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch { /* storage full or blocked: choices last for this visit only */ }
}

export const reviewKey = (website: string | undefined | null): string => hostOf(website)
