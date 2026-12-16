/**
 * Silence regions the customer can review and edit. These are SUGGESTIONS: the personalization editor never cuts the footage, it
 * lists the pauses (with the time they would save) so they can be trimmed in an editor. Candidates come from loudness (RMS);
 * speech detection (Silero VAD) can only PROTECT: a region that overlaps detected speech is dropped, never created from it,
 * because on real recordings the model finds only part of the speech.
 */
import { detectSilentSpans, type SilenceParams } from '../../../../../openchatcut/audio/silence'

export interface SilenceRegion { id: string; startMs: number; endMs: number; source: 'auto' | 'manual' }
export interface SpeechSpan { startMs: number; endMs: number }

export const MIN_REGION_MS = 200
let seq = 0
const newId = () => `sil_${Date.now().toString(36)}_${seq++}`

/** Candidates from the loudness envelope. `padMs` keeps a breath at each end of every pause. */
export function detectRegions(envelope: Float32Array, windowMs: number, params: SilenceParams = {}): SilenceRegion[] {
  return detectSilentSpans(envelope, windowMs, params).map((s) => ({ id: newId(), startMs: Math.round(s.startMs), endMs: Math.round(s.endMs), source: 'auto' as const }))
}

/** Sorted, inside [0, duration], overlaps merged, nothing shorter than the minimum. */
export function normalizeRegions(regions: SilenceRegion[], durationMs: number): SilenceRegion[] {
  const sorted = regions.map((r) => ({ ...r, startMs: Math.max(0, Math.min(durationMs, Math.round(r.startMs))), endMs: Math.max(0, Math.min(durationMs, Math.round(r.endMs))) })).filter((r) => r.endMs - r.startMs >= MIN_REGION_MS).sort((a, b) => a.startMs - b.startMs)
  const out: SilenceRegion[] = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r.startMs <= last.endMs) out[out.length - 1] = { ...last, endMs: Math.max(last.endMs, r.endMs), source: last.source === 'manual' || r.source === 'manual' ? 'manual' : 'auto' }
    else out.push(r)
  }
  return out
}

/** Drops any region that overlaps detected speech (with a margin). Never adds regions. */
export function protectSpeech(regions: SilenceRegion[], speech: SpeechSpan[], marginMs = 120): SilenceRegion[] {
  return regions.filter((r) => !speech.some((s) => r.startMs < s.endMs + marginMs && r.endMs > s.startMs - marginMs))
}

export const updateRegion = (regions: SilenceRegion[], id: string, patch: Partial<Pick<SilenceRegion, 'startMs' | 'endMs'>>, durationMs: number): SilenceRegion[] =>
  normalizeRegions(regions.map((r) => (r.id === id ? { ...r, ...patch, source: 'manual' as const } : r)), durationMs)
export const removeRegion = (regions: SilenceRegion[], id: string): SilenceRegion[] => regions.filter((r) => r.id !== id)
export const addRegion = (regions: SilenceRegion[], startMs: number, endMs: number, durationMs: number): SilenceRegion[] =>
  normalizeRegions([...regions, { id: newId(), startMs, endMs, source: 'manual' }], durationMs)

export const savedSeconds = (regions: SilenceRegion[]): number => Math.round(regions.reduce((n, r) => n + (r.endMs - r.startMs), 0) / 100) / 10

const stamp = (ms: number) => { const s = ms / 1000; const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}` }

/** A plain list to take to an editor: when each pause starts and ends, how long it is, and the total. */
export function cutListText(regions: SilenceRegion[], durationMs: number): string {
  if (!regions.length) return 'No pauses to trim.'
  const lines = regions.map((r, i) => `${i + 1}. ${stamp(r.startMs)} – ${stamp(r.endMs)}  (${((r.endMs - r.startMs) / 1000).toFixed(1)} s)`)
  return `Pauses you can trim (video length ${stamp(durationMs)}):\n${lines.join('\n')}\nTotal saved: ${savedSeconds(regions)} s`
}

export const cutListCsv = (regions: SilenceRegion[]): string =>
  ['start_seconds,end_seconds,duration_seconds', ...regions.map((r) => [r.startMs / 1000, r.endMs / 1000, (r.endMs - r.startMs) / 1000].map((n) => n.toFixed(3)).join(','))].join('\n') + '\n'
