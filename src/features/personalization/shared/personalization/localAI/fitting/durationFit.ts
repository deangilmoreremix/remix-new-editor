/**
 * Duration fitting: narration longer than its scene is handled by a configurable chain of strategies, in order, stopping at the first
 * that makes it fit. Required content (names, prices, URLs, CTA) is never cut: if the only way to fit is to cut it, the scene is
 * flagged for a person instead.
 */
export type FitStrategy = 'shorten' | 'trim-silence' | 'speed-up' | 'stretch' | 'extend-scene' | 'freeze-frame' | 'loop-broll' | 'adjust-transitions' | 'insert-imagery' | 'flag'

/**
 * The configured priority chain, each step used only if the previous ones could not fit the line:
 * shorten the wording (protected items stay) > trim silence > speed up (re-speak, natural limit) > stretch (pluggable, skipped until a
 * pitch-preserving stretcher is registered, see stretch.ts) > extend the eligible scene > freeze the last frame > loop approved B-roll > flag for a person.
 */
export const DEFAULT_FIT_ORDER: readonly FitStrategy[] = ['shorten', 'trim-silence', 'speed-up', 'stretch', 'extend-scene', 'freeze-frame', 'loop-broll', 'flag']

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
  /**
   * Seconds the closing transition (a fade out or a dissolve) could be shortened by without removing it. The line has to end before that transition
   * starts, so shortening it gives the line that much more room. Only the step 'adjust-transitions' uses it; it never changes the scene length.
   */
  transitionSlackSec?: number
  /** An approved business picture (logo, product shot, screenshot) the person chose may be shown for the extra seconds. */
  canInsertImagery?: boolean
  /** Pluggable pitch-preserving stretch of the finished audio (stretch.ts). Absent or `available: false`: the step is skipped and says so. */
  stretch?: { available: boolean; maxRate: number }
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
  /** How much shorter the closing transition was made (0 = left alone). */
  transitionTrimSec: number
  /** Seconds an approved picture is shown after the scene (0 = none). */
  imagerySec: number
  /** Steps that were in the order but could not run, with why (for example the stretcher is not installed). */
  skipped: FitStep[]
  /** What a person can do about an unresolved overflow; empty when it fits. */
  advice: string[]
}

const EPS = 1e-3

export function fitNarration(i: FitInput): FitResult {
  const order = i.order ?? DEFAULT_FIT_ORDER
  let speech = i.speechSec
  let scene = i.sceneSec
  const r: FitResult = { fits: speech <= scene + EPS, playbackRate: 1, stretchRate: 1, sceneSec: scene, extendSec: 0, steps: [], useShorterScript: false, silenceTrimmedSec: 0, transitionTrimSec: 0, imagerySec: 0, skipped: [], advice: [] }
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
    } else if (s === 'stretch') {
      // Limit: the window's own maxStretch (lib/audio/timeStretch.js), else a stretcher registered through stretch.ts.
      const lim = (i.maxStretch ?? 1) > 1 ? (i.maxStretch as number) : i.stretch?.available ? i.stretch.maxRate : 1
      if (lim <= 1) { r.skipped.push({ strategy: s, detail: 'Pitch-preserving stretch is not available here, so it was skipped.' }); continue }
      const rate = Math.min(lim, speech / scene)
      if (rate > 1.001) {
        r.stretchRate = rate; speech = speech / rate
        r.steps.push({ strategy: s, detail: `Stretched ${rate.toFixed(2)}x with the pitch kept (limit ${lim}x).` })
      }
    } else if (s === 'adjust-transitions' && (i.transitionSlackSec ?? 0) > EPS) {
      const gain = Math.min(i.transitionSlackSec as number, speech - scene)
      scene += gain; r.transitionTrimSec = gain
      r.steps.push({ strategy: s, detail: `Closing transition shortened by ${gain.toFixed(2)}s.` })
    } else if (s === 'insert-imagery' && !i.sceneLocked && i.canInsertImagery) {
      const add = speech - scene
      scene += add; r.extendSec += add; r.imagerySec = add
      r.steps.push({ strategy: s, detail: `Approved picture shown for ${add.toFixed(2)}s.` })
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
    const over = speech - scene
    r.advice = adviceFor(i, over, speech, scene, r.playbackRate * r.stretchRate)
    r.warning = `Narration is ${over.toFixed(2)}s longer than the scene after every allowed adjustment. Nothing was cut off. To fix it: ${r.advice.join(' Or ')}`
    r.steps.push({ strategy: 'flag', detail: r.warning })
  }
  return r
}

/** Concrete things a person can do about a line that is still too long, with the numbers that make each one work. */
function adviceFor(i: FitInput, overSec: number, speechSec: number, sceneSec: number, appliedRate: number): string[] {
  const out: string[] = []
  const needRate = (speechSec * appliedRate) / Math.max(0.01, sceneSec)
  const used = Math.max(1, i.maxSpeed) * ((i.maxStretch ?? 1) > 1 ? (i.maxStretch as number) : i.stretch?.available ? i.stretch.maxRate : 1)
  if (needRate > used + 0.005 && needRate <= 1.6) out.push(`raise the fastest speech speed to about ${(Math.ceil(needRate * 20 - 1e-9) / 20).toFixed(2)}x (it is ${used.toFixed(2)}x now; faster than 1.4x starts to sound hurried).`)
  if (i.sceneLocked) out.push(`unlock the scene so it may run about ${(Math.ceil(overSec * 10 - 1e-9) / 10).toFixed(1)}s longer (the length is fixed now).`)
  else if (i.maxExtendSec > 0 || overSec > 0) out.push(`allow the scene to run at least ${(Math.ceil(overSec * 10 - 1e-9) / 10).toFixed(1)}s longer${i.maxExtendSec > 0 ? ` (the limit is ${i.maxExtendSec.toFixed(1)}s)` : ''}.`)
  out.push(`shorten the line by about ${Math.max(1, Math.round((overSec / Math.max(0.01, speechSec)) * 100))}% (names, prices, web addresses and the call to action must stay).`)
  out.push('approve the overflow by hand if the line is allowed to run past the scene.')
  return out
}
