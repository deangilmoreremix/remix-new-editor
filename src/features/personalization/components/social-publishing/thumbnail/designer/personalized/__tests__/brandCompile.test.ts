// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { designChecks, type ImageLayer } from '../../model'
import { applyBranding, type SenderBrand } from '../branding'
import { compileThumbnail, SAMPLE_DATA, TEMPLATES, type ThumbData } from '..'
import type { BrandingMode } from '../branding'

const measure = (text: string, font: string) => { const c = createCanvas(10, 10).getContext('2d'); c.font = font; return c.measureText(text).width }
const W = 1280, H = 720

/** Three different businesses: dark navy, bright yellow and vivid red, each with its own logo and three colours. */
const PROFILES: Array<Partial<ThumbData>> = [
  { businessName: 'Harbor Dental', firstName: 'Priya', logoUrl: 'https://a.example/harbor.png', brandColor: '#0b2a55', secondaryColor: '#14508f', accentColor: '#3fc1ff' },
  { businessName: 'Sunrise Bakery', firstName: 'Marco', logoUrl: 'https://b.example/sunrise.png', brandColor: '#ffd21f', secondaryColor: '#ff9f1c', accentColor: '#7a3e00' },
  { businessName: 'Redline Auto', firstName: 'Dana', logoUrl: 'https://c.example/redline.png', brandColor: '#d00000', secondaryColor: '#370617', accentColor: '#ffba08' },
]
const SENDER: SenderBrand = { logoUrl: 'https://me.example/agency.png', color: '#6d28d9', secondary: '#1e1b4b', accent: '#f472b6', logoPos: 'top-right' }
const MODES: BrandingMode[] = ['prospect', 'sender', 'both']
const sizes = { [SENDER.logoUrl]: { w: 400, h: 120 }, ...Object.fromEntries(PROFILES.map((p) => [p.logoUrl!, { w: 300, h: 300 }])) }
const build = (p: Partial<ThumbData>, mode: BrandingMode, extra: Partial<ThumbData> = {}) => applyBranding({ ...SAMPLE_DATA, isSample: false, ...p, ...extra }, mode, SENDER)
const imgs = (c: ReturnType<typeof compileThumbnail>) => c.project.layers.filter((l): l is ImageLayer => l.kind === 'image').map((l) => l.src)

describe('the same template with three businesses and all three branding modes', () => {
  const tpl = TEMPLATES.find((t) => t.needs.includes('logo')) ?? TEMPLATES[0]
  for (const [i, p] of PROFILES.entries()) {
    for (const mode of MODES) {
      it(`${p.businessName} / ${mode}: the right logos and colours, and readable text`, () => {
        const c = compileThumbnail(tpl, build(p, mode), { width: W, height: H, measure, assetSizes: sizes })
        const srcs = imgs(c)
        // whose logo is shown
        if (mode === 'sender') { expect(srcs).toContain(SENDER.logoUrl); expect(srcs).not.toContain(p.logoUrl) }
        if (mode === 'prospect') { expect(srcs).toContain(p.logoUrl); expect(srcs).not.toContain(SENDER.logoUrl) }
        if (mode === 'both') { expect(srcs).toContain(p.logoUrl); expect(srcs).toContain(SENDER.logoUrl) }
        // never another business's logo
        for (const other of PROFILES.filter((_, k) => k !== i)) expect(srcs).not.toContain(other.logoUrl)
        // the background wears the right colours
        const bg = c.project.background
        const wanted = mode === 'sender' ? SENDER.color : p.brandColor!
        const hue = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
        const [r, g, b] = hue(wanted)
        const dist = (x: string) => { const [a, bb, cc] = hue(x.startsWith('#') ? x : '#000000'); return Math.abs(a - r) + Math.abs(bb - g) + Math.abs(cc - b) }
        // the brand colour pulls the template's own ground towards it (a navy template tinted by a yellow brand ends up nearer yellow than it began)
        const closer = (x: string | undefined, base: string) => !!x && dist(x) < dist(base)
        expect(closer(bg.from, tpl.palette.from) || closer(bg.to, tpl.palette.to)).toBe(true)
      })
    }
  }
})

describe('readable text on any brand colour, every template', () => {
  // The existing checker flags a few things even without a brand (the play icon sits on a circle it cannot see). A brand must not add to them.
  const flagged = (c: ReturnType<typeof compileThumbnail>) => designChecks(c.project, measure).filter((w) => w.id === 'low-contrast' && !/Play icon/.test(w.message)).map((w) => w.message.split('"')[1])
  it('adds no low-contrast text on any of the 30 templates, for any of the three businesses and all three modes', () => {
    const worse: string[] = []
    for (const tpl of TEMPLATES) {
      const before = flagged(compileThumbnail(tpl, { ...SAMPLE_DATA, isSample: false }, { width: W, height: H, measure }))
      for (const p of PROFILES) for (const mode of MODES) {
        const after = flagged(compileThumbnail(tpl, build(p, mode), { width: W, height: H, measure, assetSizes: sizes }))
        if (after.length > before.length) worse.push(`${tpl.id} / ${p.businessName} / ${mode}: ${after.length} vs ${before.length} before (${[...new Set(after)].join(', ')})`)
      }
    }
    expect(worse).toEqual([])
  })
  it('uses an explicit accent colour only when it can be read on the background, and says nothing else', () => {
    const tpl = TEMPLATES.find((t) => t.id === 'meeting-invite')!
    const run = (accentColor: string) => compileThumbnail(tpl, { ...SAMPLE_DATA, isSample: false, brandColor: '#0b2a55', accentColor }, { width: W, height: H, measure })
    const fill = (c: ReturnType<typeof compileThumbnail>) => (c.project.layers.find((l) => l.name === 'Card header') as { fill: string }).fill.toLowerCase()
    expect(fill(run('#3fc1ff'))).toBe('#3fc1ff')            // reads on the ground: kept
    expect(fill(run('#0c2b57'))).not.toBe('#0c2b57')        // same colour as the ground: replaced
  })
})

describe('the sender logo corner', () => {
  const tpl = TEMPLATES[0]
  const place = (pos: SenderBrand['logoPos'], extra: Partial<ThumbData> = {}) => {
    const c = compileThumbnail(tpl, applyBranding({ ...SAMPLE_DATA, isSample: false, ...PROFILES[0], ...extra }, 'both', { ...SENDER, logoPos: pos }), { width: W, height: H, measure, assetSizes: sizes })
    const l = c.project.layers.find((x) => x.name === 'Sender logo')!
    return { cx: l.x + l.w / 2, cy: l.y + l.h / 2 }
  }
  it('puts the badge in each of the four corners', () => {
    for (const [pos, right, bottom] of [['bottom-left', false, true], ['bottom-right', true, true], ['top-left', false, false], ['top-right', true, false]] as const) {
      const { cx, cy } = place(pos)
      expect(cx > W / 2).toBe(right); expect(cy > H / 2).toBe(bottom)
    }
  })
  it('keeps clear of the duration badge in the bottom-right corner', () => {
    const withDur = place('bottom-right', { durationSeconds: 90 }), without = place('bottom-right', { durationSeconds: null })
    expect(withDur.cy).toBeLessThan(without.cy)
  })
  it('has no badge at all in their-brand and my-brand modes', () => {
    for (const mode of ['prospect', 'sender'] as const) {
      const c = compileThumbnail(tpl, applyBranding({ ...SAMPLE_DATA, isSample: false, ...PROFILES[0] }, mode, SENDER), { width: W, height: H, measure, assetSizes: sizes })
      expect(c.project.layers.some((l) => l.name === 'Sender logo plate')).toBe(false)
    }
  })
})
