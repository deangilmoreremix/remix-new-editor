/**
 * Per-recipient quality summary for batch runs. Pure: the batch queue calls `qaForRecipient` once per resolved recipient (with the
 * text and, when it has them, the audio, timing and exported file) and shows `summary` / `blocked` next to the row, and
 * `qaForBatch` for the total. Nothing here reads or stores a recipient's text beyond the call.
 */
import { findUnresolvedTokens } from '../../intelligence/textIntel'
import { languageName } from '../../captions/scripts'
import { checkTranslation } from '../translation/quality'
import { qaSummary, runSpeechQa, type ProbeResult, type QaCheck } from './speechQa'
import type { SpeechTrackInfo } from '../../preview/audioMix'

export interface BatchRecipientQaInput {
  id: string
  /** Shown in the batch list. */
  label?: string
  /** Who this video is for. */
  name?: string
  business?: string
  /** Every text that reaches this recipient's video after personalization (overlay text, headline, CTA, the spoken script, captions). */
  texts: readonly string[]
  /** The spoken line, language and its measured timing, when there is a voiceover. */
  script?: string
  language?: string
  timing?: SpeechTrackInfo
  startSec?: number
  videoSec?: number
  samples?: Float32Array
  sampleRate?: number
  /** The exported file, once it exists. */
  probe?: ProbeResult | null
  planSec?: number
  /** Other values this recipient's video must carry (the offer and the call to action), when the line or the design uses them. */
  offer?: string
  cta?: string
  /** Every OTHER recipient of the same batch, so a value that belongs to someone else is caught in this video. */
  others?: ReadonlyArray<{ id: string; name?: string; business?: string }>
}

export interface RecipientQa {
  id: string
  label: string
  checks: QaCheck[]
  summary: ReturnType<typeof qaSummary>
  /** True when something must be fixed before this recipient's video is sent (a failed check). */
  blocked: boolean
  /** The first thing to fix, in words, for the row. */
  firstProblem?: string
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')

const wordIn = (hay: string, needle: string) => {
  const n = needle.trim()
  if (n.length < 3) return false
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'iu').test(hay)
}

/** A name or business cell that is plainly something else (an e-mail address, a web address, a bare number), or the same text in both: the columns were probably matched wrongly. */
export function mappingProblems(name?: string, business?: string): string[] {
  const out: string[] = []
  const looksLike = (v: string) => (/@/.test(v) ? 'an e-mail address' : /^(https?:\/\/|www\.)/i.test(v) ? 'a web address' : /^[\d\s().+-]{5,}$/.test(v) ? 'a number' : '')
  for (const [label, v] of [['name', name], ['business', business]] as const) { const w = v ? looksLike(v.trim()) : ''; if (w) out.push(`The ${label} "${(v ?? '').slice(0, 40)}" looks like ${w}.`) }
  if (name?.trim() && business?.trim() && name.trim().toLowerCase() === business.trim().toLowerCase()) out.push('The name and the business are the same text.')
  return out
}

export function qaForRecipient(i: BatchRecipientQaInput): RecipientQa {
  const checks: QaCheck[] = []
  const unresolved = [...new Set(i.texts.flatMap((t) => findUnresolvedTokens(t)))]
  checks.push(unresolved.length
    ? { id: 'tokens', label: 'Personalization filled in', status: 'fail', hard: true, detail: `Unresolved ${unresolved.join(', ')}.`, fix: 'Fill in the missing value for this recipient or use a fallback.' }
    : { id: 'tokens', label: 'Personalization filled in', status: 'pass', detail: `No {{tokens}} in ${i.texts.length} text${i.texts.length === 1 ? '' : 's'}.` })
  const has = (v: string) => i.texts.some((t) => norm(t).includes(norm(v)))
  if (i.business?.trim()) checks.push(has(i.business) ? { id: 'recipientBusiness', label: 'Business name appears', status: 'pass', detail: 'The business name is in the video text.' } : { id: 'recipientBusiness', label: 'Business name appears', status: 'fail', detail: `"${i.business}" is not in this recipient's video text.`, fix: 'Check the business name column and the template.' })
  if (i.name?.trim()) checks.push(has(i.name) ? { id: 'recipientName', label: 'Recipient name appears', status: 'pass', detail: 'The name is in the video text.' } : { id: 'recipientName', label: 'Recipient name appears', status: 'review', detail: `"${i.name}" is not in this recipient's video text; fine only if the video does not greet by name.` })
  if (i.script !== undefined) {
    if (i.language) {
      const q = checkTranslation(i.script, i.script, i.language)
      checks.push(q.ok ? { id: 'language', label: `Written in ${languageName(i.language)}`, status: 'pass', detail: 'The script uses the writing system of the chosen language.' } : { id: 'language', label: `Written in ${languageName(i.language)}`, status: 'warn', detail: q.problems.join(' '), fix: 'Check the translation for this recipient.' })
    }
    checks.push(...runSpeechQa({ script: i.script, timing: i.timing, startSec: i.startSec, sceneSec: i.videoSec, videoSec: i.videoSec, samples: i.samples, sampleRate: i.sampleRate, probe: i.probe ?? undefined, planSec: i.planSec }).filter((c) => c.id !== 'tokens'))
  } else if (i.probe) checks.push(...runSpeechQa({ script: '', probe: i.probe, planSec: i.planSec }).filter((c) => c.id !== 'tokens'))
  // This recipient's own values are all in this video, and nobody else's are.
  const own = [i.name, i.business, i.offer, i.cta].map((v) => v?.trim() ?? '').filter(Boolean)
  // Only who this recipient IS (name, business) excuses a shorter value of someone else ("Maple" inside "Maple Dental"); an offer or call to action that names another recipient's business is a leak.
  const identity = [i.name, i.business].map((v) => v?.trim() ?? '').filter(Boolean)
  const joined = i.texts.join(' \n ')
  const missingOwn = own.filter((v) => !has(v))
  const leaks = (i.others ?? []).flatMap((o) => ([['name', o.name], ['business', o.business]] as const)
    .map(([k, v]) => ({ who: o.id, kind: k, value: (v ?? '').trim() }))
    .filter((x) => x.value && !own.some((m) => m.toLowerCase() === x.value.toLowerCase()) && !identity.some((m) => norm(m).includes(norm(x.value))) && wordIn(joined, x.value)))
  if (i.texts.length) {
    checks.push(leaks.length
      ? { id: 'personalizedContent', label: 'Only this recipient’s content', status: 'fail', hard: true, detail: `This video contains ${leaks.slice(0, 3).map((l) => `another recipient’s ${l.kind} "${l.value}"`).join(', ')}.`, fix: 'Check the recipient’s row and the line for a value that belongs to someone else.' }
      : missingOwn.length
        ? { id: 'personalizedContent', label: 'Only this recipient’s content', status: 'warn', detail: `Not in this video’s text: ${missingOwn.map((v) => `"${v.slice(0, 40)}"`).join(', ')}. That is fine when the line and design do not use them.` }
        : { id: 'personalizedContent', label: 'Only this recipient’s content', status: 'pass', detail: `${own.length} of this recipient’s values appear; none from the other ${i.others?.length ?? 0} recipients.` })
  }
  const mp = mappingProblems(i.name, i.business)
  checks.push(mp.length
    ? { id: 'recipientMapping', label: 'Recipient columns matched correctly', status: 'warn', detail: mp.join(' '), fix: 'Check which column is matched to the name and to the business.' }
    : { id: 'recipientMapping', label: 'Recipient columns matched correctly', status: 'pass', detail: 'The name and business cells read as a name and a business.' })
  const summary = qaSummary(checks)
  const bad = checks.find((c) => c.status === 'fail')
  return { id: i.id, label: i.label ?? i.id, checks, summary, blocked: !summary.ok, ...(bad ? { firstProblem: `${bad.label}: ${bad.detail}` } : {}) }
}

export function qaForBatch(list: readonly BatchRecipientQaInput[]): { recipients: RecipientQa[]; blockedIds: string[]; ok: boolean } {
  const recipients = list.map(qaForRecipient)
  const blockedIds = recipients.filter((r) => r.blocked).map((r) => r.id)
  return { recipients, blockedIds, ok: blockedIds.length === 0 }
}
