/**
 * Detects the subject candidates in sampled frames using the existing on-device detector (injected, so this is testable
 * without a model). Keeps every plausible candidate of the most common kind of subject, so the customer can later choose
 * which one to follow without detecting again. Boxes only: nothing identifies a person.
 */
import { boxToRect, subjectWeight, MIN_SUBJECT_SCORE } from '../preview/placement/subjectDetect'
import type { Detection, FrameImage } from '../localAI/engine'
import type { FrameCandidates } from './subjectTrack'

/** About one frame every 0.75 s, between 8 and 40 frames (the detector is the slow part). */
export function trackSampleTimes(duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return [0]
  const n = Math.min(40, Math.max(8, Math.ceil(duration / 0.75)))
  return Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) / n) * duration * 100) / 100)
}

export type TrackDetectOutcome =
  | { ok: true; frames: FrameCandidates[]; label: string; src: { w: number; h: number } }
  | { ok: false; reason: 'no-frames' | 'nothing-found' }

export async function detectTrackFrames(opts: {
  times: number[]
  grab: (t: number) => Promise<FrameImage | null>
  detect: (f: FrameImage) => Promise<Detection[]>
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}): Promise<TrackDetectOutcome> {
  const raw: { t: number; dets: { label: string; score: number; rect: ReturnType<typeof boxToRect> }[] }[] = []
  let src: { w: number; h: number } | null = null
  for (let i = 0; i < opts.times.length; i++) {
    if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' })
    const frame = await opts.grab(opts.times[i]!).catch(() => null)
    opts.onProgress?.(i + 1, opts.times.length)
    if (!frame) continue
    src ??= { w: frame.width, h: frame.height }
    const dets = (await opts.detect(frame))
      .filter((d) => d?.box && d.score >= MIN_SUBJECT_SCORE && subjectWeight(d.label) > 0)
      .map((d) => ({ label: d.label.toLowerCase(), score: d.score, rect: boxToRect(d.box) }))
      .filter((d) => d.rect.w * d.rect.h >= 0.01)
    raw.push({ t: opts.times[i]!, dets })
  }
  if (!src || raw.length === 0) return { ok: false, reason: 'no-frames' }
  const weight = new Map<string, number>()
  for (const f of raw) for (const d of f.dets) weight.set(d.label, (weight.get(d.label) ?? 0) + d.score * subjectWeight(d.label))
  const label = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!label) return { ok: false, reason: 'nothing-found' }
  const frames: FrameCandidates[] = raw.map((f) => ({
    t: f.t,
    rects: f.dets.filter((d) => d.label === label).sort((a, b) => b.score * Math.pow(b.rect.w * b.rect.h, 0.25) - a.score * Math.pow(a.rect.w * a.rect.h, 0.25)).map((d) => ({ rect: d.rect, score: d.score })),
  }))
  return { ok: true, frames, label, src }
}
