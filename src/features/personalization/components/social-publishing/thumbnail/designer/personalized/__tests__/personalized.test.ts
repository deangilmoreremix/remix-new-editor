// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { designChecks, sanitizeProject, textLayout } from '../../model'
import { renderProject } from '../../render'
import {
  TEMPLATES, CATEGORIES, searchTemplates, compileThumbnail, animationFrames, OUTPUT_FORMATS, heuristicMeasure, checkQuality,
  recommendTemplates, buildEmailSnippet, thumbnailAlt, assignVariant, reportAb, runBatch, retryable, degradeSteps, fitGif, frameCount,
  toThumbData, SAMPLE_DATA, pickWording, scrubTokens, clampText, domainOf, type ThumbData,
} from '..'

const measure = (text: string, font: string) => { const c = createCanvas(10, 10).getContext('2d'); c.font = font; return c.measureText(text).width }
const real = (over: Partial<ThumbData> = {}): ThumbData => ({ ...SAMPLE_DATA, isSample: false, ...over })
const surface = (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never } }
const pngOf = (p: ReturnType<typeof compileThumbnail>['project']) => {
  const c = createCanvas(p.width, p.height)
  renderProject(c.getContext('2d') as never, p, {}, { createSurface: surface })
  return c
}
const hasToken = (s: string) => /\{\{|\}\}/.test(s)

describe('library', () => {
  it('has 30 distinct templates across the categories, all searchable', () => {
    expect(TEMPLATES).toHaveLength(30)
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(30)
    expect(TEMPLATES.map((t) => t.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1))
    for (const t of TEMPLATES) expect(CATEGORIES).toContain(t.category)
    expect(searchTemplates('restaurant').map((t) => t.id)).toContain('restaurant')
    expect(searchTemplates('qr scan').map((t) => t.id)).toEqual(['qr-card'])
    expect(searchTemplates('', { category: 'Animated' })).toHaveLength(2)
  })
  it('is data over shared layouts, not 30 renderers', () => {
    expect(new Set(TEMPLATES.map((t) => t.layout)).size).toBeLessThanOrEqual(8)
  })
})

describe('compile: every template at every format', () => {
  for (const t of TEMPLATES) {
    it(`${t.number}. ${t.name} compiles valid, readable, token-free projects in all formats`, () => {
      for (const f of OUTPUT_FORMATS) {
        const c = compileThumbnail(t, real({ businessName: 'Acme Dental' }), { width: f.width, height: f.height, measure: heuristicMeasure })
        expect(sanitizeProject(c.project)).not.toBeNull()
        for (const l of c.project.layers) if (l.kind === 'text') { expect(hasToken(l.text)).toBe(false); expect(l.text).not.toMatch(/undefined|null|NaN/) }
        expect(c.project.layers.some((l) => l.kind === 'text' && l.text.length > 1)).toBe(true)
      }
    })
  }
  it('every template previews as real, different pixels', () => {
    const sums = TEMPLATES.map((t) => {
      const c = pngOf(compileThumbnail(t, SAMPLE_DATA, { width: 320, height: 180, measure, placeholders: true }).project)
      const d = c.getContext('2d').getImageData(0, 0, 320, 180).data
      let h = 0; for (let i = 0; i < d.length; i += 17) h = (h * 31 + d[i]) | 0
      return h
    })
    expect(new Set(sums).size).toBe(30)
  })
})

describe('personalization', () => {
  it('never shows a token or fabricates a name when fields are missing', () => {
    const c = compileThumbnail(TEMPLATES[0], real({ firstName: '', fullName: '', businessName: '', website: '', domain: '' }), { width: 1280, height: 720, measure })
    expect(c.text.headline).toBe('A quick video for you')
    expect(hasToken(c.text.headline + c.text.subtitle)).toBe(false)
    expect(c.project.layers.filter((l) => l.kind === 'image')).toHaveLength(0)
  })
  it('uses the most personal wording that fully resolves', () => {
    expect(pickWording(['{{firstName}} at {{businessName}}', '{{firstName}}', 'Hi'], real({ businessName: '' }))).toBe('Alex')
    expect(scrubTokens('Hi {{nope}}, welcome')).toBe('Hi, welcome')
  })
  it('reads the canonical profile through the app resolver', () => {
    const d = toThumbData({ contact: { firstName: 'Priya', lastName: 'Nair', company: 'Nair Dental' }, website: { url: 'https://www.nairdental.com/x', screenshotUrl: 'https://cdn.example.com/s.png' }, company: { industry: 'Dental clinic' }, assets: { logo: [] } })
    expect(d.firstName).toBe('Priya'); expect(d.fullName).toBe('Priya Nair'); expect(d.businessName).toBe('Nair Dental')
    expect(d.domain).toBe('nairdental.com'); expect(d.screenshotUrl).toBe('https://cdn.example.com/s.png'); expect(d.logoUrl).toBe('')
  })
  it('drops unsafe picture URLs', () => {
    expect(toThumbData({ website: { screenshotUrl: 'javascript:alert(1)' } }).screenshotUrl).toBe('')
    expect(domainOf('not a url')).toBe('')
  })
  it('long names and unicode fit their boxes', () => {
    const long = 'The International Association of Extraordinarily Long Business Names and Holdings LLC'
    for (const name of [long, '山田 太郎 株式会社', 'Zoë Ünal-Çelik 🚀', 'العربية للتجارة']) {
      const c = compileThumbnail(TEMPLATES[0], real({ firstName: name, businessName: name, fullName: name }), { width: 600, height: 338, measure })
      for (const l of c.project.layers) if (l.kind === 'text') { const lay = textLayout(l, measure); expect(lay.height).toBeLessThanOrEqual(l.h + 1) }
    }
    expect(clampText('a'.repeat(100), 20).endsWith('…')).toBe(true)
  })
  it('multi-line headlines wrap inside the box', () => {
    const c = compileThumbnail(TEMPLATES[0], real({ firstName: 'Bartholomew', businessName: 'Fitzgerald & Sons Plumbing Services' }), { width: 1280, height: 720, measure })
    const h = c.project.layers.find((l) => l.kind === 'text' && l.name === 'Headline')!
    expect(h.kind === 'text' && textLayout(h, measure).lines.length).toBeGreaterThan(1)
  })
  it('only real pictures appear in exports; placeholders only in previews', () => {
    const exp = compileThumbnail(TEMPLATES[0], real(), { width: 1280, height: 720, measure })
    expect(exp.project.layers.some((l) => /preview/i.test(l.name))).toBe(false)
    expect(exp.missing).toEqual(expect.arrayContaining(['screenshot', 'presenter', 'logo']))
    const prev = compileThumbnail(TEMPLATES[0], SAMPLE_DATA, { width: 1280, height: 720, measure, placeholders: true })
    expect(prev.project.layers.some((l) => /preview/i.test(l.name))).toBe(true)
  })
  it('places real assets, with a rounded portrait mask on the presenter', () => {
    const c = compileThumbnail(TEMPLATES[0], real({ screenshotUrl: 'https://x/s.png', presenterUrl: 'https://x/p.png', logoUrl: 'https://x/l.png' }), { width: 1280, height: 720, measure })
    expect(c.used).toEqual(['screenshot', 'presenter', 'logo'])
    expect(c.project.layers.find((l) => l.kind === 'image' && l.role === 'subject')).toMatchObject({ mask: 'rounded' })
  })
  it('uses brand colours and keeps text readable on them', () => {
    const plain = compileThumbnail(TEMPLATES[1], real(), { width: 1280, height: 720, measure })
    const c = compileThumbnail(TEMPLATES[1], real({ brandColor: '#fff200' }), { width: 1280, height: 720, measure })
    // the brand colour tints the template's own palette (it does not flatten every layout to one colour)
    expect(c.project.background.from).not.toBe(plain.project.background.from)
    const lum = (hex: string) => { const n = parseInt(hex.replace('#', '').slice(0, 6), 16); const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) }
    const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
    const head = c.project.layers.find((l) => l.kind === 'text' && l.name === 'Headline')
    const label = head ?? c.project.layers.find((l) => l.kind === 'text')
    expect(label && label.kind === 'text').toBe(true)
    const color = (label as { color: string }).color
    // The greeting headline is written on the whiteboard, so that is the surface it must be readable on.
    const board = c.project.layers.find((l) => l.kind === 'shape' && l.name === 'Whiteboard') as { fill: string } | undefined
    expect(board).toBeTruthy()
    expect(ratio(color, board!.fill)).toBeGreaterThanOrEqual(3)
  })
})

describe('real rendering', () => {
  it('renders a personalized thumbnail with a real picture, not blank', async () => {
    const shot = createCanvas(800, 450); const sc = shot.getContext('2d'); sc.fillStyle = '#e11d48'; sc.fillRect(0, 0, 800, 450); sc.fillStyle = '#fff'; sc.fillRect(40, 40, 300, 60)
    const img = await loadImage(shot.toBuffer('image/png'))
    const c = compileThumbnail(TEMPLATES[0], real({ screenshotUrl: 'https://x/s.png' }), { width: 600, height: 338, measure, assetSizes: { 'https://x/s.png': { w: 800, h: 450 } } })
    const out = createCanvas(600, 338)
    renderProject(out.getContext('2d') as never, c.project, { 'https://x/s.png': img as never }, { createSurface: surface })
    const px = out.getContext('2d').getImageData(0, 0, 600, 338).data
    let red = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] < 60 && px[i + 2] < 100) red++
    expect(red).toBeGreaterThan(5000) // the screenshot is really in the picture
    expect(out.toBuffer('image/png').length).toBeGreaterThan(5000)
  })
  it('GIF frame 0 equals the still, and later frames differ', () => {
    const c = compileThumbnail(TEMPLATES[28], real({ presenterUrl: 'https://x/p.png' }), { width: 600, height: 338, measure })
    const frames = animationFrames(c, 24)
    expect(frames).toHaveLength(24)
    expect(frames[0].layers).toEqual(c.project.layers)
    expect(JSON.stringify(frames[12].layers)).not.toBe(JSON.stringify(frames[0].layers))
    expect(JSON.stringify(frames[0])).toBe(JSON.stringify(frames[0]))
  })
  it('pixel output of frame 0 matches the still exactly (preview/export consistency)', () => {
    const c = compileThumbnail(TEMPLATES[1], real(), { width: 600, height: 338, measure })
    const a = pngOf(c.project).toBuffer('image/png'); const b = pngOf(animationFrames(c, 8)[0]).toBuffer('image/png')
    expect(Buffer.compare(a, b)).toBe(0)
  })
})

describe('quality check', () => {
  it('scores a good design high and explains problems', () => {
    const good = checkQuality({ project: compileThumbnail(TEMPLATES[0], real(), { width: 1280, height: 720, measure }).project, measure })
    expect(good.score).toBeGreaterThanOrEqual(80)
    expect(good.disclaimer).toMatch(/does not predict/)
    const proj = compileThumbnail(TEMPLATES[0], real({ firstName: 'x' }), { width: 1280, height: 720, measure, noPlayButton: true }).project
    const r = checkQuality({ project: proj, measure, logoAvailable: true, bytes: 3 * 1048576, maxBytes: 2 * 1048576 })
    expect(r.issues.map((i) => i.fix)).toEqual(expect.arrayContaining(['add-play-button', 'add-logo', 'reduce-gif']))
    expect(r.score).toBeLessThan(good.score)
  })
  it('leaves unmeasured categories out instead of inventing numbers', () => {
    const r = checkQuality({ project: compileThumbnail(TEMPLATES[0], real(), { width: 600, height: 338, measure }).project, measure })
    expect(r.categories.find((c) => c.id === 'face')!.score).toBeNull()
    expect(r.categories.find((c) => c.id === 'sharpness')!.score).toBeNull()
  })
  it('flags a cropped face and a wrong export size', () => {
    const r = checkQuality({ project: compileThumbnail(TEMPLATES[0], real(), { width: 600, height: 338, measure }).project, measure, faces: [{ x: -0.05, y: 0.1, w: 0.2, h: 0.3 }], expected: { width: 1280, height: 720 } })
    expect(r.issues.some((i) => i.category === 'face')).toBe(true)
    expect(r.issues.some((i) => i.fix === 'resize')).toBe(true)
  })
})

describe('recommendations', () => {
  const ids = (d: Partial<ThumbData>, ctx = {}) => recommendTemplates(real(d), ctx, 4).map((r) => r.template.id)
  it('matches industry and assets', () => {
    expect(ids({ industry: 'Real estate agency', photoUrls: ['https://x/p.jpg'] })[0]).toBe('real-estate')
    expect(ids({ industry: 'Italian restaurant', photoUrls: ['https://x/p.jpg'] })[0]).toBe('restaurant')
    expect(ids({ industry: 'Dental clinic' })[0]).toBe('professional-services')
    expect(ids({ industry: 'Marketing agency', screenshotUrl: 'https://x/s.png', presenterUrl: 'https://x/p.png' })[0]).toMatch(/website|agency|audit/)
    expect(ids({ screenshotUrl: 'https://x/s.png', presenterUrl: 'https://x/p.png' })[0]).toBe('website-spotlight')
    expect(ids({}, { existingCustomer: true })).toEqual(expect.arrayContaining([expect.stringMatching(/follow-up|thank-you|onboarding|testimonial|meeting/)]))
  })
  it('returns 3-6 different layouts, and never suggests QR without a QR unless printing', () => {
    const r = recommendTemplates(real({ industry: 'Restaurant' }), {}, 5)
    expect(r.length).toBeGreaterThanOrEqual(3)
    expect(new Set(r.map((x) => x.template.layout)).size).toBe(r.length)
    expect(r.some((x) => x.template.id === 'qr-card')).toBe(false)
    expect(ids({}, { channel: 'print' })[0]).toBe('qr-card')
  })
})

describe('email snippet', () => {
  it('links the picture to the landing page and escapes everything', () => {
    const s = buildEmailSnippet({ videoUrl: 'https://go.example.com/v/abc?x=1&y="2"', thumbnailUrl: 'https://cdn.example.com/t.gif', alt: 'Hi <b>"Bob"</b>' })!
    expect(s.html).toContain('<a href="https://go.example.com/v/abc?x=1&amp;y=%222%22"')
    expect(s.html).toContain('alt="Hi &lt;b&gt;&quot;Bob&quot;&lt;/b&gt;"')
    expect(s.html).toContain('width="600"'); expect(s.html).not.toMatch(/<video|<iframe|<script/)
    expect(s.text).toContain('https://go.example.com/v/abc')
  })
  it('refuses javascript:, data: and relative URLs', () => {
    expect(buildEmailSnippet({ videoUrl: 'javascript:alert(1)', thumbnailUrl: 'https://x/t.png' })).toBeNull()
    expect(buildEmailSnippet({ videoUrl: 'https://x/v', thumbnailUrl: 'data:image/png;base64,AAAA' })).toBeNull()
    expect(buildEmailSnippet({ videoUrl: '/v/abc', thumbnailUrl: 'https://x/t.png' })).toBeNull()
    expect(buildEmailSnippet({ videoUrl: 'https://x/v', thumbnailUrl: '/t.png' })).toBeNull()
    expect(buildEmailSnippet({ videoUrl: 'http://x/v', thumbnailUrl: 'https://x/t.png' })).toBeNull()
  })
  it('writes accessible alt text without inventing names', () => {
    expect(thumbnailAlt('', '')).toBe('Play your personalized video')
    expect(thumbnailAlt('Sam', 'Acme')).toContain('Sam at Acme')
  })
})

describe('A/B testing', () => {
  it('assigns consistently and roughly evenly', () => {
    expect(assignVariant('c1', 'a@x.com', 3)).toBe(assignVariant('c1', 'a@x.com', 3))
    const counts = [0, 0, 0]; for (let i = 0; i < 3000; i++) counts[assignVariant('camp', `user${i}`, 3)]++
    for (const c of counts) expect(c).toBeGreaterThan(850)
  })
  it('does not claim a winner on a small sample', () => {
    const r = reportAb([{ id: 'A', sent: 40, clicks: 10 }, { id: 'B', sent: 40, clicks: 2 }])
    expect(r.verdict).toBe('not-enough-data')
  })
  it('reports a difference only when the intervals separate', () => {
    expect(reportAb([{ id: 'A', sent: 1000, clicks: 200 }, { id: 'B', sent: 1000, clicks: 100 }]).verdict).toBe('difference-observed')
    expect(reportAb([{ id: 'A', sent: 200, clicks: 22 }, { id: 'B', sent: 200, clicks: 20 }]).verdict).toBe('no-clear-difference')
  })
})

describe('batch queue', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ key: `c${i}`, input: i }))
  it('never exceeds the concurrency bound and finishes all', async () => {
    let live = 0, peak = 0
    const r = await runBatch({ items, concurrency: 3, run: async (n) => { live++; peak = Math.max(peak, live); await new Promise((x) => setTimeout(x, 1)); live--; return n * 2 } })
    expect(peak).toBeLessThanOrEqual(3); expect(r.every((x) => x.status === 'done')).toBe(true)
  })
  it('isolates failures, retries them, and resumes without redoing finished work', async () => {
    const first = await runBatch({ items, run: async (n) => { if (n % 10 === 0) throw new Error('boom'); return n } })
    expect(first.filter((x) => x.status === 'failed')).toHaveLength(10)
    const done = Object.fromEntries(first.filter((x) => x.status === 'done').map((x) => [x.key, x.result as number]))
    let ran = 0
    const second = await runBatch({ items, skip: done, run: async (n) => { ran++; return n } })
    expect(ran).toBe(10); expect(second.every((x) => x.status === 'done')).toBe(true)
    expect(retryable(items, first)).toHaveLength(10)
  })
  it('cancels promptly and reports the rest as cancelled', async () => {
    const ac = new AbortController(); let ran = 0
    const r = await runBatch({ items, concurrency: 2, signal: ac.signal, run: async () => { ran++; if (ran === 5) ac.abort(); await new Promise((x) => setTimeout(x, 1)) } })
    expect(ran).toBeLessThan(15); expect(r.filter((x) => x.status === 'cancelled').length).toBeGreaterThan(80)
  })
  it('handles 1000 items with a bounded pool', async () => {
    const big = Array.from({ length: 1000 }, (_, i) => ({ key: `k${i}`, input: i }))
    let live = 0, peak = 0
    const r = await runBatch({ items: big, concurrency: 4, run: async (n) => { live++; peak = Math.max(peak, live); live--; return n } })
    expect(r).toHaveLength(1000); expect(peak).toBeLessThanOrEqual(4)
  })
})

describe('email GIF budget', () => {
  it('defaults to the email spec and only shrinks', () => {
    const steps = degradeSteps()
    expect(steps[0]).toMatchObject({ width: 600, height: 338, seconds: 3, fps: 8 })
    for (let i = 1; i < steps.length; i++) expect(frameCount(steps[i]) * steps[i].width * steps[i].colors).toBeLessThanOrEqual(frameCount(steps[i - 1]) * steps[i - 1].width * steps[i - 1].colors)
  })
  it('picks the first setting that fits, or says it cannot', async () => {
    const ok = await fitGif(async (s) => frameCount(s) * s.width * 8 * (s.colors / 256) * 5, 2 * 1048576)
    expect(ok.fits).toBe(true)
    const no = await fitGif(async () => 99 * 1048576, 2 * 1048576)
    expect(no.fits).toBe(false); expect(no.attempts).toBe(degradeSteps().length)
  })
})

import { scaleProject, sameShape } from '..'
describe('resize', () => {
  it('scales a design uniformly and keeps text inside its boxes', () => {
    const c = compileThumbnail(TEMPLATES[0], real({ businessName: 'Acme Dental' }), { width: 1280, height: 720, measure })
    const s = scaleProject(c.project, 600)
    expect([s.width, s.height]).toEqual([600, 338])
    expect(sameShape(s, c.project)).toBe(true)
    for (const l of s.layers) if (l.kind === 'text') expect(textLayout(l, measure).height).toBeLessThanOrEqual(l.h + 2)
  })
  it('relays out for a different shape instead of stretching', () => {
    const wide = compileThumbnail(TEMPLATES[0], real(), { width: 1280, height: 720, measure })
    const tall = compileThumbnail(TEMPLATES[0], real(), { width: 1080, height: 1920, measure })
    expect(sameShape(wide.project, tall.project)).toBe(false)
    expect(tall.project.height).toBe(1920)
  })
})
describe('greeting layout with a presenter', () => {
  it('keeps the headline clear of the presenter portrait in square and tall shapes', () => {
    const tpl = TEMPLATES.find((t) => t.id === 'personal-greeting')!
    for (const [w, h] of [[1080, 1080], [1080, 1920], [1080, 1350]]) {
      const c = compileThumbnail(tpl, { ...SAMPLE_DATA, isSample: false, firstName: 'Alexandria', presenterUrl: 'data:image/png;base64,AAAA' }, { width: w, height: h, measure: heuristicMeasure, assetSizes: { 'data:image/png;base64,AAAA': { w: 800, h: 800 } } })
      const bubble = c.project.layers.find((l: any) => l.kind === 'image' && l.mask === 'rounded') as any
      expect(bubble, `${w}x${h} presenter`).toBeTruthy()
      // the greeting is written on the whiteboard; no text layer may run under the presenter portrait
      const texts = c.project.layers.filter((l: any) => l.kind === 'text' && /Alexandria/.test(l.text)) as any[]
      expect(texts.length, `${w}x${h} greeting text`).toBeGreaterThan(0)
      for (const t of texts) {
        // the ink the text really occupies (not its whole box) against the presenter's portrait box
        const lay = textLayout(t, heuristicMeasure)
        const x0 = t.align === 'center' ? t.x + (t.w - lay.widest) / 2 : t.align === 'right' ? t.x + t.w - lay.widest : t.x
        const overlapX = Math.min(x0 + lay.widest, bubble.x + bubble.w) - Math.max(x0, bubble.x)
        const overlapY = Math.min(t.y + lay.height, bubble.y + bubble.h) - Math.max(t.y, bubble.y)
        expect(overlapX > 0 && overlapY > 0, `${w}x${h} greeting under presenter`).toBe(false)
      }
    }
  })
})

describe('drawable sizes', () => {
  it('reads a playing video by its intrinsic size, not its empty width attribute', async () => {
    const { sizeOf } = await import('../outreachBridge')
    expect(sizeOf({ videoWidth: 1280, videoHeight: 720, width: 0, height: 0 } as never)).toEqual({ w: 1280, h: 720 })
    expect(sizeOf({ naturalWidth: 400, naturalHeight: 300, width: 40, height: 30 } as never)).toEqual({ w: 400, h: 300 })
    expect(sizeOf({ width: 600, height: 338 } as never)).toEqual({ w: 600, h: 338 })
  })
})

describe('review fixes', () => {
  it('recognises hyphenated and underscored industry names', async () => {
    const { industryOf } = await import('../data')
    expect(industryOf('real-estate')).toBe('real-estate')
    expect(industryOf('Real_Estate agency')).toBe('real-estate')
    expect(industryOf('real estate')).toBe('real-estate')
  })
  it('still recognises e-commerce after the hyphen is normalised', async () => {
    const { industryOf } = await import('../data')
    expect(industryOf('e-commerce')).toBe('ecommerce')
    expect(industryOf('E-Commerce store')).toBe('ecommerce')
    expect(industryOf('ecommerce')).toBe('ecommerce')
  })
  it('personal-greeting: the greeting headline keeps the Headline identity so its GIF motion works', () => {
    const tpl = TEMPLATES.find((t) => t.id === 'personal-greeting')!
    const c = compileThumbnail(tpl, real({ presenterUrl: 'https://x/p.png' }), { width: 600, height: 338, measure })
    const heads = c.project.layers.filter((l) => l.kind === 'text' && l.name === 'Headline')
    expect(heads.length).toBeGreaterThan(0)
    const frames = animationFrames(c, 12)
    const opacityAt = (i: number) => (frames[i].layers.find((l) => l.kind === 'text' && l.name === 'Headline') as any).opacity
    expect(opacityAt(6)).toBeLessThan(opacityAt(0))
  })
  it('does not score the export category when there is nothing to measure it against', () => {
    const project = compileThumbnail(TEMPLATES[0], real(), { width: 600, height: 338, measure }).project
    const bare = checkQuality({ project, measure }).categories.find((c) => c.id === 'export')
    expect(bare?.score).toBeNull()
    const measured = checkQuality({ project, measure, expected: { width: 600, height: 338 } }).categories.find((c) => c.id === 'export')
    expect(measured?.score).toBe(100)
  })
  it('checks single-character headlines (CJK, symbols) for readability', () => {
    const project = compileThumbnail(TEMPLATES[0], real(), { width: 600, height: 338, measure }).project
    const text = project.layers.find((l) => l.kind === 'text' && !l.hidden)
    const only = { ...project, layers: project.layers.filter((l) => l.kind !== 'text' || l === text).map((l) => (l === text && l.kind === 'text' ? { ...l, text: '愛', name: 'Headline' } : l)) }
    expect(checkQuality({ project: only as typeof project, measure }).issues.some((i) => /There is no text/.test(i.message))).toBe(false)
  })
})

describe('empty states: no pictures supplied', () => {
  const bare = real({ firstName: 'Priya', fullName: 'Priya Nair', businessName: 'Nair Dental', domain: 'nairdental.com', logoUrl: '', screenshotUrl: '', presenterUrl: '', photoUrls: [], productUrls: [], serviceUrls: [], contactPhotoUrl: '', beforeUrl: '', afterUrl: '', qrUrl: '' })
  const whitish = (f: string) => { const m = /^#([0-9a-f]{6})$/i.exec(f || ''); if (m) { const n = parseInt(m[1], 16); return ((n >> 16) & 255) > 225 && ((n >> 8) & 255) > 225 && (n & 255) > 215 }; const q = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(f || ''); return !!q && +q[1] > 225 && +q[2] > 225 && +q[3] > 215 && (q[4] === undefined || +q[4] >= 0.6) }
  for (const t of TEMPLATES) {
    it(`${t.number}. ${t.name}: an export has no stand-ins and no empty white frame`, () => {
      const c = compileThumbnail(t, bare, { width: 1280, height: 720, measure })
      const L = c.project.layers
      expect(L.some((l) => /preview/i.test(l.name))).toBe(false)
      L.forEach((l, i) => {
        if (l.kind !== 'shape' || !(l.shape === 'rect' || l.shape === 'circle') || !whitish(l.fill) || l.w * l.h < 0.06 * 1280 * 720) return
        const cx = (o: { x: number; w: number }) => o.x + o.w / 2, cy = (o: { y: number; h: number }) => o.y + o.h / 2
        const covered = L.slice(i + 1).some((o) => (o.kind === 'image' || (o.kind === 'text' && o.text.trim())) && cx(o) > l.x && cx(o) < l.x + l.w && cy(o) > l.y && cy(o) < l.y + l.h)
        expect(covered, `${l.name} is an empty white frame`).toBe(true)
      })
      // the text still fits and still reads
      expect(designChecks(c.project, measure).filter((w) => w.id === 'clipped-text')).toEqual([])
    })
  }
  it('previews say what to add; exports never carry those labels', () => {
    const prev = compileThumbnail(TEMPLATES[0], bare, { width: 1280, height: 720, measure, placeholders: true })
    expect(prev.project.layers.some((l) => l.kind === 'text' && l.text === 'Add a website picture')).toBe(true)
    const exp = compileThumbnail(TEMPLATES[0], bare, { width: 1280, height: 720, measure })
    expect(exp.project.layers.some((l) => l.kind === 'text' && /^Add an? /.test(l.text))).toBe(false)
  })
  it('a QR card with no QR code does not promise one; before and after with no pictures does not claim a comparison', () => {
    const qr = compileThumbnail(TEMPLATES.find((t) => t.id === 'qr-card')!, bare, { width: 1280, height: 720, measure })
    expect(JSON.stringify(qr.project.layers)).not.toMatch(/SCAN TO WATCH/)
    expect(qr.text.headline).not.toMatch(/scan/i)
    const ba = compileThumbnail(TEMPLATES.find((t) => t.id === 'before-after')!, bare, { width: 1280, height: 720, measure })
    expect(JSON.stringify(ba.project.layers)).not.toMatch(/BEFORE|AFTER/)
    const withQr = compileThumbnail(TEMPLATES.find((t) => t.id === 'qr-card')!, { ...bare, qrUrl: 'https://x/q.png' }, { width: 1280, height: 720, measure })
    expect(JSON.stringify(withQr.project.layers)).toMatch(/SCAN TO WATCH/)
  })
  it('one before picture fills the frame with its own label instead of an empty second panel', () => {
    const c = compileThumbnail(TEMPLATES.find((t) => t.id === 'before-after')!, { ...bare, beforeUrl: 'https://x/b.png' }, { width: 1280, height: 720, measure })
    expect(c.project.layers.filter((l) => l.kind === 'image')).toHaveLength(1)
    expect(c.project.layers.some((l) => l.name === 'Divider')).toBe(false)
  })
})
