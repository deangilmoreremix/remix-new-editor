/**
 * Export a discovered business profile as JSON or CSV (item 43). Every fact keeps its source page, method and
 * confidence, so the file is a record of where each claim came from. Pure; the panel does the download.
 */
import type { BeamBusinessProfile } from './beamProfileContent'

type Row = { section: string; text: string; detail: string; source_url: string; method: string; confidence: string }

/** A cell that starts with = + - @ (or tab/CR) would run as a formula in Excel/Sheets. Prefix it with a quote. */
const safeCell = (v: unknown): string => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim()
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t
}
const csvCell = (v: unknown): string => `"${safeCell(v).replace(/"/g, '""')}"`

export function profileRows(profile: BeamBusinessProfile | null | undefined): Row[] {
  if (!profile) return []
  const rows: Row[] = []
  const meta = (it: { source_url?: string; method?: string; confidence?: number }) => ({
    source_url: it.source_url ?? '', method: it.method ?? '', confidence: it.confidence == null ? '' : String(it.confidence),
  })
  const add = (section: string, text: unknown, detail: unknown, it: { source_url?: string; method?: string; confidence?: number }) =>
    rows.push({ section, text: String(text ?? ''), detail: String(detail ?? ''), ...meta(it) })
  for (const p of profile.products ?? []) add('product', p.name, p.price, p)
  for (const p of profile.services ?? []) add('service', p.name, p.description, p)
  for (const o of profile.offers ?? []) add('offer', o.text, o.valid_until ? `valid until ${o.valid_until}` : '', o)
  for (const c of profile.ctas ?? []) add('call_to_action', c.text, `${c.intent}: ${c.url}`, c)
  for (const t of profile.testimonials ?? []) add('testimonial', t.text, t.author, t)
  for (const s of profile.selling_points ?? []) add('selling_point', s.text, s.kind, s)
  for (const f of profile.faqs ?? []) add('faq', f.question, f.answer, f)
  for (const e of profile.events ?? []) add('event', e.name, [e.start_date, e.location].filter(Boolean).join(' · '), e)
  for (const h of profile.opening_hours ?? []) add('hours', h.day, [h.open, h.close].filter(Boolean).join('–'), h)
  for (const l of profile.locations ?? []) add('location', l.name || l.address, [l.address, l.phone].filter(Boolean).join(' · '), l)
  return rows
}

const HEADER = ['section', 'text', 'detail', 'source_url', 'method', 'confidence'] as const

export function profileToCsv(profile: BeamBusinessProfile | null | undefined): string {
  const lines = [HEADER.join(',')]
  for (const r of profileRows(profile)) lines.push(HEADER.map((k) => csvCell(r[k])).join(','))
  return lines.join('\r\n') + '\r\n'
}

export function profileToJson(profile: BeamBusinessProfile | null | undefined, exportedAt: Date = new Date()): string {
  return JSON.stringify({ exportedAt: exportedAt.toISOString(), note: 'Facts quoted from the business website; each row names its source page.', profile: profile ?? null }, null, 2)
}

/** A download file name from the business name: letters, digits and dashes only. */
export const exportFileName = (name: string | null | undefined, ext: 'csv' | 'json'): string =>
  `${(name ?? 'business').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'business'}-profile.${ext}`
