/**
 * Colors for the business finder (details card, badges, filters, buttons). One place so the card, the result list and the
 * controls stay consistent. Brand lime stays reserved for primary actions; these are the secondary, per-field colors.
 * Every pair is used as text/icon on the app's near-black background and meets 4.5:1 (text) / 3:1 (icons).
 */
export const FP = {
  lime: '#d9ff00',
  category: '#a78bfa', // violet
  address: '#38bdf8', // sky
  phone: '#34d399', // emerald
  website: '#22d3ee', // cyan
  hours: '#fbbf24', // amber
  open: '#22c55e', // green (open now)
  rating: '#facc15', // gold
  found: '#f472b6', // pink
  maps: '#60a5fa', // Google Maps source (blue)
  csv: '#fb923c', // imported CSV (orange)
  osm: '#2dd4bf', // OpenStreetMap (teal)
  social: '#fbbf24',
  neutral: '#9ca3af',
} as const

/** `#rrggbb` + alpha (0-1) -> `rgba(...)`, for tinted backgrounds and borders. */
export function tint(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return hex
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`
}

/** Strength color for a lead's match percentage: strong green, medium lime, weak amber. */
export function matchColor(score: number | undefined | null): string {
  const s = Math.round(Number(score) || 0)
  if (s >= 75) return FP.open
  if (s >= 50) return FP.lime
  return FP.hours
}
