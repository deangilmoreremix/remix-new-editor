/**
 * Audio replacement: swap a selected spoken segment of the original track for personalized speech.
 * Pure sample-level logic (testable without a browser); a Web Audio / mediabunny layer feeds it decoded samples and encodes the result.
 *
 * Independent of lip sync: it only edits audio. It cannot separate speech from music in a mixed track; replacing a segment
 * replaces EVERYTHING in that time range of the track you give it (see `warnMixed`).
 *
 * Duration reconciliation never resamples (no pitch change). Choose:
 *   'ripple' insert the replacement whole; later audio moves (the result is longer/shorter; the caller must shift video/captions),
 *   'fit'    keep the original slot length: pad with silence if shorter, fade out and trim if longer.
 * To avoid trimming, use `suggestSpeed` and regenerate the speech slightly faster/slower.
 */
export interface ReplacementEdit {
  id: string
  /** Seconds in the ORIGINAL track. */
  start: number
  end: number
  /** Replacement audio (mono samples at `sampleRate`). */
  samples: Float32Array
  sampleRate: number
  mode: 'ripple' | 'fit'
  /** Linear gain applied to the replacement. */
  gain?: number
  /** Shift the replacement later (+) or earlier (-) inside the slot, in ms. */
  offsetMs?: number
  /** Replacement is trimmed from its own start/end, in ms, before placement. */
  trimStartMs?: number
  trimEndMs?: number
  /** Crossfade length at each seam, in ms. */
  crossfadeMs?: number
}

export interface RenderReport {
  editId: string
  originalSlotSec: number
  replacementSec: number
  /** Output duration change caused by this edit (seconds; 0 for 'fit'). */
  deltaSec: number
  /** 'fit' only: the replacement was longer than the slot and its tail was cut. */
  truncated: boolean
  /** 'fit' only: silence was added to fill the slot. */
  padded: boolean
}

export interface RenderResult { samples: Float32Array; sampleRate: number; reports: RenderReport[] }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Linear resample to `rate`, only used to bring a replacement to the track's rate (never to change duration). */
export function resampleLinear(src: Float32Array, from: number, to: number): Float32Array {
  if (from === to || !src.length) return src
  const n = Math.max(1, Math.round((src.length * to) / from))
  const out = new Float32Array(n)
  const ratio = (src.length - 1) / Math.max(1, n - 1)
  for (let i = 0; i < n; i++) {
    const x = i * ratio, i0 = Math.floor(x), i1 = Math.min(src.length - 1, i0 + 1), f = x - i0
    out[i] = src[i0] * (1 - f) + src[i1] * f
  }
  return out
}

/** Equal-power-ish linear crossfade length helper. */
const fadeOut = (buf: Float32Array, n: number) => { const L = buf.length; for (let i = 0; i < Math.min(n, L); i++) buf[L - 1 - i] *= i / n }

/** Prepare the replacement: resample, trim, gain, offset (silence-padded at the front for a positive offset). */
function prepare(edit: ReplacementEdit, rate: number): Float32Array {
  let s = resampleLinear(edit.samples, edit.sampleRate, rate)
  const a = Math.round(((edit.trimStartMs ?? 0) / 1000) * rate)
  const b = s.length - Math.round(((edit.trimEndMs ?? 0) / 1000) * rate)
  s = s.slice(clamp(a, 0, s.length), clamp(b, 0, s.length))
  const gain = edit.gain ?? 1
  const g = new Float32Array(s.length)
  for (let i = 0; i < s.length; i++) g[i] = s[i] * gain
  const off = Math.round(((edit.offsetMs ?? 0) / 1000) * rate)
  if (off > 0) { const p = new Float32Array(g.length + off); p.set(g, off); return p }
  if (off < 0) return g.slice(Math.min(g.length, -off))
  return g
}

/**
 * Apply edits (non-overlapping) to the original track. Original samples outside the edited ranges are copied untouched.
 * Edits are applied in time order; positions are always taken from the ORIGINAL track.
 */
export function renderReplacements(original: Float32Array, sampleRate: number, edits: readonly ReplacementEdit[]): RenderResult {
  const sorted = [...edits].sort((x, y) => x.start - y.start)
  for (let i = 1; i < sorted.length; i++) if (sorted[i].start < sorted[i - 1].end) throw new Error('Replacement segments must not overlap.')
  const parts: Float32Array[] = []
  const reports: RenderReport[] = []
  let cursor = 0
  for (const e of sorted) {
    const s = clamp(Math.round(e.start * sampleRate), 0, original.length)
    const t = clamp(Math.round(e.end * sampleRate), s, original.length)
    const slot = t - s
    const rep = prepare(e, sampleRate)

    let body: Float32Array
    let truncated = false, padded = false
    if (e.mode === 'fit') {
      body = new Float32Array(slot)
      if (rep.length >= slot) { body.set(rep.subarray(0, slot)); truncated = rep.length > slot } else { body.set(rep); padded = true }
    } else {
      body = rep.slice()
    }

    // Seams are blended with the slot's own edge samples, so timing never shifts: the head of the body fades in over the first
    // samples of the original slot, and the tail fades out over the last samples of the slot (the audio right before the
    // untouched original resumes). Truncated 'fit' output also fades out so a cut word does not click.
    const xf = Math.min(Math.round(((e.crossfadeMs ?? 20) / 1000) * sampleRate), Math.floor(body.length / 2), Math.floor(slot / 2))
    for (let i = 0; i < xf; i++) {
      const w = (i + 1) / (xf + 1)
      body[i] = body[i] * w + original[s + i] * (1 - w)
      const j = body.length - 1 - i
      body[j] = body[j] * w + original[t - 1 - i] * (1 - w)
    }
    if (truncated) fadeOut(body, Math.max(xf, 1))

    parts.push(original.subarray(cursor, s), body)
    reports.push({ editId: e.id, originalSlotSec: slot / sampleRate, replacementSec: body.length / sampleRate, deltaSec: (body.length - slot) / sampleRate, truncated, padded })
    cursor = t
  }
  parts.push(original.subarray(cursor))
  const total = parts.reduce((a, p) => a + p.length, 0)
  const samples = new Float32Array(total)
  let o = 0
  for (const p of parts) { samples.set(p, o); o += p.length }
  return { samples, sampleRate, reports }
}

/**
 * Speech speed (clamped to the engine's range) that would make `naturalSec` of speech fit `slotSec`.
 * Returns `ok: false` when even the clamp cannot make it fit (caller should use 'ripple' or shorten the script).
 */
export function suggestSpeed(naturalSec: number, slotSec: number, range = { min: 0.6, max: 1.5 }): { speed: number; ok: boolean } {
  if (naturalSec <= 0 || slotSec <= 0) return { speed: 1, ok: false }
  const wanted = naturalSec / slotSec
  const speed = clamp(wanted, range.min, range.max)
  return { speed: Math.round(speed * 100) / 100, ok: Math.abs(wanted - speed) < 1e-9 }
}

/** The track is a single mix: replacing a range replaces any music/effects in it too. UI shows this plainly. */
export const MIXED_TRACK_WARNING =
  'This replaces everything in that part of the audio. Music and effects mixed into the same track cannot be separated from the voice here.'
