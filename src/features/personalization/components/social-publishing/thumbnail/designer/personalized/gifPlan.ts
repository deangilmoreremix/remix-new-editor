/**
 * Email-GIF budget: an ordered list of settings to try, from best quality down, until the file fits the limit.
 * The existing encoder (src/lib/outreach/gifEncode.js, gifenc) does the encoding; this decides what to ask of it.
 */
export interface GifSettings { width: number; height: number; fps: number; seconds: number; colors: number }
export const EMAIL_GIF_DEFAULT: GifSettings = { width: 600, height: 338, fps: 8, seconds: 3, colors: 256 }
export const EMAIL_GIF_MAX_BYTES = 2 * 1024 * 1024

export function frameCount(s: GifSettings): number { return Math.max(2, Math.round(s.fps * s.seconds)) }

/** Never raises quality, always shrinks something, and ends at a floor the user is told about. */
export function degradeSteps(start: GifSettings = EMAIL_GIF_DEFAULT): GifSettings[] {
  const steps: GifSettings[] = [start]
  const push = (patch: Partial<GifSettings>) => { const last = steps[steps.length - 1]; steps.push({ ...last, ...patch }) }
  if (start.colors > 128) push({ colors: 128 })
  if (start.fps > 6) push({ fps: 6 })
  if (start.seconds > 2) push({ seconds: 2 })
  const k = 480 / start.width
  if (k < 1) push({ width: 480, height: Math.round(start.height * k) })
  // Each floor only lowers a setting that is above it; it never raises one the user already chose lower.
  const last = () => steps[steps.length - 1]
  if (last().colors > 64) push({ colors: 64 })
  if (last().fps > 5 || last().seconds > 2) push({ fps: Math.min(last().fps, 5), seconds: Math.min(last().seconds, 2) })
  return steps
}

/** Picks the first settings whose encoded size fits; reports if even the floor is too big. */
export async function fitGif(encode: (s: GifSettings) => Promise<number>, maxBytes = EMAIL_GIF_MAX_BYTES, start?: GifSettings): Promise<{ settings: GifSettings; bytes: number; fits: boolean; attempts: number }> {
  const steps = degradeSteps(start)
  let last = { settings: steps[0], bytes: 0 }
  for (let i = 0; i < steps.length; i++) {
    const bytes = await encode(steps[i])
    last = { settings: steps[i], bytes }
    if (bytes <= maxBytes) return { ...last, fits: true, attempts: i + 1 }
  }
  return { ...last, fits: false, attempts: steps.length }
}
