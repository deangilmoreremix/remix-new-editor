/** Seconds of a clip to skip, as whole frames at the composition's frame rate. */
export function trimSecondsToFrames(seconds: number, fps: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0
  return Math.round(seconds * (fps > 0 ? fps : 30))
}
