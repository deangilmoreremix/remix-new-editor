// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { buildImageReport, readDimensions, readImageFacts, sniffFormat } from '../imageReport'
import { makeJpeg, makePng } from './exifFixtures'

// The fixtures are drawn with @napi-rs/canvas; where it is not installed these real-bytes tests are skipped, the pure ones still run.
const hasNodeCanvas = (() => { try { createRequire(import.meta.url).resolve('@napi-rs/canvas'); return true } catch { return false } })()

const asFile = (bytes: Uint8Array, name: string) => Object.assign(new Blob([bytes as BlobPart]), { name })

describe.skipIf(!hasNodeCanvas)('format and size sniffing', () => {
  it('reads JPEG, PNG dimensions from the header', () => {
    const j = makeJpeg({ width: 321, height: 123 })
    expect(sniffFormat(j)).toBe('jpeg')
    expect(readDimensions(j)).toEqual({ width: 321, height: 123 })
    const p = makePng(64, 48)
    expect(sniffFormat(p)).toBe('png')
    expect(readDimensions(p)).toEqual({ width: 64, height: 48 })
    expect(sniffFormat(new Uint8Array([1, 2, 3]))).toBe('unknown')
  })
})

describe.skipIf(!hasNodeCanvas)('EXIF facts from real JPEG bytes', () => {
  it('finds orientation, camera and GPS and warns about location', async () => {
    const bytes = makeJpeg({ width: 800, height: 600, exif: { orientation: 6, make: 'TestCam', model: 'X1', gps: { lat: 51.5007, lon: -0.1246 } } })
    const facts = await readImageFacts(asFile(bytes, 'photo.jpg'))
    expect(facts.format).toBe('jpeg')
    expect(facts.exif.hasExif).toBe(true)
    expect(facts.exif.orientation).toBe(6)
    expect(facts.exif.make).toBe('TestCam')
    expect(facts.exif.gps!.lat).toBeCloseTo(51.5007, 2)
    expect(facts.exif.gps!.lon).toBeCloseTo(-0.1246, 2)
    const r = buildImageReport(facts)
    expect(r.displayWidth).toBe(600) // orientation 6 swaps the axes
    expect(r.displayHeight).toBe(800)
    const codes = r.notes.map((n) => n.code)
    expect(codes).toContain('gps-present')
    expect(codes).toContain('orientation')
    expect(r.notes.find((n) => n.code === 'gps-present')!.severity).toBe('warn')
  })
  it('reports no EXIF for a plain JPEG and PNG', async () => {
    const r = buildImageReport(await readImageFacts(asFile(makeJpeg({ width: 400, height: 300 }), 'a.jpg')))
    expect(r.facts.exif.hasExif).toBe(false)
    expect(r.notes.map((n) => n.code)).toContain('no-exif')
    expect(r.notes.map((n) => n.code)).not.toContain('gps-present')
    const p = await readImageFacts(asFile(makePng(200, 100, true), 'logo.png'))
    expect(p.hasAlpha).toBe(true)
  })
  it('says GPS is absent (not stripped for certain) when EXIF exists without it', async () => {
    const r = buildImageReport(await readImageFacts(asFile(makeJpeg({ width: 400, height: 300, exif: { orientation: 1, make: 'Cam' } }), 'b.jpg')))
    expect(r.notes.map((n) => n.code)).toContain('gps-absent')
    expect(r.notes.map((n) => n.code)).not.toContain('orientation')
  })
})

describe('recommendation', () => {
  const base = { name: 'x.jpg', format: 'jpeg' as const, exif: { hasExif: false, hasXmp: false, hasIcc: false } }
  it('recommends resize + compress for a huge heavy photo and labels the saving an estimate', () => {
    const r = buildImageReport({ ...base, bytes: 6_000_000, width: 6000, height: 4000 })
    expect(r.recommendation.action).toBe('resize-compress')
    expect(Math.max(r.recommendation.targetWidth, r.recommendation.targetHeight)).toBe(2048)
    expect(r.recommendation.targetWidth / r.recommendation.targetHeight).toBeCloseTo(1.5, 1)
    expect(r.recommendation.basis).toBe('estimate')
    expect(r.recommendation.estimatedSavingsPct).toBeGreaterThan(60) // 2048/6000 of the pixels, at a lower quality
  })
  it('leaves a small web-ready image alone', () => {
    const r = buildImageReport({ ...base, bytes: 90_000, width: 1200, height: 800 })
    expect(r.recommendation.action).toBe('none')
    expect(r.recommendation.estimatedSavingsPct).toBe(0)
  })
  it('suggests converting a photographic PNG, and keeps transparency out of JPEG', () => {
    const photo = buildImageReport({ name: 'p.png', format: 'png', bytes: 3_000_000, width: 1600, height: 1000, hasAlpha: false, exif: base.exif })
    expect(photo.recommendation.action).toBe('convert')
    expect(photo.recommendation.targetFormat).toBe('jpeg')
    const alpha = buildImageReport({ name: 'p.png', format: 'png', bytes: 3_000_000, width: 1600, height: 1000, hasAlpha: true, exif: base.exif })
    expect(alpha.recommendation.targetFormat).toBe('webp')
  })
  it('does not claim a canvas re-encode can shrink a PNG that only needs the same size', () => {
    const r = buildImageReport({ name: 'l.png', format: 'png', bytes: 800_000, width: 1000, height: 1000, hasAlpha: true, exif: base.exif })
    expect(r.recommendation.action).toBe('none')
    expect(r.recommendation.reasons.join(' ')).toMatch(/PNG optimiser/)
  })
  it('never recommends re-encoding an animated-capable GIF', () => {
    expect(buildImageReport({ name: 'a.gif', format: 'gif', bytes: 2_000_000, width: 800, height: 600, exif: base.exif }).recommendation.action).toBe('none')
  })
})
