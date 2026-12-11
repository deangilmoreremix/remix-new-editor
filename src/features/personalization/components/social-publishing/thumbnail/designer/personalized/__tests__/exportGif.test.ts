// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { renderProject } from '../../render'
import { TEMPLATES, compileThumbnail, compiledFromProject, animationFrames, exportGif, SAMPLE_DATA, type ExportDeps } from '..'
// @ts-expect-error plain JS module
import { encodeGifBytes } from '../../../../../../../../lib/outreach/gifEncode.js'

const measure = (t: string, f: string) => { const c = createCanvas(10, 10).getContext('2d'); c.font = f; return c.measureText(t).width }
const surface = (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never } }

const deps: ExportDeps = {
  renderRgba: (p, assets, w, h) => { const c = createCanvas(w, h); const x = c.getContext('2d'); x.scale(w / p.width, h / p.height); renderProject(x as never, p, assets, { createSurface: surface }); x.setTransform(1, 0, 0, 1, 0, 0); return x.getImageData(0, 0, w, h).data as unknown as Uint8ClampedArray },
  renderJpeg: async (p, assets, w, h) => { const c = createCanvas(w, h); const x = c.getContext('2d'); x.scale(w / p.width, h / p.height); renderProject(x as never, p, assets, { createSurface: surface }); return new Blob([c.toBuffer('image/jpeg', 85)], { type: 'image/jpeg' }) },
  encode: async (frames, w, h, fps, o) => new Blob([await encodeGifBytes(frames, w, h, fps, { maxBytes: o.maxBytes, colors: o.colors })], { type: 'image/gif' }),
}

/** Reads a GIF's real structure: size, frame count, per-frame delay (1/100 s) and loop flag. */
function parseGif(b: Uint8Array) {
  const sig = String.fromCharCode(...b.slice(0, 6))
  const width = b[6] | (b[7] << 8), height = b[8] | (b[9] << 8)
  let frames = 0; const delays: number[] = []; let loops = false
  for (let i = 13; i < b.length - 1; i++) {
    if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4) { delays.push(b[i + 4] | (b[i + 5] << 8)); frames++ }
    if (b[i] === 0x21 && b[i + 1] === 0xff && b[i + 2] === 11 && String.fromCharCode(...b.slice(i + 3, i + 14)) === 'NETSCAPE2.0') loops = true
  }
  return { sig, width, height, frames, delays, loops }
}

describe('GIF memory budget', () => {
  it('refuses a size that no step can fit, before drawing any frame', async () => {
    let drawn = 0
    const counting: ExportDeps = { ...deps, renderRgba: (...a) => { drawn++; return deps.renderRgba(...a) } }
    const tall = compiledFromProject({ ...compileThumbnail(TEMPLATES[28], { ...SAMPLE_DATA, isSample: false, firstName: 'Priya' }, { width: 600, height: 338, measure }).project, width: 200, height: 40000 }, 'play-pulse')
    await expect(exportGif(tall, {}, counting, { settings: { width: 1280, seconds: 6, fps: 15, colors: 256 } })).rejects.toThrow(/too large for a GIF/)
    expect(drawn).toBe(0)
  })
  it('steps down to a smaller size that fits instead of failing', async () => {
    const c0 = compileThumbnail(TEMPLATES[28], { ...SAMPLE_DATA, isSample: false, firstName: 'Priya' }, { width: 600, height: 338, measure })
    const r = await exportGif(c0, {}, deps, { settings: { width: 1280, seconds: 6, fps: 15, colors: 256 }, maxBytes: 50 * 1048576 })
    expect(r.settings.width * r.settings.height * r.frames).toBeLessThanOrEqual(100_000_000)
    expect(r.gif.size).toBeGreaterThan(0)
  }, 120000)
})

describe('animated GIF export (real encoder, real pixels)', () => {
  const c = compileThumbnail(TEMPLATES[28], { ...SAMPLE_DATA, isSample: false, firstName: 'Priya', businessName: 'Nair Dental' }, { width: 600, height: 338, measure })

  it('makes a valid looping GIF at the email defaults with the right frame count and timing', async () => {
    const r = await exportGif(c, {}, deps)
    const g = parseGif(new Uint8Array(await r.gif.arrayBuffer()))
    expect(g.sig).toBe('GIF89a'); expect([g.width, g.height]).toEqual([600, 338])
    expect(g.frames).toBe(24) // 8 fps x 3 s
    expect(g.delays.every((d) => d === 13)).toBe(true) // round(1000/8) ms
    expect(g.loops).toBe(true)
    expect(r.fits).toBe(true); expect(r.bytes).toBeLessThanOrEqual(2 * 1048576)
  })
  it('returns a matching static JPEG fallback of the first frame', async () => {
    const r = await exportGif(c, {}, deps)
    const head = new Uint8Array(await r.still.arrayBuffer())
    expect([head[0], head[1]]).toEqual([0xff, 0xd8])
    expect(r.still.type).toBe('image/jpeg')
  })
  it('honours duration, frame rate and palette controls', async () => {
    const r = await exportGif(c, {}, deps, { settings: { seconds: 2, fps: 6, colors: 64, width: 480 }, autoReduce: false })
    const g = parseGif(new Uint8Array(await r.gif.arrayBuffer()))
    expect(g.frames).toBe(12); expect(g.width).toBe(480); expect(g.height).toBe(Math.round(480 * 338 / 600))
  })
  it('reduces settings step by step, and says what it reduced, when over the limit', async () => {
    const r = await exportGif(c, {}, deps, { maxBytes: 60 * 1024 })
    expect(r.attempts).toBeGreaterThan(1)
    expect(r.reduced.length).toBeGreaterThan(0)
    if (r.fits) expect(r.bytes).toBeLessThanOrEqual(60 * 1024)
  })
  it('flags a GIF that cannot fit instead of pretending', async () => {
    const r = await exportGif(c, {}, deps, { maxBytes: 200 })
    expect(r.fits).toBe(false)
  })
  it('keeps exactly the asked-for settings when automatic reduction is off, even if over the limit', async () => {
    const r = await exportGif(c, {}, deps, { settings: { seconds: 2, fps: 6, colors: 256, width: 480 }, maxBytes: 200, autoReduce: false })
    const g = parseGif(new Uint8Array(await r.gif.arrayBuffer()))
    expect(r.fits).toBe(false); expect(r.attempts).toBe(1); expect(r.reduced).toEqual([])
    expect(g.frames).toBe(12) // the encoder's own fallback never silently dropped frames
  })
  it('reports the real frame count when the request is longer than the renderer draws', async () => {
    const r = await exportGif(c, {}, deps, { settings: { seconds: 10, fps: 12, colors: 32, width: 120 }, autoReduce: false })
    const g = parseGif(new Uint8Array(await r.gif.arrayBuffer()))
    expect(r.frames).toBe(60); expect(g.frames).toBe(60)
    expect(r.reduced.join(' ')).toMatch(/60 frames/)
    expect(g.delays[0] * 60).toBeGreaterThan(900) // 10 s over 60 frames is 1/6 s each, so the length is kept
  })
  it('stops when cancelled while encoding, and returns nothing', async () => {
    const ac = new AbortController()
    const slow: ExportDeps = { ...deps, encode: async (...a) => { const b = await deps.encode(...a); ac.abort(); return b } }
    await expect(exportGif(c, {}, slow, { signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('stops promptly when cancelled', async () => {
    const ac = new AbortController(); ac.abort()
    await expect(exportGif(c, {}, deps, { signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('first frame equals the static design; later frames differ; any design can animate', async () => {
    const frames = animationFrames(c, 8)
    const px = (i: number) => deps.renderRgba(frames[i], {}, 300, 169)
    const a = px(0), b = px(4)
    expect(Buffer.compare(Buffer.from(a), Buffer.from(deps.renderRgba(c.project, {}, 300, 169)))).toBe(0)
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).not.toBe(0)
    const manual = compiledFromProject(compileThumbnail(TEMPLATES[0], { ...SAMPLE_DATA, isSample: false }, { width: 600, height: 338, measure }).project)
    expect(manual.playLayers.length).toBe(2)
  })
  it('real video frames can drive the background, frame 0 first', () => {
    const f = animationFrames(c, 6, { backgrounds: ['a', 'b', 'c'] })
    expect(f[0].background).toMatchObject({ mode: 'image', imageSrc: 'a' })
    expect(f[5].background.imageSrc).toBe('c')
  })
})
