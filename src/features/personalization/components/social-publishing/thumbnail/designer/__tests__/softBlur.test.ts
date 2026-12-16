import { describe, it, expect } from 'vitest'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { createProject } from '../model'
import { renderProject } from '../render'

const surface = (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never } }

/** A sharp black and white checkerboard picture as the background. */
const checker = async () => {
  const c = createCanvas(64, 64); const x = c.getContext('2d')
  for (let i = 0; i < 64; i += 4) for (let j = 0; j < 64; j += 4) { x.fillStyle = (i + j) % 8 === 0 ? '#000' : '#fff'; x.fillRect(i, j, 4, 4) }
  return loadImage(c.toBuffer('image/png'))
}
const sharpness = (cv: ReturnType<typeof createCanvas>) => {
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data
  let s = 0; for (let i = 4; i < d.length; i += 4) s += (d[i] - d[i - 4]) ** 2 // squared: a sharp edge scores far higher than the same edge spread over many pixels
  return s / (d.length / 4)
}
/** The same canvas with no native `filter` property, as in Safari. */
const withoutFilter = (cv: ReturnType<typeof createCanvas>) => new Proxy(cv.getContext('2d') as object, {
  has: (t, k) => (k === 'filter' ? false : k in t),
  get: (t, k) => { const v = (t as never)[k]; return typeof v === 'function' ? v.bind(t) : v },
  set: (t, k, v) => { (t as never)[k] = v; return true },
}) as never

describe('background blur in a browser with no canvas filter (Safari)', () => {
  it('still blurs the picture instead of silently skipping it', async () => {
    const img = await checker()
    const mk = (blur: number) => { const p = createProject(256, 256, { mode: 'image', imageSrc: 'bg', blur }); return p }
    const sharp = createCanvas(256, 256); renderProject(withoutFilter(sharp), mk(0), { bg: img as never }, { createSurface: surface })
    const soft = createCanvas(256, 256); renderProject(withoutFilter(soft), mk(18), { bg: img as never }, { createSurface: surface })
    expect(sharpness(sharp)).toBeGreaterThan(500)
    expect(sharpness(soft)).toBeLessThan(sharpness(sharp) * 0.2)
  })
})
