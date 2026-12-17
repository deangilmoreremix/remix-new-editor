import { describe, expect, it } from 'vitest'
import { createProject, makeShapeLayer, addLayer } from '../../model'
import { SAMPLE_DATA } from '../data'
import { applyBranding, keepLocked } from '../branding'

const prospect = { ...SAMPLE_DATA, logoUrl: 'https://p.example/logo.png', brandColor: '#112233', isSample: false }
const sender = { logoUrl: 'https://s.example/me.png', color: '#aa00bb' }

describe('applyBranding', () => {
  it('their brand leaves the contact data alone and drops any badge', () => {
    const d = applyBranding({ ...prospect, coLogoUrl: 'x' }, 'prospect', sender)
    expect(d.logoUrl).toBe(prospect.logoUrl); expect(d.brandColor).toBe('#112233'); expect(d.coLogoUrl).toBe('')
  })
  it('my brand uses only the sender logo and colour, never the contact logo', () => {
    const d = applyBranding(prospect, 'sender', sender)
    expect(d.logoUrl).toBe(sender.logoUrl); expect(d.brandColor).toBe('#aa00bb'); expect(d.coLogoUrl).toBe('')
    const none = applyBranding(prospect, 'sender', { logoUrl: '', color: '' })
    expect(none.logoUrl).toBe(''); expect(none.brandColor).toBe('')
  })
  it('both keeps the contact brand and adds the sender logo as a badge', () => {
    const d = applyBranding(prospect, 'both', sender)
    expect(d.logoUrl).toBe(prospect.logoUrl); expect(d.brandColor).toBe('#112233'); expect(d.coLogoUrl).toBe(sender.logoUrl)
    expect(applyBranding({ ...prospect, brandColor: '' }, 'both', sender).brandColor).toBe('#aa00bb')
  })
  it('ignores a colour that is not a hex value', () => { expect(applyBranding(prospect, 'sender', { ...sender, color: 'red' }).brandColor).toBe('') })
})

describe('keepLocked', () => {
  it('keeps locked layers from the old design and replaces the rest', () => {
    const base = createProject(1280, 720)
    const a = makeShapeLayer(base, 'rect'), b = { ...makeShapeLayer(base, 'circle'), locked: true }
    const old = addLayer(addLayer(base, a), b)
    const next = addLayer(base, makeShapeLayer(base, 'badge'))
    const out = keepLocked(old, next)
    expect(out.layers).toHaveLength(2)
    expect(out.layers[1].id).toBe(b.id)
    expect(keepLocked(addLayer(base, a), next)).toBe(next)
  })
})

import { compileThumbnail, getTemplate } from '..'
import { heuristicMeasure } from '../compile'

describe('co-branded compile', () => {
  const tpl = getTemplate('professional-services')!
  const opts = { width: 1280, height: 720, measure: heuristicMeasure }
  it('draws the sender logo on a plate only for co-branded data', () => {
    const none = compileThumbnail(tpl, { ...prospect, coLogoUrl: '' }, opts).project.layers.map((l) => l.name)
    expect(none).not.toContain('Sender logo')
    const both = compileThumbnail(tpl, applyBranding(prospect, 'both', sender), opts).project.layers
    const names = both.map((l) => l.name)
    expect(names).toContain('Sender logo plate'); expect(names).toContain('Sender logo')
    const logo = both.find((l) => l.name === 'Sender logo')!
    expect(logo.kind).toBe('image'); expect(logo.x).toBeGreaterThanOrEqual(0); expect(logo.y + logo.h).toBeLessThanOrEqual(720)
  })
})
