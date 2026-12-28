import { useLayoutEffect, useState } from 'react'
import { useDelayRender } from 'remotion'
import { dominantVisibleColor, logoBlendsWithCard, type Rgb } from './logoPlate'

const SIZE = 48
/** url -> dominant colour (null = unreadable or empty). A logo is measured once per page, however many frames use it. */
const measured = new Map<string, Rgb | null>()
const inflight = new Map<string, Promise<Rgb | null>>()

function measure(url: string): Promise<Rgb | null> {
  const known = inflight.get(url)
  if (known) return known
  const p = new Promise<Rgb | null>((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight
        if (!(w > 0 && h > 0)) return resolve(null)
        const cw = w >= h ? SIZE : Math.max(8, Math.round((SIZE * w) / h))
        const ch = w >= h ? Math.max(8, Math.round((SIZE * h) / w)) : SIZE
        const canvas = document.createElement('canvas')
        canvas.width = cw; canvas.height = ch
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, cw, ch)
        resolve(dominantVisibleColor(ctx.getImageData(0, 0, cw, ch).data, cw, ch))
      } catch {
        resolve(null) // tainted canvas: leave the logo as it is
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  }).then((c) => { measured.set(url, c); return c })
  inflight.set(url, p)
  return p
}

/**
 * True when the end card should put a light plate behind its logo because the logo's main colour matches the card. Waits for the
 * measurement through the render hook (the browser exporter only waits for handles taken that way); unreadable pixels mean no plate.
 */
export function useLogoNeedsPlate(logoUrl: string | null | undefined, cardColor: string): boolean {
  const { delayRender, continueRender } = useDelayRender()
  const [dominant, setDominant] = useState<Rgb | null>(() => (logoUrl ? measured.get(logoUrl) ?? null : null))
  useLayoutEffect(() => {
    if (!logoUrl) { setDominant(null); return }
    if (measured.has(logoUrl)) { setDominant(measured.get(logoUrl) ?? null); return }
    const handle = delayRender(`logo colour ${logoUrl.slice(0, 60)}`)
    let live = true
    let released = false
    const release = () => { if (!released) { released = true; continueRender(handle) } }
    void measure(logoUrl).then((c) => { if (live) setDominant(c) }).finally(release)
    return () => { live = false; release() }
  }, [logoUrl, delayRender, continueRender])
  return logoBlendsWithCard(dominant, cardColor)
}
