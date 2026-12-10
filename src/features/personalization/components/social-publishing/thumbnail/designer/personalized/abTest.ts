/**
 * Consistent A/B assignment and honest result reporting. Assignment is a hash of (campaign, contact), so the same
 * contact always gets the same variant. Results report counts and the observed rate with a Wilson interval and say so
 * when the sample is too small to conclude anything. Email-image proxy loads are not human impressions and are not counted as such.
 */
export function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}

/** The same (campaign, contact) always maps to the same variant index. */
export function assignVariant(campaignId: string, contactKey: string, variants: number): number {
  if (variants <= 1) return 0
  return hash32(`${campaignId}\u0000${contactKey}`) % variants
}

export interface VariantStats { id: string; sent: number; clicks: number; played?: number; buttonClicks?: number; leads?: number }
export interface VariantResult extends VariantStats { rate: number | null; low: number | null; high: number | null }
export interface AbReport { variants: VariantResult[]; verdict: 'not-enough-data' | 'no-clear-difference' | 'difference-observed'; note: string }

/** Wilson score interval for a rate (z = 1.96). */
export function wilson(successes: number, n: number): { low: number; high: number } | null {
  if (n <= 0) return null
  const z = 1.96, p = successes / n, d = 1 + (z * z) / n
  const c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return { low: Math.max(0, (c - m) / d), high: Math.min(1, (c + m) / d) }
}

export const MIN_SAMPLE_PER_VARIANT = 100

export function reportAb(stats: VariantStats[]): AbReport {
  const variants: VariantResult[] = stats.map((s) => { const w = wilson(s.clicks, s.sent); return { ...s, rate: s.sent > 0 ? s.clicks / s.sent : null, low: w?.low ?? null, high: w?.high ?? null } })
  const small = variants.some((v) => v.sent < MIN_SAMPLE_PER_VARIANT)
  if (small) return { variants, verdict: 'not-enough-data', note: `Each variant needs at least ${MIN_SAMPLE_PER_VARIANT} sends before the numbers mean much. These are observed counts, not a conclusion.` }
  const sorted = [...variants].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))
  const [a, b] = sorted
  const separated = a && b && a.low !== null && b.high !== null && a.low > b.high
  return separated
    ? { variants, verdict: 'difference-observed', note: `${a.id} had a higher click rate and the intervals do not overlap. This is observed in this sample; other factors (timing, list) can also differ.` }
    : { variants, verdict: 'no-clear-difference', note: 'The intervals overlap, so the data does not show a clear difference.' }
}
