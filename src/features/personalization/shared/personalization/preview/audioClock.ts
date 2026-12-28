/**
 * Live preview only: how far the AUDIO clock is ahead of the frame clock, in frames.
 *
 * The Player ties the audio to the frame clock once, when playback starts, and then only re-anchors it when the two drift further apart than
 * `getAudioSyncAnchorTolerance` (about 0.3 s plus the device latency). Fades, volume points and ducking are evaluated from the FRAME, so until a
 * re-anchor they trail the sound by up to that slack (measured: about 0.1 s, 3 frames, on every ramp). Evaluating them at the audio clock's frame
 * instead puts each ramp where the sound it shapes actually is. Zero when rendering, when the context is not running, or when the clocks are far
 * apart (paused, seeking, a stale anchor).
 */
export interface AudioClockLike { audioContext?: { currentTime: number; state?: string } | null; audioSyncAnchor?: { value: number } | null }

export function audioClockLeadFrames(shared: AudioClockLike | null | undefined, fps: number, timelineFrame: number, rendering: boolean, playbackRate = 1): number {
  if (rendering || !shared?.audioContext || !shared.audioSyncAnchor || !(fps > 0)) return 0
  if (shared.audioContext.state !== undefined && shared.audioContext.state !== 'running') return 0
  const audioFrame = (shared.audioContext.currentTime - shared.audioSyncAnchor.value) * playbackRate * fps
  const lead = audioFrame - timelineFrame
  // More than 0.5 s apart is not drift (paused, a seek, a stale anchor): leave the frame alone.
  return Number.isFinite(lead) && Math.abs(lead) <= fps * 0.5 ? lead : 0
}
