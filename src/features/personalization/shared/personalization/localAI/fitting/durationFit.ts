/**
 * Duration fitting: narration longer than its scene is handled by a configurable chain of strategies, in order, stopping at the first
 * that makes it fit. Required content (names, prices, URLs, CTA) is never cut: if the only way to fit is to cut it, the scene is
 * flagged for a person instead.
 */
export type FitStrategy = 'shorten' | 'trim-silence' | 'speed-up' | 'stretch' | 'extend-scene' | 'freeze-frame' | 'loop-broll' | 'flag'

export const DEFAULT_FIT_ORDER: readonly FitStrategy[] = ['shorten', 'trim-silence', 'speed-up', 'extend-scene', 'freeze-frame', 'flag']

export interface FitInput {
  /** Measured speech length (after silence trim if applicable). */
  speechSec: number
  /** Silence that could be removed without touching words. */
  trimmableSilenceSec: number
  sceneSec: number
  /** Scene locked to this length (fixed-duration mode). */
  sceneLocked: boolean
  /** Highest playback rate that still sounds natural. */
  maxSpeed: number
  /**
   * Highest pitch-preserving time-stretch of the finished audio (see lib/audio/timeStretch.js). Used by the 'stretch' strategy, which
   * only runs after 'speed-up' has used what the voice itself can do. Undefined or 1 = never stretch (the default for callers that
   * do not ask for it, so existing fits are unchanged).
   */
  maxStretch?: number
  /** Longest extension allowed for the scene. */
  maxExtendSec: number
  /** Can the visual be frozen / held on its last frame (false for talking-head). */
  canFreeze: boolean
  canLoopBroll: boolean
  /** A shorter script exists that keeps every protected token. */
  shorterScriptSec?: number
  order?: readonly FitStrategy[]
}

export interface FitStep { strategy: FitStrategy; detail: string }
export interface FitResult {
  fits: boolean
  playbackRate: number
  /** Pitch-preserving stretch to apply to the finished audio (1 = none). Separate from `playbackRate`, which re-speaks the line faster. */
  stretchRate: number
  sceneSec: number
  extendSec: number
  steps: FitStep[]
  /** Set when a person must decide. */
  warning?: string
  /** Use the shorter script. */
  useShorterScript: boolean
  silenceTrimmedSec: number
}

const EPS = 1e-3

export function fitNarration(i: FitInput): FitResult {
  const order = i.order ?? DEFAULT_FIT_ORDER
  let speech = i.speechSec
  let scene = i.sceneSec
  const r: FitResult = { fits: speech <= scene + EPS, playbackRate: 1, stretchRate: 1, sceneSec: scene, extendSec: 0, steps: [], useShorterScript: false, silenceTrimmedSec: 0 }
  if (r.fits) return r

  for (const s of order) {
    if (speech <= scene + EPS) break
    if (s === 'shorten' && i.shorterScriptSec != null && i.shorterScriptSec < speech) {
      r.useShorterScript = true; speech = i.shorterScriptSec
      r.steps.push({ strategy: s, detail: `Shorter script: ${speech.toFixed(2)}s.` })
    } else if (s === 'trim-silence' && i.trimmableSilenceSec > EPS) {
      const cut = Math.min(i.trimmableSilenceSec, speech - scene)
      speech -= cut; r.silenceTrimmedSec = cut
      r.steps.push({ strategy: s, detail: `Removed ${cut.toFixed(2)}s of silence.` })
    } else if (s === 'speed-up' && i.maxSpeed > 1) {
      const need = speech / scene
      const rate = Math.min(i.maxSpeed, need)
      if (rate > 1.001) {
        r.playbackRate = rate; speech = speech / rate
        r.steps.push({ strategy: s, detail: `Speed ${rate.toFixed(2)}x (limit ${i.maxSpeed}x).` })
      }
    } else if (s === 'stretch' && (i.maxStretch ?? 1) > 1) {
      const rate = Math.min(i.maxStretch as number, speech / scene)
      if (rate > 1.001) {
        r.stretchRate = rate; speech = speech / rate
        r.steps.push({ strategy: s, detail: `Stretched ${rate.toFixed(2)}x with the pitch kept (limit ${i.maxStretch}x).` })
      }
    } else if (s === 'extend-scene' && !i.sceneLocked && i.maxExtendSec > 0) {
      const add = Math.min(i.maxExtendSec, speech - scene)
      scene += add; r.extendSec += add
      r.steps.push({ strategy: s, detail: `Scene extended ${add.toFixed(2)}s.` })
    } else if (s === 'freeze-frame' && !i.sceneLocked && i.canFreeze) {
      const add = speech - scene
      scene += add; r.extendSec += add
      r.steps.push({ strategy: s, detail: `Last frame held ${add.toFixed(2)}s.` })
    } else if (s === 'loop-broll' && !i.sceneLocked && i.canLoopBroll) {
      const add = speech - scene
      scene += add; r.extendSec += add
      r.steps.push({ strategy: s, detail: `Approved B-roll looped for ${add.toFixed(2)}s.` })
    }
  }
  r.sceneSec = scene
  r.fits = speech <= scene + EPS
  if (!r.fits) {
    r.warning = `Narration is ${(speech - scene).toFixed(2)}s longer than the scene after every allowed adjustment. Shorten the script, allow a longer scene, or approve manually. Nothing was cut off.`
    r.steps.push({ strategy: 'flag', detail: r.warning })
  }
  return r
}
