import { audioStats } from './speechQa'
import type { AssetProbe } from './projectQa'

const sameOrigin = (url: string): boolean => {
  if (/^(blob:|data:)/i.test(url)) return true
  try { return new URL(url, location.href).origin === location.origin } catch { return false }
}

/** Loads a picture the way the video will. A picture that fails to load is missing: it would be missing from the export too. */
export function probeImage(url: string, timeoutMs = 15000): Promise<AssetProbe> {
  return new Promise((resolve) => {
    const img = new Image()
    const done = (state: AssetProbe['state']) => { img.onload = img.onerror = null; resolve({ state }) }
    const timer = setTimeout(() => done('unknown'), timeoutMs)
    img.onload = () => { clearTimeout(timer); done('ok') }
    img.onerror = () => { clearTimeout(timer); done('missing') }
    img.src = url
  })
}

/** Reads and decodes an audio file: its real length and level. If this page may not read it (another site), only whether it loads. */
export async function probeAudio(url: string): Promise<AssetProbe> {
  const Ctx = globalThis.AudioContext || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  let bytes: ArrayBuffer | null = null
  try {
    const res = await fetch(url)
    if (!res.ok) return { state: 'missing' }
    bytes = await res.arrayBuffer()
  } catch {
    if (sameOrigin(url)) return { state: 'missing' }
  }
  if (bytes && Ctx) {
    const ctx = new Ctx()
    try {
      const buf = await ctx.decodeAudioData(bytes)
      const ch = buf.getChannelData(0)
      const s = audioStats(ch.length > buf.sampleRate * 120 ? ch.subarray(0, buf.sampleRate * 120) : ch)
      return { state: 'ok', seconds: buf.duration, rms: s.rms, peak: s.peak, clippedFraction: s.clippedFraction }
    } catch {
      return { state: 'missing' }
    } finally { ctx.close?.() }
  }
  // another site, or nothing to decode with: can it be loaded at all?
  return new Promise((resolve) => {
    const a = new Audio()
    const timer = setTimeout(() => resolve({ state: 'unknown' }), 15000)
    a.preload = 'metadata'
    a.onloadedmetadata = () => { clearTimeout(timer); resolve({ state: 'ok', seconds: Number.isFinite(a.duration) ? a.duration : undefined }) }
    a.onerror = () => { clearTimeout(timer); resolve({ state: 'missing' }) }
    a.src = url
  })
}

/** Loads the first frame's metadata of a video the way the player will; a video that cannot be loaded is missing. */
export function probeVideo(url: string, timeoutMs = 20000): Promise<AssetProbe> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    const done = (r: AssetProbe) => { clearTimeout(timer); v.onloadedmetadata = v.onerror = null; v.removeAttribute('src'); v.load(); resolve(r) }
    const timer = setTimeout(() => done({ state: 'unknown' }), timeoutMs)
    v.onloadedmetadata = () => done({ state: 'ok', seconds: Number.isFinite(v.duration) ? v.duration : undefined })
    v.onerror = () => done({ state: 'missing' })
    v.src = url
  })
}
