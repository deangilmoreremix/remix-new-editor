/**
 * A spoken line remembers which personal details it says (name, business, price, web address, offer, call to action). When one of those
 * details changes afterwards, the line is out of date: this rewrites only the sentences that say the old detail, with the new one.
 * Nothing else in the line is touched, and a detail that is now empty is never removed from the sentence (the person decides that).
 */
import type { ExpectedSpoken } from '../qa/transcriptDiff'

export interface DetailChange { key: keyof ExpectedSpoken; from: string; to: string }
export interface RefreshedScript { script: string; changes: DetailChange[]; changedSentences: string[] }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const norm = (s: string) => s.trim().replace(/\s+/g, ' ')
const KEYS: ReadonlyArray<keyof ExpectedSpoken> = ['business', 'name', 'price', 'url', 'cta', 'offer', 'product', 'service']

/** The details that changed and that the line really says. */
export function staleDetails(script: string, was: ExpectedSpoken | undefined, now: ExpectedSpoken | undefined): DetailChange[] {
  if (!was || !now) return []
  const out: DetailChange[] = []
  for (const key of KEYS) {
    const from = norm(was[key] ?? '')
    const to = norm(now[key] ?? '')
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue
    if (new RegExp(`(?<![\\p{L}\\p{N}])${esc(from)}(?![\\p{L}\\p{N}])`, 'iu').test(script)) out.push({ key, from, to })
  }
  return out
}

export function refreshScript(script: string, was: ExpectedSpoken | undefined, now: ExpectedSpoken | undefined): RefreshedScript {
  const changes = staleDetails(script, was, now)
  if (!changes.length) return { script, changes: [], changedSentences: [] }
  // longer old values first, and each replacement is parked so a new value is never rewritten again by a later change
  const ordered = [...changes].sort((a, b) => b.from.length - a.from.length)
  const parked: string[] = []
  let next = script
  for (const c of ordered) {
    next = next.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(c.from)}(?![\\p{L}\\p{N}])`, 'giu'), () => { parked.push(c.to); return `\uE000${parked.length - 1}\uE001` })
  }
  next = next.replace(/\uE000(\d+)\uE001/g, (_m, i) => parked[Number(i)])
  const split = (s: string) => s.split(/(?<=[.!?。！？])\s+/).filter(Boolean)
  const before = split(script)
  const after = split(next)
  const changedSentences = after.length === before.length ? after.filter((s, i) => s !== before[i]) : after.filter((s) => !before.includes(s))
  return { script: next, changes, changedSentences }
}
