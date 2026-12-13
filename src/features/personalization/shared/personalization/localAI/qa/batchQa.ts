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
  const summary = qaSummary(checks)
  const bad = checks.find((c) => c.status === 'fail')
  return { id: i.id, label: i.label ?? i.id, checks, summary, blocked: !summary.ok, ...(bad ? { firstProblem: `${bad.label}: ${bad.detail}` } : {}) }
}

export function qaForBatch(list: readonly BatchRecipientQaInput[]): { recipients: RecipientQa[]; blockedIds: string[]; ok: boolean } {
  const recipients = list.map(qaForRecipient)
  const blockedIds = recipients.filter((r) => r.blocked).map((r) => r.id)
  return { recipients, blockedIds, ok: blockedIds.length === 0 }
}
