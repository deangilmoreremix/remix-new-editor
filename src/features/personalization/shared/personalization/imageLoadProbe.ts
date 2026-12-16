/**
 * Whether the browser can use an image straight from its own address.
 *
 * Discovered website images are linked by that address instead of being
 * copied to storage. "Use" means read, not just show: the in-browser video
 * renderer draws each image onto a canvas, which needs the site to allow
 * other sites to read it (CORS). A site that blocks other sites from showing
 * or reading its images fails this check, and that image is downloaded and
 * kept as its own copy instead, so the render never stalls on it.
 */
export const IMAGE_LOAD_TIMEOUT_MS = 6000

export function imageLoadsInBrowser(url: string, timeoutMs = IMAGE_LOAD_TIMEOUT_MS): Promise<boolean> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(false)
  // jsdom never loads images, so the check would only ever time out there.
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return Promise.resolve(false)
  return new Promise((resolve) => {
    const img = new Image()
    // Ask for the image the way the renderer will: a site with no CORS headers is refused here, not mid-render.
    img.crossOrigin = 'anonymous'
    // Declared before `done`, which clears it.
    // eslint-disable-next-line prefer-const -- read by `done` before it is assigned
    let timer: ReturnType<typeof setTimeout> | undefined
    const done = (ok: boolean) => {
      clearTimeout(timer)
      img.onload = null
      img.onerror = null
      resolve(ok)
    }
    timer = setTimeout(() => done(false), timeoutMs)
    img.onload = () => done(img.naturalWidth > 0)
    img.onerror = () => done(false)
    img.src = url
  })
}
