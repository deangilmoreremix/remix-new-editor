/**
 * A video the business publishes on its own website, fetched by the person's browser only after they press "Use as my video".
 * The browser can read it only when the site allows other pages to (CORS); when it does not, the person is told so and nothing is faked.
 */
export type WebsiteVideoErrorCode = 'bad-url' | 'blocked' | 'not-video' | 'too-big'

export class WebsiteVideoError extends Error {
  constructor(readonly code: WebsiteVideoErrorCode, message: string) {
    super(message)
    this.name = 'WebsiteVideoError'
  }
}

export const MAX_WEBSITE_VIDEO_BYTES = 150 * 1024 * 1024
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(?:$|[?#])/i

/** A readable name for the video, from the last part of its address. */
export function websiteVideoName(url: string): string {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '')
    return last || new URL(url).host
  } catch { return 'Website video' }
}

export const isWebsiteVideoUrl = (v: unknown): v is string => {
  if (typeof v !== 'string') return false
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' } catch { return false }
}

export async function fetchWebsiteVideo(
  url: string,
  opts: { fetchImpl?: typeof fetch; maxBytes?: number; signal?: AbortSignal } = {},
): Promise<{ blob: Blob; title: string }> {
  if (!isWebsiteVideoUrl(url)) throw new WebsiteVideoError('bad-url', 'This is not a web address the browser can open.')
  const max = opts.maxBytes ?? MAX_WEBSITE_VIDEO_BYTES
  const doFetch = opts.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch(url, { mode: 'cors', credentials: 'omit', signal: opts.signal })
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') throw e
    throw new WebsiteVideoError('blocked', 'This website does not let other pages download its video, so it was not added. Open the video, save the file, and upload it in Your video.')
  }
  if (!res.ok) throw new WebsiteVideoError('blocked', `The website answered ${res.status} for this video, so it was not added.`)
  const type = (res.headers.get('content-type') || '').toLowerCase()
  if (!(type.startsWith('video/') || (/octet-stream/.test(type) && VIDEO_EXT.test(url)))) {
    throw new WebsiteVideoError('not-video', 'The address did not return a video file, so it was not added.')
  }
  const size = Number(res.headers.get('content-length') || 0)
  if (size > max) throw new WebsiteVideoError('too-big', `This video is ${(size / 1048576).toFixed(0)} MB; the limit is ${(max / 1048576).toFixed(0)} MB.`)
  const blob = await res.blob()
  if (blob.size > max) throw new WebsiteVideoError('too-big', `This video is ${(blob.size / 1048576).toFixed(0)} MB; the limit is ${(max / 1048576).toFixed(0)} MB.`)
  if (blob.size === 0) throw new WebsiteVideoError('not-video', 'The video file was empty, so it was not added.')
  return { blob: blob.type.startsWith('video/') ? blob : new Blob([blob], { type: type.startsWith('video/') ? type : 'video/mp4' }), title: websiteVideoName(url) }
}
