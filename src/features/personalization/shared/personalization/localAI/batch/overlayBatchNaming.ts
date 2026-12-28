/**
 * File names for batch overlay videos. A naming pattern such as `{{business_name}}-promo` is resolved from each recipient's own profile,
 * made safe for every file system, and de-duplicated (`-2`, `-3`) so two recipients never overwrite each other when downloaded together.
 */
import type { BatchRecord } from './BatchPersonalizationQueue'
import { asciiFileStem, safeFileStem, uniqueStems } from '../../downloadFileName'

export const DEFAULT_NAME_PATTERN = '{{business_name}}'

export { safeFileStem }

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

/**
 * Final unique file names (with extension) for the given jobs, in order. The names go to `<a download>`, where Chromium turns a name with any non-ASCII
 * character into `download`, so they are ASCII: accents lose their marks, other scripts get a short hash of the name (`asciiFileStem`). An ASCII name is unchanged.
 */
export function batchFileNames(pattern: string, records: ReadonlyArray<Pick<BatchRecord, 'id' | 'label' | 'profile'>>, extensions: ReadonlyArray<string>): string[] {
  const stems = uniqueStems(records.map((r, i) => asciiFileStem(resolveNamePattern(pattern, r, i + 1))))
  return stems.map((stem, i) => `${stem}.${extensions[i] || 'mp4'}`)
}
