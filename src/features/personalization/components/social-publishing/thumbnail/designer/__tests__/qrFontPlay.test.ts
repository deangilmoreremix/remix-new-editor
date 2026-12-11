// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { makeQrDataUrl, applyBrandFont, setPlayButton, hasPlayButton, playSize, compileThumbnail, getTemplate, SAMPLE_DATA, heuristicMeasure, FONT_TYPES } from '../personalized'

describe('QR code', () => {
  it('makes a real PNG for a valid link and nothing for an unsafe one', async () => {
    const u = await makeQrDataUrl('https://smartvid.app/p/abc123?c=xyz')
    expect(u!.startsWith('data:image/png;base64,')).toBe(true)
    const buf = Buffer.from(u!.split(',')[1], 'base64')
    expect([...buf.slice(1, 4)]).toEqual([80, 78, 71])
    expect(await makeQrDataUrl('javascript:alert(1)')).toBeNull()
    expect(await makeQrDataUrl('  ')).toBeNull()
    expect(await makeQrDataUrl('/v/abc')).toBeNull()
    expect(await makeQrDataUrl('http://smartvid.app/p/a')).toBeNull()
  })
  it('fills the QR template slot when a link is given', async () => {
    const qrUrl = (await makeQrDataUrl('https://smartvid.app/p/a'))!
    const c = compileThumbnail(getTemplate('qr-card')!, { ...SAMPLE_DATA, isSample: false, firstName: 'Priya', qrUrl }, { width: 1280, height: 720, measure: heuristicMeasure, assetSizes: { [qrUrl]: { w: 480, h: 480 } } })
    expect(c.missing).not.toContain('qr')
    expect(c.project.layers.some((l) => l.kind === 'image' && l.src === qrUrl)).toBe(true)
  })
})

describe('brand font', () => {
  it('applies to text layers but not the play icon, and accepts only font files', () => {
    const c = compileThumbnail(getTemplate('website-spotlight')!, { ...SAMPLE_DATA, isSample: false, firstName: 'Priya' }, { width: 1280, height: 720, measure: heuristicMeasure })
    const out = applyBrandFont(c.project, 'Brand Acme')
    const texts = out.layers.filter((l) => l.kind === 'text')
    expect(texts.length).toBeGreaterThan(0)
    for (const t of texts) if (t.kind === 'text') expect(t.name === 'Play icon' || t.fontFamily.startsWith('"Brand Acme"')).toBe(true)
    expect(applyBrandFont(c.project, '')).toBe(c.project)
    expect(FONT_TYPES.test('a.woff2')).toBe(true); expect(FONT_TYPES.test('a.exe')).toBe(false)
  })
})

describe('play button controls', () => {
  it('resizes about its centre and restyles', () => {
    const c = compileThumbnail(getTemplate('website-spotlight')!, { ...SAMPLE_DATA, isSample: false, firstName: 'Priya' }, { width: 1280, height: 720, measure: heuristicMeasure })
    expect(hasPlayButton(c.project)).toBe(true)
    const before = c.project.layers.find((l) => l.kind === 'shape' && l.name === 'Play button')!
    const out = setPlayButton(c.project, { size: playSize(c.project) * 1.5, style: 'light' })
    const after = out.layers.find((l) => l.kind === 'shape' && l.name === 'Play button')!
    expect(Math.abs(after.w - before.w * 1.5)).toBeLessThan(1)
    expect(Math.abs(after.x + after.w / 2 - (before.x + before.w / 2))).toBeLessThan(1)
    expect(after.kind === 'shape' && after.fill).toContain('255,255,255')
    expect(setPlayButton({ ...c.project, layers: [] }, { size: 90 }).layers).toEqual([])
  })
})
void createCanvas
