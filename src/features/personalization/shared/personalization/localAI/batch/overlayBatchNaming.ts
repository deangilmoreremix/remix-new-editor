/**
 * File names for batch overlay videos. A naming pattern such as `{{business_name}}-promo` is resolved from each recipient's own profile,
 * made safe for every file system, and de-duplicated (`-2`, `-3`) so two recipients never overwrite each other when downloaded together.
 */
import type { BatchRecord } from './BatchPersonalizationQueue'

export const DEFAULT_NAME_PATTERN = '{{business_name}}'

/** Keeps letters and digits from any script (Arabic, CJK, accents), turns everything else into `-`, and bounds the length. */
export function safeFileStem(raw: string, max = 80): string {
  const s = raw.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return (s.length > max ? s.slice(0, max).replace(/-+$/g, '') : s) || 'video'
}

/** `{{business_name}}`, `{{name}}`, `{{n}}` (position, 1-based) and `{{id}}`. Unknown tokens are dropped (never written into a file name). */
export function resolveNamePattern(pattern: string, record: Pick<BatchRecord, 'id' | 'label' | 'profile'>, position: number): string {
  const vars = ((record.profile as { variables?: Record<string, unknown> } | undefined)?.variables ?? {}) as Record<string, unknown>
  const pick = (...keys: string[]) => keys.map((k) => vars[k]).find((v) => typeof v === 'string' && v.trim()) as string | undefined
  const values: Record<string, string> = {
    business_name: pick('businessName', 'business_name', 'company') ?? record.label ?? record.id,
    name: pick('firstName', 'first_name', 'name') ?? record.label ?? record.id,
    n: String(position),
    id: record.id,
  }
  return (pattern || DEFAULT_NAME_PATTERN).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k: string) => values[k.toLowerCase()] ?? '')
}

/** Final unique file names (with extension) for the given jobs, in order. */
export function batchFileNames(pattern: string, records: ReadonlyArray<Pick<BatchRecord, 'id' | 'label' | 'profile'>>, extensions: ReadonlyArray<string>): string[] {
  const seen = new Map<string, number>()
  return records.map((r, i) => {
    const stem = safeFileStem(resolveNamePattern(pattern, r, i + 1))
    const key = stem.toLowerCase()
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return `${n === 1 ? stem : `${stem}-${n}`}.${extensions[i] || 'mp4'}`
  })
}
