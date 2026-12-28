import {
  loadVadEvidence,
  saveVadEvidence,
  type VadEvidence,
  type VadEvidenceKey,
  type VadTimeSpan,
} from '../persist/vadEvidenceStore';
import type { SilenceSpan } from './silence';

export const VAD_MODEL = 'silero-vad';
export const VAD_MODEL_VERSION = 'silero-vad-onnx-v5';
export const VAD_MIN_CONFIDENCE = 0.65;

export interface VadRunResult {
  speechSpans: VadTimeSpan[];
  confidence: number;
}

export type VadRunner = (
  samples: Float32Array,
  sampleRate: number,
  threshold: number,
  signal?: AbortSignal,
) => Promise<VadRunResult>;

export type VadEvidenceResult =
  | { status: 'ready'; evidence: VadEvidence; cached: boolean }
  | { status: 'unavailable'; reason: string }
  | { status: 'failed'; reason: string };

let registeredRunner: VadRunner | undefined;

/** Optional model adapter registration. Absence is explicit and never interpreted as silence. */
export function registerVadRunner(runner: VadRunner | undefined): void {
  registeredRunner = runner;
}

export async function obtainVadEvidence(
  key: VadEvidenceKey,
  samples: Float32Array,
  sampleRate: number,
  signal?: AbortSignal,
): Promise<VadEvidenceResult> {
  const cached = await loadVadEvidence(key);
  if (cached) return { status: 'ready', evidence: cached, cached: true };
  if (!registeredRunner) return { status: 'unavailable', reason: 'VAD model is unavailable' };
  try {
    const result = await registeredRunner(samples, sampleRate, key.threshold, signal);
    if (!Number.isFinite(result.confidence)
      || result.confidence < 0
      || result.confidence > 1
      || !Array.isArray(result.speechSpans)) {
      return { status: 'failed', reason: 'VAD returned invalid evidence' };
    }
    const evidence: VadEvidence = {
      ...key,
      speechSpans: result.speechSpans,
      confidence: result.confidence,
      analyzedAt: Date.now(),
    };
    await saveVadEvidence(evidence);
    return { status: 'ready', evidence, cached: false };
  } catch (error) {
    return {
      status: 'failed',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * How far from a quiet candidate's edge speech still counts as "the tail of the
 * neighbouring phrase". VAD speech ends run a little past the last audible
 * sound, so a real pause often overlaps the padded speech edge by a few tens of
 * milliseconds.
 */
const EDGE_TOLERANCE_MS = 400;
/** A pause trimmed down to less than this is not worth cutting. */
const MIN_TRIMMED_SPAN_MS = 300;

/**
 * RMS supplies quiet candidates only. VAD is the sole speech/non-speech evidence.
 *
 * [smartvideo] Upstream dropped a whole candidate as soon as it touched padded
 * speech. VAD runs past the true end of a phrase and the RMS candidate is
 * already padded, so an ordinary 2.5 s pause was rejected for a 70 ms overlap
 * and "remove silences" found nothing. Speech that touches only the candidate's
 * edges now trims it; speech inside the candidate still rejects it whole.
 */
export function removableSilenceFromEvidence(
  rmsQuietSpans: readonly SilenceSpan[],
  evidence: VadEvidenceResult | null | undefined,
  options: { featureEnabled: boolean; minConfidence?: number; speechPaddingMs?: number },
): SilenceSpan[] {
  if (!options.featureEnabled || evidence?.status !== 'ready') return [];
  const minimum = options.minConfidence ?? VAD_MIN_CONFIDENCE;
  if (evidence.evidence.confidence < minimum) return [];
  const padding = Math.max(0, options.speechPaddingMs ?? 120);
  const protectedSpeech = evidence.evidence.speechSpans
    .filter((span) => span.confidence >= minimum)
    .map((span) => ({
      startMs: Math.max(0, span.startMs - padding),
      endMs: span.endMs + padding,
    }));
  const out: SilenceSpan[] = [];
  for (const quiet of rmsQuietSpans) {
    const touching = protectedSpeech.filter((speech) => (
      quiet.startMs < speech.endMs && quiet.endMs > speech.startMs
    ));
    if (touching.length === 0) {
      out.push(quiet);
      continue;
    }
    const insideCandidate = touching.some((speech) => (
      speech.startMs > quiet.startMs + EDGE_TOLERANCE_MS && speech.endMs < quiet.endMs - EDGE_TOLERANCE_MS
    ));
    if (insideCandidate) continue;
    let startMs = quiet.startMs;
    let endMs = quiet.endMs;
    for (const speech of touching) {
      if (speech.startMs <= quiet.startMs + EDGE_TOLERANCE_MS) startMs = Math.max(startMs, speech.endMs);
      else endMs = Math.min(endMs, speech.startMs);
    }
    if (endMs - startMs >= MIN_TRIMMED_SPAN_MS) out.push({ startMs, endMs });
  }
  return out;
}
