/**
 * Turns a voiced line's timing into what the video composition draws: caption cues (with per-word times) and the moment each
 * brand layer should appear. Preview and export both read these, so they cannot disagree.
 *
 * Estimated timing is never applied automatically: it would place visuals by guesswork and look like verified sync.
 */
import type { CaptionCue } from '../../preview/captions'
import type { PreviewLayer, PreviewLayerKind } from '../../preview/types'
import type { SpeechTrackInfo } from '../../preview/audioMix'
import { visualCues, type CueTrigger } from '../alignment/alignNarration'

export interface BrandSpeechValues { businessName?: string; headline?: string; offer?: string; cta?: string; productName?: string; serviceName?: string; name?: string }

/** The words a layer should wait for. The first few words are enough to find the moment (a long CTA need not match to its last word). */
const PHRASE_WORDS = 3
const phraseFor = (kind: PreviewLayerKind, b: BrandSpeechValues): string => {
  const pick = (v?: string) => (v ?? '').trim().split(/\s+/).slice(0, PHRASE_WORDS).join(' ')
  switch (kind) {
    case 'businessName': case 'logo': return pick(b.businessName)
    case 'headline': return pick(b.headline)
    case 'offer': return pick(b.offer)
    case 'cta': return pick(b.cta)
    case 'productImage': return pick(b.productName)
    case 'serviceImage': return pick(b.serviceName)
    default: return ''
  }
}

/** Caption cues for a voiced line, in composition seconds (the track's `startSec` shifts them). One cue per sentence/phrase, with each word timed. */
export function speechCaptionCues(info: SpeechTrackInfo, trackStartSec: number, idPrefix = 'speech'): CaptionCue[] {
  const cues: CaptionCue[] = []
  let cur: SpeechTrackInfo['words'] = []
  const flush = () => {
    if (!cur.length) return
    cues.push({
      id: `${idPrefix}-${cues.length + 1}`,
      start: trackStartSec + cur[0].startSec,
      end: trackStartSec + cur[cur.length - 1].endSec,
      text: cur.map((w) => w.word).join(' '),
      words: cur.map((w) => ({ text: w.word, start: trackStartSec + w.startSec, end: trackStartSec + w.endSec })),
    })
    cur = []
  }
  info.words.forEach((w, i) => {
    cur.push(w)
    const next = info.words[i + 1]
    const sentenceEnd = /[.!?。！？]$/.test(w.word)
    if (sentenceEnd || cur.length >= 7 || (next && next.startSec - w.endSec > 0.6)) flush()
  })
  flush()
  return cues
}

export interface VisualSyncPlan {
  /** Layer changes to apply (frames in the composition). */
  patches: Array<{ layerId: string; startFrame: number }>
  /** Layers whose phrase was never spoken: left where they are, reported. */
  missing: string[]
  /** Why nothing was moved, when that is the case. */
  skipped?: string
}

export function planVisualSync(info: SpeechTrackInfo, layers: readonly PreviewLayer[], brand: BrandSpeechValues, trackStartSec: number, fps: number, opts: { leadSec?: number } = {}): VisualSyncPlan {
  if (!info.verified || info.source === 'estimated') return { patches: [], missing: [], skipped: 'The word timing is estimated, so visuals were not moved. Verify the timing to sync them to the speech.' }
  const triggers: CueTrigger[] = []
  for (const l of layers) {
    if (!l.visible) continue
    const phrase = phraseFor(l.kind, brand)
    if (phrase) triggers.push({ trigger: l.kind, layerId: l.id, phrase })
  }
  const { cues, missing } = visualCues(info.words, triggers, info.language, info.source, Number.MAX_SAFE_INTEGER, opts.leadSec ?? 0.08)
  return {
    patches: cues.map((c) => ({ layerId: c.layerId, startFrame: Math.max(0, Math.round((trackStartSec + c.startSec) * fps)) })),
    missing: missing,
  }
}
