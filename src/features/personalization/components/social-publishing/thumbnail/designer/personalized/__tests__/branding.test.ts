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

describe('applyBranding: palette, corner and what travels to Bulk', () => {
  const full = { logoUrl: 'https://s.example/me.png', color: '#aa00bb', secondary: '#0a0b0c', accent: '#ffcc00', logoPos: 'top-right' as const }
  const theirs = { ...prospect, secondaryColor: '#334455', accentColor: '#11ff11' }
  it('my brand uses all three of my colours and none of the contact accent', () => {
    const d = applyBranding(theirs, 'sender', full)
    expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['#aa00bb', '#0a0b0c', '#ffcc00'])
    const bare = applyBranding(theirs, 'sender', { logoUrl: '', color: '#aa00bb' })
    expect(bare.accentColor).toBe(''); expect(bare.secondaryColor).toBe('')
  })
  it('both keeps their three colours and puts my logo in the chosen corner', () => {
    const d = applyBranding(theirs, 'both', full)
    expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['#112233', '#334455', '#11ff11']); expect(d.coLogoPos).toBe('top-right')
    expect(applyBranding(theirs, 'both', { ...full, logoPos: undefined }).coLogoPos).toBe('bottom-left')
  })
  it('both falls back to my colours only when the contact has none', () => {
    const d = applyBranding({ ...theirs, brandColor: '' }, 'both', full)
    expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['#aa00bb', '#0a0b0c', '#ffcc00'])
  })
  it('carries the mode and the sender brand so Bulk can brand every contact the same way', () => {
    const d = applyBranding(theirs, 'both', full)
    expect(d.brandMode).toBe('both'); expect(d.senderBrand).toEqual(full)
    expect(applyBranding(theirs, 'prospect', full).coLogoPos).toBeUndefined()
  })
})
