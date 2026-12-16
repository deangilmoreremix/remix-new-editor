/**
 * Builds a personalized soundtrack from transcript variables: for each spoken variable, speak its resolved value with the local voice
 * and splice it over that part of the ORIGINAL audio. Audio outside the replaced ranges is the original, untouched.
 *
 * Transcript word times are approximate, so the cut points are snapped to the quietest moment near them (the old word is removed whole), the
 * generated speech has its silence trimmed (its length is the length of the words), and pauses are measured from the audio itself.
 * A new name is almost never as long as the old one ("John" -> "Samantha"), so the replacement is never forced into the old word's slot
 * (that cut names off). Instead, per variable:
 *   1. speak it at normal speed;
 *   2. if it is longer than the original word, let it use the real pauses around that word (keeping `minPauseSec` of each pause), so the
 *      audio after it keeps its timing;
 *   3. still too long: speed the speech up a little (up to `maxSpeedUp`, so it still sounds natural);
 *   4. still too long: insert the whole name anyway. Nothing is ever cut off; the audio after it moves later than the video by the
 *      excess, and that shift is reported in `driftSec` and `warnings` for the person to see.
 * A shorter replacement is padded with silence so later audio keeps its timing.
 */
import { renderReplacements, suggestSpeed, type RenderReport, type ReplacementEdit } from './audioReplacement'
import type { ReplacementSegment } from '../transcriptVariables'
import { energyFrames, quietRun, snapToValley, trimSilence } from './energy'

export interface SpokenClip { samples: Float32Array; sampleRate: number; durationSec: number }

export interface BuildInput {
  original: Float32Array
  sampleRate: number
  segments: readonly ReplacementSegment[]
  /** Resolved text to speak for a variable (e.g. "Sam" for firstName). Return null when it has no value. */
  valueFor: (variableKey: string) => string | null
  speak: (text: string, speed: number) => Promise<SpokenClip>
  /** Pause kept on each side of a replacement when it grows into the gap (seconds). */
  minPauseSec?: number
  /** Fastest speech used to avoid shifting later audio (1 = never speed up). */
  maxSpeedUp?: number
  crossfadeMs?: number
  signal?: AbortSignal
}

export interface BuildResult {
  samples: Float32Array
  sampleRate: number
  reports: RenderReport[]
  warnings: string[]
  /** Segments skipped because the variable had no value. */
  skipped: string[]
  /** Total seconds the audio after the edits is later (+) or earlier (-) than the original; 0 means everything after stays in sync. */
  driftSec: number
  /** Where each replacement sits in the ORIGINAL and in the PERSONALIZED audio (after snapping and growing into pauses), for before/after playback. */
  windows: CompareWindow[]
}

export interface CompareWindow {
  variable: string
  /** Seconds in the original audio that were replaced. */
  originalStart: number
  originalEnd: number
  /** Seconds in the personalized audio that hold the new speech. */
  personalizedStart: number
  personalizedEnd: number
}

export async function buildPersonalizedSoundtrack(inp: BuildInput): Promise<BuildResult> {
  const warnings: string[] = []
  const skipped: string[] = []
  const edits: ReplacementEdit[] = []
  const total = inp.original.length / inp.sampleRate
  const minPause = inp.minPauseSec ?? 0.06
  const maxSpeedUp = Math.max(1, inp.maxSpeedUp ?? 1.2)
  const ordered = [...inp.segments].sort((a, b) => a.start - b.start)
  const energy = energyFrames(inp.original, inp.sampleRate)
  let floor = 0

  for (const [i, seg] of ordered.entries()) {
    if (inp.signal?.aborted) throw new Error('Cancelled.')
    const text = inp.valueFor(seg.variable)
    if (!text || !text.trim()) { skipped.push(seg.variable); continue }

    // The transcript's times can be off by a tenth of a second or more: cut at the quietest moment near them so the old word is removed whole.
    const nextSeg = ordered[i + 1]
    // A boundary the person set is used exactly; otherwise it is a best guess snapped to the quietest moment nearby.
    let start = seg.manual ? Math.max(floor, seg.start) : Math.max(floor, snapToValley(energy, seg.start, 0.35, 0.06))
    let end = seg.manual ? Math.min(nextSeg ? nextSeg.start : total, seg.end) : Math.min(nextSeg ? nextSeg.start : total, snapToValley(energy, seg.end, 0.06, 0.2))
    if (end <= start) { start = seg.start; end = seg.end }

    const speakTrimmed = async (speed: number): Promise<SpokenClip> => {
      const c = await inp.speak(text, speed)
      const samples = trimSilence(c.samples, c.sampleRate)
      return { samples, sampleRate: c.sampleRate, durationSec: samples.length / c.sampleRate }
    }
    let clip = await speakTrimmed(1)
    const extra = clip.durationSec - (end - start)
    if (extra > 0) {
      // grow only into real silence measured from the audio, keeping a little of each pause
      const roomAfter = quietRun(energy, end, 1, Math.max(0, (nextSeg ? nextSeg.start : total) - end))
      const takeAfter = Math.min(extra, Math.max(0, roomAfter - minPause))
      end += takeAfter
      const roomBefore = quietRun(energy, start, -1, Math.max(0, start - floor))
      const takeBefore = Math.min(extra - takeAfter, Math.max(0, roomBefore - minPause))
      start -= takeBefore
    }

    const window = end - start
    if (clip.durationSec > window + 1e-3 && maxSpeedUp > 1) {
      const fit = suggestSpeed(clip.durationSec, window, { min: 1, max: maxSpeedUp })
      if (fit.speed > 1.02) clip = await speakTrimmed(fit.speed)
    }

    const longer = clip.durationSec - window
    const mode: ReplacementEdit['mode'] = longer > 1e-3 ? 'ripple' : 'fit'
    if (mode === 'ripple') warnings.push(`"${text}" is ${longer.toFixed(2)}s longer than the original words, so the audio after it is ${longer.toFixed(2)}s later than the video. Leave a longer pause after this part in the video, or use a shorter value.`)
    edits.push({ id: `${seg.variable}-${i}`, start, end, samples: clip.samples, sampleRate: clip.sampleRate, mode, crossfadeMs: inp.crossfadeMs ?? 20 })
    floor = end
  }

  const out = renderReplacements(inp.original, inp.sampleRate, edits)
  let shift = 0
  const windows: CompareWindow[] = edits.map((e, i) => {
    const r = out.reports[i]
    const w: CompareWindow = {
      variable: e.id.replace(/-\d+$/, ''), originalStart: e.start, originalEnd: e.end,
      personalizedStart: e.start + shift, personalizedEnd: e.start + shift + r.replacementSec,
    }
    shift += r.deltaSec
    return w
  })
  return {
    samples: out.samples, sampleRate: out.sampleRate, reports: out.reports, warnings: [...new Set(warnings)], skipped,
    driftSec: out.reports.reduce((a, r) => a + r.deltaSec, 0),
    windows,
  }
}
