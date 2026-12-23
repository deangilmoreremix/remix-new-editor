/**
 * Best-frame selection from an existing video. Pure scoring over frames you already sampled (see videoFrames.ts).
 * Scores sharpness, exposure, contrast, face visibility and framing, and visual diversity; rejects dark, blurred,
 * flat/corrupted and near-duplicate frames; returns the best six. Faces are positions only: nothing here identifies anyone.
 */
// @ts-expect-error plain JS module
import { frameStats } from '../../../../../../../lib/outreach/thumbnailPick.js'

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface SampledFrame { time: number; image: Pixels; /** null = no detector ran; [] = ran, found none. */ faces: Box[] | null }
export type RejectReason = 'too dark' | 'blurry' | 'flat or corrupted' | 'near-duplicate'
export interface FrameCandidate { time: number; score: number; reasons: string[]; stats: { sharpness: number; brightness: number; contrast: number }; faces: Box[] | null }
export interface PickResult { picks: FrameCandidate[]; rejected: Array<{ time: number; reason: RejectReason }>; facesChecked: boolean }

/** 12-30 frames, fewer for short videos and for weaker devices. */
export function sampleCount(duration: number, cores = 4): number {
  const byLength = Math.round(duration / 2)
  const cap = cores <= 2 ? 12 : cores <= 4 ? 20 : 30
  return Math.max(12, Math.min(cap, byLength))
}
/** Evenly spaced moments, skipping the first and last 5% (fade-ins, end cards). */
export function candidateTimes(duration: number, count: number): number[] {
  if (!(duration > 0)) return [0]
  const from = duration * 0.05, to = duration * 0.95
  return Array.from({ length: count }, (_, i) => Math.round((from + ((to - from) * (i + 0.5)) / count) * 100) / 100)
}

/** 64-bit difference hash of a downscaled picture, as 8 bytes. Similar pictures differ in few bits. */
export function dHash(img: Pixels): Uint8Array {
  const W = 9, H = 8
  const g: number[] = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(img.width - 1, Math.floor(((x + 0.5) / W) * img.width)), sy = Math.min(img.height - 1, Math.floor(((y + 0.5) / H) * img.height))
    const i = (sy * img.width + sx) * 4
    g.push(0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2])
  }
  const out = new Uint8Array(8)
  let bit = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) { if (g[y * W + x] > g[y * W + x + 1]) out[bit >> 3] |= 1 << (bit & 7); bit++ }
  return out
}
export const hamming = (a: Uint8Array, b: Uint8Array): number => { let d = 0; for (let i = 0; i < a.length; i++) { let v = a[i] ^ b[i]; while (v) { d += v & 1; v >>= 1 } } return d }

/** Face part of the score, 0-100: at least one face, big enough, not cut by the edge, near the middle third. */
export function faceScore(faces: Box[]): { score: number; reasons: string[] } {
  if (!faces.length) return { score: 35, reasons: ['no face'] }
  const f = [...faces].sort((a, b) => b.w * b.h - a.w * a.h)[0]
  let s = 100
  const reasons: string[] = []
  const area = f.w * f.h
  if (area < 0.015) { s -= 35; reasons.push('face is small') } else if (area >= 0.04) reasons.push('clear face')
  if (f.x < 0.01 || f.y < 0.01 || f.x + f.w > 0.99 || f.y + f.h > 0.99) { s -= 35; reasons.push('face cut by the edge') }
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2
  if (Math.abs(cx - 0.5) > 0.3 || cy < 0.12 || cy > 0.7) { s -= 15; reasons.push('face off to the side') }
  else reasons.push('well framed')
  return { score: Math.max(0, s), reasons }
}

const MIN_BRIGHT = 35, MIN_SHARP = 20, MIN_CONTRAST = 4, DUP_BITS = 6

export function pickFrames(frames: SampledFrame[], opts: { count?: number } = {}): PickResult {
  const want = opts.count ?? 6
  const facesChecked = frames.some((f) => f.faces !== null)
  const rejected: PickResult['rejected'] = []
  const ok: Array<FrameCandidate & { hash: Uint8Array }> = []
  for (const f of frames) {
    const stats = frameStats(f.image) as FrameCandidate['stats']
    if (!f.image?.data || !f.image.width) { rejected.push({ time: f.time, reason: 'flat or corrupted' }); continue }
    // A black frame is also flat; "too dark" is the reason a person understands, so it is checked first.
    if (stats.brightness < MIN_BRIGHT) { rejected.push({ time: f.time, reason: 'too dark' }); continue }
    if (stats.contrast < MIN_CONTRAST && stats.sharpness < 1) { rejected.push({ time: f.time, reason: 'flat or corrupted' }); continue }
    if (stats.sharpness < MIN_SHARP) { rejected.push({ time: f.time, reason: 'blurry' }); continue }
    const sharp = Math.min(1, stats.sharpness / 300), exposure = Math.max(0, 1 - Math.abs(stats.brightness - 120) / 120), contrast = Math.min(1, stats.contrast / 60)
    const reasons = [sharp >= 0.5 ? 'sharp' : 'a little soft', stats.brightness > 205 ? 'very bright' : 'well lit']
    let score = facesChecked ? sharp * 30 + exposure * 20 + contrast * 10 : sharp * 45 + exposure * 30 + contrast * 15
    if (facesChecked) { const fs = faceScore(f.faces ?? []); score += (fs.score / 100) * 25; reasons.push(...fs.reasons) }
    ok.push({ time: f.time, score, reasons, stats, faces: f.faces, hash: dHash(f.image) })
  }
  // Drop near-duplicates, keeping the better-scoring one.
  const byScore = [...ok].sort((a, b) => b.score - a.score || a.time - b.time)
  const kept: typeof ok = []
  for (const c of byScore) {
    if (kept.some((k) => hamming(k.hash, c.hash) <= DUP_BITS)) { rejected.push({ time: c.time, reason: 'near-duplicate' }); continue }
    kept.push(c)
  }
  // Pick greedily, rewarding frames that look different from those already chosen (diversity).
  const picks: typeof ok = []
  const pool = [...kept]
  while (picks.length < want && pool.length) {
    let best = 0, bestVal = -Infinity
    pool.forEach((c, i) => {
      const minDist = picks.length ? Math.min(...picks.map((p) => hamming(p.hash, c.hash))) : 32
      const val = c.score + Math.min(1, minDist / 24) * (facesChecked ? 15 : 12)
      if (val > bestVal) { bestVal = val; best = i }
    })
    picks.push(pool.splice(best, 1)[0])
  }
  const final = picks.map(({ hash: _h, ...c }) => ({ ...c, score: Math.max(0, Math.min(100, Math.round(c.score))) }))
  return { picks: final, rejected: rejected.sort((a, b) => a.time - b.time), facesChecked }
}
