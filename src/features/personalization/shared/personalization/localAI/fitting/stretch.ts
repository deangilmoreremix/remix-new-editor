/**
 * Pluggable pitch-preserving stretch of FINISHED audio (a time-stretch such as SoundTouch's WSOLA), used by the `stretch` step of the fitting chain.
 *
 * Nothing is registered by default: the step is skipped and the plan says so. Re-speaking a line at the voice's faster speed (the `speed-up` step) is
 * the pitch-preserving method that exists today. A stretcher is registered once, at start-up, by whichever module ships one:
 *   registerStretcher({ id: 'soundtouch', maxRate: 1.15, stretch: async (samples, rate, sampleRate) => Float32Array })
 */
export interface Stretcher {
  id: string
  /** Highest rate that still sounds natural for this method. */
  maxRate: number
  /** Returns the audio played `rate` times faster (rate > 1 shortens it), pitch unchanged. */
  stretch(samples: Float32Array, rate: number, sampleRate: number): Promise<Float32Array> | Float32Array
}

let current: Stretcher | null = null

export const registerStretcher = (s: Stretcher | null): void => { current = s }
export const getStretcher = (): Stretcher | null => current
/** The `stretch` input of `fitNarration`: available only when a stretcher is registered. */
export const stretchInput = (limit?: number): { available: boolean; maxRate: number } =>
  current ? { available: true, maxRate: Math.max(1, Math.min(limit ?? current.maxRate, current.maxRate)) } : { available: false, maxRate: 1 }
