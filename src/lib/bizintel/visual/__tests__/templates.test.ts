import { describe, expect, it } from 'vitest'
import { NEUTRAL_BRAND, brandSlotsFrom } from '../brandSlots'
import { SIZES, TEMPLATES, buildTemplateLayout, exportStatus, validateTemplateInputs, type SizeId, type TemplateId } from '../templates'

const brand = brandSlotsFrom({ name: 'Acme Plumbing', roles: { primary: '#1e4fd8', secondary: '#0f766e', accent: '#f59e0b', neutralLight: '#ffffff', neutralDark: '#0a0a14', text: { onPrimary: '#ffffff', onSecondary: '#ffffff', onAccent: '#000000', onLight: '#0a0a14', onDark: '#ffffff' } }, fonts: ['Poppins'] })
const IMG = 'data:image/png;base64,AAAA'

const FULL: Record<TemplateId, any> = {
  'social-post': { headline: 'Spring service special', subhead: 'Book before May', cta: 'Book now', imageUrl: IMG },
  'ad-creative': { headline: 'Fix it today', offer: 'Free quote', cta: 'Call us', imageUrl: IMG, disclaimer: 'Terms apply' },
  'product-promo': { productName: 'Water filter', benefit: 'Cleaner water', price: '$49', cta: 'Buy', imageUrl: IMG },
  'service-promo': { serviceName: 'Drain cleaning', benefits: ['Same-day', 'Fixed price'], cta: 'Book', areaServed: 'Leeds' },
  testimonial: { quote: 'They fixed it fast.', author: 'Ana P.', permissionToQuote: true },
  'before-after': { beforeUrl: IMG, afterUrl: IMG, caption: 'Kitchen refit' },
  statistic: { title: 'Our year', stats: [{ value: '120', label: 'Jobs done', kind: 'fact', source: 'Our job log' }, { value: '4.8', label: 'Average rating', kind: 'estimate' }] },
  'website-mockup': { currentUrl: IMG, proposedUrl: IMG, siteName: 'acme.example', note: 'Faster, clearer' },
  'sales-slide': { title: 'Why us', bullets: ['Local', 'Insured'], footer: 'Acme' },
}

describe('template catalogue', () => {
  it('has the nine templates and the five sizes', () => {
    expect(TEMPLATES).toHaveLength(9)
    expect(Object.keys(SIZES)).toEqual(['square', 'portrait', 'link', 'story', 'slide'])
    expect(SIZES.square).toMatchObject({ width: 1080, height: 1080 })
    expect(SIZES.portrait).toMatchObject({ width: 1080, height: 1350 })
    expect(SIZES.link).toMatchObject({ width: 1200, height: 630 })
    expect(SIZES.story).toMatchObject({ width: 1080, height: 1920 })
  })
})

describe('layouts stay on canvas and are fully exportable with complete inputs', () => {
  for (const t of TEMPLATES) for (const size of t.sizes) {
    it(`${t.id} @ ${size}`, () => {
      const l = buildTemplateLayout(t.id, size as SizeId, brand, FULL[t.id])
      expect(l.blocked).toBeUndefined()
      expect(l.placeholders).toEqual([])
      expect(exportStatus(l).ok).toBe(true)
      for (const n of l.nodes) {
        expect(n.x, `${n.type} x`).toBeGreaterThanOrEqual(-1)
        expect(n.y, `${n.type} y`).toBeGreaterThanOrEqual(-1)
        expect(n.x + n.width, `${n.type} right`).toBeLessThanOrEqual(l.width + 1)
        expect(n.y + n.height, `${n.type} bottom`).toBeLessThanOrEqual(l.height + 1)
      }
    })
  }
})

describe('placeholders instead of invented content', () => {
  it('shows placeholders and blocks export when inputs are missing', () => {
    const l = buildTemplateLayout('social-post', 'square', NEUTRAL_BRAND, {})
    expect(l.placeholders).toEqual(expect.arrayContaining(['headline', 'imageUrl', 'cta', 'brand.name']))
    expect(l.nodes.some((n) => n.type === 'text' && n.placeholder && n.text.startsWith('['))).toBe(true)
    expect(exportStatus(l).ok).toBe(false)
  })
})

describe('testimonial permission', () => {
  it('draws nothing without permission to quote', () => {
    for (const permissionToQuote of [undefined, false]) {
      const l = buildTemplateLayout('testimonial', 'square', brand, { quote: 'Great!', author: 'Ana', permissionToQuote })
      expect(l.blocked?.reason).toBe('permission')
      expect(JSON.stringify(l.nodes)).not.toContain('Great!') // only the notice is drawn, never the quote
      expect(exportStatus(l).ok).toBe(false)
    }
  })
  it('draws the quote and says it is used with permission', () => {
    const l = buildTemplateLayout('testimonial', 'square', brand, FULL.testimonial)
    expect(l.nodes.some((n) => n.type === 'text' && n.text === 'They fixed it fast.')).toBe(true)
    expect(l.disclosures.join(' ')).toMatch(/permission/)
  })
})

describe('statistics are labelled fact or estimate', () => {
  it('rejects a fact with no source, labels estimates and sources on the card', () => {
    expect(validateTemplateInputs('statistic', { stats: [{ value: '9', label: 'x', kind: 'fact' }] }).ok).toBe(false)
    expect(validateTemplateInputs('statistic', { stats: [{ value: '9', label: 'x' }] }).errors.join()).toMatch(/kind/)
    const l = buildTemplateLayout('statistic', 'square', brand, FULL.statistic)
    const texts = l.nodes.flatMap((n) => (n.type === 'text' ? [n.text] : []))
    expect(texts).toContain('ESTIMATE')
    expect(texts).toContain('Source: Our job log')
    expect(l.disclosures.join(' ')).toMatch(/estimates/)
  })
})

describe('prop validation', () => {
  it('flags wrong types, lengths, urls and unsupported sizes', () => {
    expect(validateTemplateInputs('social-post', { headline: 5 }).errors).toContain('headline must be text')
    expect(validateTemplateInputs('social-post', { headline: 'x'.repeat(200) }).ok).toBe(false)
    expect(validateTemplateInputs('social-post', { imageUrl: 'javascript:alert(1)' }).ok).toBe(false)
    expect(validateTemplateInputs('sales-slide', {}, 'square').ok).toBe(false)
    expect(validateTemplateInputs('service-promo', { benefits: 'no' }).ok).toBe(false)
    expect(validateTemplateInputs('service-promo', { benefits: Array(9).fill('a') }).ok).toBe(false)
    const l = buildTemplateLayout('social-post', 'square', brand, { headline: 5 })
    expect(l.blocked?.reason).toBe('invalid')
  })
  it('reports missing required inputs separately from errors', () => {
    expect(validateTemplateInputs('before-after', {})).toMatchObject({ ok: true, missing: ['beforeUrl', 'afterUrl'] })
    expect(validateTemplateInputs('testimonial', { quote: 'a', author: 'b' }).missing).toEqual(['permissionToQuote'])
  })
})
