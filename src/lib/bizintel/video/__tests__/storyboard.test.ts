import { describe, expect, it } from 'vitest'
import { VIDEO_META, buildStoryboard, validateVideoProps, videoExportStatus, type VideoId } from '../storyboard'
import { sampleFrames } from '../gifExport'

const FULL: Record<VideoId, any> = {
  'business-audit': { businessName: 'Acme', findings: [{ title: 'No mobile menu' }, { title: 'Slow home page' }], score: { value: 62, max: 100, kind: 'estimate' }, cta: 'Book a call' },
  'business-intro': { businessName: 'Acme', tagline: 'Plumbers', offerings: ['Repairs', 'Installs'], location: 'Leeds', cta: 'Call' },
  promo: { name: 'Filter', offerKind: 'product', benefit: 'Cleaner water', points: ['Easy fit'], price: '$49', cta: 'Buy' },
  'website-demo': { siteName: 'acme.example', currentImageUrl: '/a.png', proposedImageUrl: '/b.png', improvements: ['Clearer menu'], cta: 'Talk' },
  'competitor-comparison': { metrics: [{ label: 'Response time', unit: 'hours', kind: 'fact', source: 'Public listings', rows: [{ label: 'You', value: 4, highlight: true }, { label: 'Rival', value: 9 }] }] },
  'business-stats': { businessName: 'Acme', stats: [{ value: '120', label: 'Jobs', kind: 'fact', source: 'Job log' }, { value: '4.8', label: 'Rating', kind: 'estimate' }], cta: 'Call' },
  proposal: { businessName: 'Acme', preparedFor: 'Beta Ltd', summary: 'A new site', deliverables: ['Design', 'Build'], timeline: [{ step: 'Design', when: 'Week 1' }], price: '$2,000', cta: 'Accept' },
  'intro-outro': { mode: 'outro', businessName: 'Acme', website: 'acme.example', cta: 'Visit us' },
  'animated-infographic': { title: 'Visitors', bars: [{ label: 'Mon', value: 10 }, { label: 'Tue', value: 20 }], kind: 'estimate', takeaway: 'Tuesday is busiest' },
}

describe('video templates', () => {
  it('has the nine templates', () => { expect(VIDEO_META.map((m) => m.id).sort()).toEqual(Object.keys(FULL).sort()) })
  for (const id of Object.keys(FULL) as VideoId[]) {
    it(`${id}: complete props give a placeholder-free storyboard`, () => {
      expect(validateVideoProps(id, FULL[id])).toMatchObject({ ok: true, missing: [] })
      const sb = buildStoryboard(id, FULL[id])
      expect(sb.placeholders).toEqual([])
      expect(sb.scenes.length).toBeGreaterThan(0)
      expect(sb.durationInFrames).toBe(sb.scenes.reduce((s, x) => s + x.frames, 0))
      expect(sb.durationInFrames).toBeGreaterThan(30)
      expect(videoExportStatus(sb).ok).toBe(true)
    })
    it(`${id}: empty props give placeholders, never invented data`, () => {
      const sb = buildStoryboard(id, {})
      expect(sb.placeholders.length).toBeGreaterThan(0)
      expect(videoExportStatus(sb).ok).toBe(false)
      expect(JSON.stringify(sb.scenes.map(({ frames: _f, ...rest }) => rest))).not.toMatch(/\d/) // no figures appear until the customer supplies them
      for (const s of sb.scenes) if (s.kind === 'stat' || s.kind === 'bars') expect(s.placeholder).toBe(true)
    })
  }
  it('sizes follow the format', () => {
    expect(buildStoryboard('intro-outro', FULL['intro-outro'], 'vertical')).toMatchObject({ width: 1080, height: 1920 })
    expect(buildStoryboard('intro-outro', FULL['intro-outro'])).toMatchObject({ width: 1920, height: 1080 })
  })
  it('statistics must be facts with a source or estimates', () => {
    expect(validateVideoProps('business-stats', { stats: [{ value: '1', label: 'x', kind: 'fact' }] }).ok).toBe(false)
    expect(validateVideoProps('competitor-comparison', { metrics: [{ label: 'm', kind: 'fact', rows: [{ label: 'a', value: 1 }] }] }).ok).toBe(false)
    expect(validateVideoProps('animated-infographic', { title: 't', bars: [{ label: 'a', value: 1 }] }).ok).toBe(false)
    const sb = buildStoryboard('business-stats', FULL['business-stats'])
    const stats = sb.scenes.filter((s) => s.kind === 'stat')
    expect(stats.map((s: any) => s.tag)).toEqual(['fact', 'estimate'])
    expect(sb.disclosures.join(' ')).toMatch(/estimates/)
  })
  it('rejects bad types, sizes and urls', () => {
    expect(validateVideoProps('business-intro', { businessName: 5 }).ok).toBe(false)
    expect(validateVideoProps('business-intro', { offerings: Array(9).fill('a') }).ok).toBe(false)
    expect(validateVideoProps('promo', { imageUrl: 'javascript:1' }).ok).toBe(false)
    expect(validateVideoProps('business-audit', { score: { value: 120, max: 100, kind: 'estimate' } }).ok).toBe(false)
    expect(() => buildStoryboard('promo', { name: 5 })).toThrow(/Invalid video props/)
  })
})

describe('gif frame sampling', () => {
  it('samples evenly from the first to the last frame of the span', () => {
    expect(sampleFrames(300, 30, 8, 3)).toHaveLength(24)
    const f = sampleFrames(300, 30, 8, 3)
    expect(f[0]).toBe(0)
    expect(f[f.length - 1]).toBe(90)
    expect(sampleFrames(10, 30, 8, 3).every((n) => n < 10)).toBe(true)
  })
})
