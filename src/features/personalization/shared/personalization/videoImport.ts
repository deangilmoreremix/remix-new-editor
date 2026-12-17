/**
 * Bringing a discovered business video into the browser, and checking it, using only what the browser already has (fetch, Blob,
 * HTMLVideoElement). Nothing here goes around a website's access rules: a request the site does not allow from a browser fails with a
 * plain explanation, and the customer is pointed to downloading the file themselves and using Upload. There is no server copy of the video.
 */
export const MAX_IMPORT_BYTES = 120 * 1024 * 1024

export type ImportFailure = 'too_large' | 'blocked' | 'not_video' | 'network' | 'aborted'
export type ImportResult = { ok: true; blob: Blob; objectUrl: string; bytes: number } | { ok: false; reason: ImportFailure; message: string }

export const IMPORT_MESSAGE: Record<ImportFailure, string> = {
  too_large: 'This video is larger than the 120 MB limit, so it was not downloaded. Trim it first, or use a shorter clip.',
  blocked: 'This website does not allow its video to be copied from the browser. If you have the right to use it, download the file yourself and choose Upload in the Your video step.',
  not_video: 'The address did not return a video file, so nothing was imported.',
  network: 'The video could not be downloaded right now. Check the address or try again.',
  aborted: 'The import was cancelled.',
}
const fail = (reason: ImportFailure): ImportResult => ({ ok: false, reason, message: IMPORT_MESSAGE[reason] })

export interface ImportOptions {
  maxBytes?: number
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onProgress?: (fraction: number | null) => void
  makeObjectUrl?: (b: Blob) => string
}

/** Fetches a plain https video, refusing anything over the size limit before and while it downloads. */
export async function importVideo(url: string, opts: ImportOptions = {}): Promise<ImportResult> {
  if (!/^https:\/\//i.test(url)) return fail('not_video')
  const max = opts.maxBytes ?? MAX_IMPORT_BYTES
  const doFetch = opts.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow', signal: opts.signal })
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return fail('aborted')
    return fail('blocked') // a browser reports a CORS refusal and a dead connection the same way
  }
  if (!res.ok) return fail('network')
  const type = (res.headers.get('content-type') ?? '').toLowerCase()
  if (type && !(type.startsWith('video/') || type.startsWith('application/octet-stream'))) return fail('not_video')
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > max) return fail('too_large')
  const chunks: Uint8Array[] = []
  let received = 0
  try {
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          received += value.byteLength
          if (received > max) { try { await reader.cancel() } catch { /* already closed */ } return fail('too_large') }
          chunks.push(value)
          opts.onProgress?.(Number.isFinite(declared) && declared > 0 ? Math.min(1, received / declared) : null)
        }
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.byteLength > max) return fail('too_large')
      chunks.push(buf); received = buf.byteLength
    }
  } catch (e) {
    return fail((e as { name?: string })?.name === 'AbortError' ? 'aborted' : 'network')
  }
  const blob = new Blob(chunks as BlobPart[], { type: type.startsWith('video/') ? type.split(';')[0] : 'video/mp4' })
  return { ok: true, blob, bytes: received, objectUrl: (opts.makeObjectUrl ?? URL.createObjectURL)(blob) }
}

export interface VideoProbe {
  playable: boolean
  durationSeconds?: number
  width?: number
  height?: number
  /** True/false when the browser can say, null when it cannot. */
  hasAudio: boolean | null
  /** A plain explanation when it is not playable. */
  message?: string
}

/**
 * Reads duration and size from the video's own metadata (preload="metadata": a small range request, not the whole file) and reports
 * whether this browser can play it. Playing a cross-origin file needs no permission, so this works for a hotlinked preview too.
 */
export function probeVideo(url: string, opts: { timeoutMs?: number; create?: () => HTMLVideoElement } = {}): Promise<VideoProbe> {
  return new Promise((resolve) => {
    const el = (opts.create ?? (() => document.createElement('video')))()
    let settled = false
    const done = (p: VideoProbe) => { if (settled) return; settled = true; clearTimeout(timer); el.removeAttribute('src'); try { el.load() } catch { /* nothing to release */ } resolve(p) }
    const timer = setTimeout(() => done({ playable: false, hasAudio: null, message: 'The video took too long to respond, so its details could not be read.' }), opts.timeoutMs ?? 15000)
    el.preload = 'metadata'
    el.muted = true
    el.onloadedmetadata = () => {
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined
      const audio = (el as HTMLVideoElement & { webkitAudioDecodedByteCount?: number; mozHasAudio?: boolean; audioTracks?: { length: number } })
      const hasAudio = typeof audio.mozHasAudio === 'boolean' ? audio.mozHasAudio : audio.audioTracks ? audio.audioTracks.length > 0 : null
      done({ playable: true, durationSeconds: d, width: el.videoWidth || undefined, height: el.videoHeight || undefined, hasAudio })
    }
    el.onerror = () => done({ playable: false, hasAudio: null, message: 'This browser cannot play this video (unsupported format or the file is unavailable).' })
    el.src = url
  })
}

export interface DecodeCheck {
  /** The browser said it can decode this size at a normal frame rate. Null when it could not say. */
  supported: boolean | null
  /** The browser expects playback to be smooth. Null when it could not say. */
  smooth: boolean | null
  /** A plain explanation, empty when nothing needs saying. */
  message: string
}

/** The container this address most likely is, from its ending: a guess only, used to ask the browser the right question. */
const containerFor = (url: string): { type: string; codec: string } => {
  const path = (() => { try { return new URL(url, 'https://x.invalid').pathname.toLowerCase() } catch { return url.toLowerCase() } })()
  if (path.endsWith('.webm')) return { type: 'video/webm', codec: 'vp09.00.10.08' }
  if (path.endsWith('.mov')) return { type: 'video/mp4', codec: 'avc1.640028' }
  return { type: 'video/mp4', codec: 'avc1.640028' }
}

/**
 * Asks the browser (Media Capabilities) whether it can decode a video of this size, and whether it should play smoothly, before the footage is
 * used. It is advice, not a gate: a clip the browser already played (`probeVideo`) is usable either way. Without the API nothing is claimed.
 */
export async function checkDecoding(
  url: string,
  size: { width?: number; height?: number; durationSeconds?: number },
  opts: { capabilities?: Pick<MediaCapabilities, 'decodingInfo'> | null } = {},
): Promise<DecodeCheck> {
  const caps = opts.capabilities === undefined ? (typeof navigator !== 'undefined' ? (navigator as Navigator & { mediaCapabilities?: MediaCapabilities }).mediaCapabilities ?? null : null) : opts.capabilities
  if (!caps || typeof caps.decodingInfo !== 'function' || !size.width || !size.height) return { supported: null, smooth: null, message: '' }
  const { type, codec } = containerFor(url)
  try {
    const info = await caps.decodingInfo({
      type: 'file',
      video: { contentType: `${type}; codecs="${codec}"`, width: size.width, height: size.height, bitrate: Math.max(500_000, Math.round(size.width * size.height * 3)), framerate: 30 },
    })
    if (!info.supported) return { supported: false, smooth: false, message: `This browser reports it cannot decode a ${size.width}×${size.height} video of this kind, so it may not play here.` }
    if (!info.smooth) return { supported: true, smooth: false, message: `This ${size.width}×${size.height} video may play unevenly in the preview on this device. The exported file is not affected.` }
    return { supported: true, smooth: true, message: '' }
  } catch {
    return { supported: null, smooth: null, message: '' }
  }
}
