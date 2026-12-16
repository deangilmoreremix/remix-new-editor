import { describe, expect, it } from 'vitest'
import { campaignExceptions, plansToCsv, summarizeBusinessPlan } from '../bulkPlans'
import { deriveVideoRoles } from '../roleSuggestions'
import { prepareBusiness, type CampaignStrategy } from '../bulkPrep'
import type { BeamBusinessProfile } from '../beamProfileContent'

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false })
const A: BeamBusinessProfile = {
  name: 'Alpha Tea', phone: { value: '555 0100', source_url: 'https://alpha.test/contact' } as never,
  products: [{ name: 'Green tea', image_url: 'https://alpha.test/g.jpg', source_url: 'https://alpha.test/shop' }],
  ctas: [{ text: 'Order online', url: 'https://alpha.test/order', intent: 'purchase', source_url: 'https://alpha.test/' }],
  offers: [{ text: '10% off first order', valid_until: '2999-01-01', source_url: 'https://alpha.test/' }],
}
const B: BeamBusinessProfile = { name: 'Beta Garage', services: [{ name: 'Brake repair', source_url: 'https://beta.test/services' }] }

const BRANDED: BeamBusinessProfile = {
  name: 'Alpha Tea', address: '1 Main St, Leeds', phone: { value: '555 0100', source_url: 'https://alpha.test/contact' } as never,
  services: [{ name: 'Tea tasting', source_url: 'https://alpha.test/tasting' }],
  ctas: [{ text: 'Book a tasting', url: 'https://alpha.test/book', intent: 'booking', source_url: 'https://alpha.test/' }],
  brand: { primary_color: '#8B272D', accent_color: '#DFBF87', palette: ['#8b272d', '#264638', 'not-a-color'], heading_font: 'Playfair Display', tone_of_voice: 'warm and traditional' },
}

describe('summarizeBusinessPlan brand and speech preparation', () => {
  it('lists the site\'s own colors once, the nearest embedded font and the tone as a guess', () => {
    const p = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, BRANDED, roles)
    expect(p.brand.colors.map((c) => c.toLowerCase())).toEqual(['#8b272d', '#dfbf87', '#264638'])
    expect(p.brand.colors.every((c) => /^#[0-9a-f]{3,6}$/i.test(c))).toBe(true)
    expect(p.brand.colors).not.toContain('not-a-color')
    expect(p.brand.headingFont).toMatch(/Playfair/i)
    expect(p.brand.tone).toBe('warm and traditional')
  })
  it('fills the spoken variables from this business only, each with its source', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, BRANDED, roles)
    const keys = a.speech.map((v) => v.key)
    expect(keys).toEqual(expect.arrayContaining(['business_name', 'service', 'location', 'phone', 'call_to_action']))
    expect(a.speech.find((v) => v.key === 'call_to_action')).toMatchObject({ value: 'Book a tasting', sourceUrl: 'https://alpha.test/book' })
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(JSON.stringify(b.speech)).not.toMatch(/Alpha|Book a tasting|555|Leeds/)
  })
  it('a business with nothing published gets no invented brand or speech details', () => {
    const p = summarizeBusinessPlan({ name: 'Gamma', website: 'https://gamma.test' }, null, roles)
    expect(p.brand).toEqual({ colors: [] })
    expect(p.speech.map((v) => v.key)).toEqual(['business_name'])
  })
  it('puts colors, fonts, tone and spoken details in the CSV', () => {
    const csv = plansToCsv([summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, BRANDED, roles)])
    const [head, row] = csv.trim().split('\r\n')
    expect(head).toContain('brand_colors,heading_font,body_font,tone,spoken_variables')
    expect(row).toContain('#8B272D')
    expect(row).toContain('warm and traditional')
    expect(row).toContain('Call to action: Book a tasting')
  })
})

describe('summarizeBusinessPlan', () => {
  it('builds each plan from that business only, so nothing leaks between businesses', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, A, roles)
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(a.headline).toBe('Explore Green tea')
    expect(a.cta).toBe('Order online')
    expect(a.offer).toBe('10% off first order')
    expect(a.productsWithPhoto).toBe(1)
    expect(b.headline).toBe('Learn more about Brake repair')
    for (const v of [b.cta, b.offer, b.phone, b.product]) expect(v ?? '').not.toMatch(/Order online|10% off|555|Green tea|Alpha/)
    expect(b.sources.every((s) => s.includes('beta.test'))).toBe(true)
  })
  it('an empty profile yields no invented text', () => {
    const p = summarizeBusinessPlan({ name: 'Gamma', website: 'https://gamma.test' }, null, roles)
    expect(p.offer).toBeUndefined()
    expect(p.phone).toBeUndefined()
    expect(p.readiness.found).toBe(0)
  })
  it('exports a CSV with one row per business', () => {
    const csv = plansToCsv([summarizeBusinessPlan({ name: 'Alpha, Tea', website: 'https://alpha.test' }, A, roles)])
    expect(csv.split('\r\n')[1]).toContain('"Alpha, Tea"')
    expect(csv.trim().split('\r\n')).toHaveLength(2)
  })
  it('does not let text from a website run as a spreadsheet formula', () => {
    for (const evil of ['=HYPERLINK("http://x.test","Click")', '+1+1', '-2+3', '@SUM(A1)', '\t=1+1']) {
      const csv = plansToCsv([summarizeBusinessPlan({ name: evil, website: 'https://alpha.test' }, A, roles)])
      const row = csv.split('\r\n')[1]
      const first = row.startsWith('"') ? row.slice(1) : row
      expect(first.startsWith("'" + evil.slice(0, 1))).toBe(true)
      expect(first[0]).toBe("'")
    }
  })
  it('leaves ordinary values, and a plain minus or number inside text, alone', () => {
    const csv = plansToCsv([summarizeBusinessPlan({ name: 'Alpha - Tea', website: 'https://alpha.test' }, A, roles)])
    expect(csv.split('\r\n')[1].startsWith('Alpha - Tea,')).toBe(true)
  })
})

describe('copy follows the campaign strategy', () => {
  const both: BeamBusinessProfile = {
    name: 'Mixed Co',
    products: [{ name: 'Green tea', image_url: 'https://mixed.test/g.jpg', source_url: 'https://mixed.test/shop' }],
    services: [{ name: 'Tea tasting', source_url: 'https://mixed.test/tasting' }],
  }
  const rolesBoth = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'serviceImage' }, { kind: 'headline' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false })
  const plan = (strategy: CampaignStrategy) => {
    const prep = prepareBusiness({ host: 'mixed.test', website: 'https://mixed.test', profile: both, refs: null, roles: rolesBoth, strategy })
    return summarizeBusinessPlan({ name: 'Mixed Co', website: 'https://mixed.test' }, both, rolesBoth, new Date(), prep)
  }
  it('features the first service for "selected service" and the product for "best product"', () => {
    const svc = plan('selected_service')
    expect(svc.service).toBe('Tea tasting')
    expect(svc.product).toBeUndefined()
    expect(svc.headline ?? '').not.toMatch(/Green tea/)
    const prod = plan('best_product')
    expect(prod.product).toBe('Green tea')
    expect(prod.service).toBeUndefined()
    expect(plan('offer').product).toBe('Green tea')
  })
  it('names neither a product nor a service for "general"', () => {
    const g = plan('general')
    expect(g.product).toBeUndefined()
    expect(g.service).toBeUndefined()
    expect(g.headline ?? '').not.toMatch(/Green tea|Tea tasting/)
  })
})

describe('photo picks and exceptions', () => {
  const withLogo: BeamBusinessProfile = { ...A, brand: { logo_variants: ['https://alpha.test/logo.svg', 'http://alpha.test/insecure.png'] } }
  it('proposes only photos the business’s own profile names, with their source page', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withLogo, roles)
    expect(a.picks.map((p) => [p.role, p.url])).toEqual([['logo', 'https://alpha.test/logo.svg'], ['product', 'https://alpha.test/g.jpg']])
    expect(a.picks[1].sourceUrl).toBe('https://alpha.test/shop')
    expect(a.problems).toEqual([])
  })
  it('never lends one business’s photos to another', () => {
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(b.picks).toEqual([])
    expect(JSON.stringify(b)).not.toContain('alpha.test')
  })
  it('says what is missing instead of filling it in, and lists only the businesses that need attention', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withLogo, roles)
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(b.problems).toEqual(expect.arrayContaining(['No logo found', 'No contact found']))
    expect(campaignExceptions([a, b]).map((e) => e.name)).toEqual(['Beta Garage'])
    expect(plansToCsv([a, b])).toMatch(/No logo found/)
  })
})

describe('landing page preparation', () => {
  it('says what a page could start with, holds quotes and hours back, and creates nothing', () => {
    const withExtras: BeamBusinessProfile = {
      ...A,
      testimonials: [{ text: 'Great tea', author: 'Sam', source_url: 'https://alpha.test/' }] as never,
      opening_hours: [{ day: 'monday', open: '09:00', close: '17:00', source_url: 'https://alpha.test/' }] as never,
    }
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withExtras, roles)
    expect(a.landingPage.ready).toBe(true)
    expect(a.landingPage.includes).toEqual(expect.arrayContaining(['offer', 'products', 'call to action', 'phone']))
    expect(a.landingPage.heldBack).toEqual(['customer quotes (need permission)', 'opening hours (need to be confirmed current)'])
    expect(plansToCsv([a])).toContain('ready: ')
  })
  it('a business with nothing published is not ready and holds nothing back', () => {
    const g = summarizeBusinessPlan({ name: 'Gamma', website: 'https://gamma.test' }, null, roles)
    expect(g.landingPage).toEqual({ ready: false, includes: [], heldBack: [] })
  })
})

describe('five businesses, one source video: each plan carries its own featured item, price, link, benefits, speech and footage', () => {
  const src = (host: string) => ({ source_url: `https://${host}/` })
  const biz = (host: string, item: string, price: string, link: string, benefit: string, withVideo: boolean): any => ({
    name: host.split('.')[0], website: `https://${host}/`,
    products: [{ name: item, price, image_url: `https://${host}/img/${item}.jpg`, purchase_url: link, benefits: [benefit], ...src(host) }],
    ctas: [{ text: 'Book online', url: `https://${host}/book`, intent: 'booking', ...src(host) }, { text: `Buy ${item}`, url: link, intent: 'purchase', ...src(host) }],
    video_items: withVideo ? [{ video_id: 'v_' + host, url: `https://${host}/m/${item}.mp4`, kind: 'direct', import_eligible: true, title: `${item} demo`, purpose: 'product_demo', product: item, method: 'json-ld', confidence: 0.9, ...src(host) }] : [],
  })
  const hosts = ['alpha.example', 'bravo.example', 'cedar.example', 'delta.example', 'echo.example']
  const profiles = hosts.map((h, i) => biz(h, `Item${i}`, `$${10 + i}`, `https://${h}/buy`, `Benefit ${i}`, i !== 3))
  const plans = profiles.map((p, i) => summarizeBusinessPlan({ name: p.name, website: p.website }, p, roles, new Date('2026-01-01'), undefined, undefined))

  it('gives every business its own item, price, purchase link, benefit and spoken item, with no value from another business', () => {
    plans.forEach((plan, i) => {
      expect(plan.product).toBe(`Item${i}`)
      expect(plan.price).toBe(`$${10 + i}`)
      expect(plan.link).toBe(`https://${hosts[i]}/buy`)
      expect(plan.benefits).toEqual([`Benefit ${i}`])
      expect(plan.speech.find((s) => s.key === 'service')?.value).toBe(`Item${i}`)
      expect(plan.cta).toBe(`Buy Item${i}`)
      const text = JSON.stringify(plan)
      hosts.forEach((h, j) => { if (j !== i) { expect(text).not.toContain(h); expect(text).not.toContain(`Item${j}`) } })
    })
  })
  it('recommends each business\'s own demonstration footage, or says plainly there is none', () => {
    plans.forEach((plan, i) => {
      if (i === 3) { expect(plan.footage.status).toBe('missing'); expect(plan.footage.video).toBeNull() }
      else { expect(plan.footage.status).toBe('selected_item'); expect(plan.footage.video?.url).toBe(`https://${hosts[i]}/m/Item${i}.mp4`) }
    })
  })
  it('lists the price, link, benefits and footage in the campaign CSV, one row per business', () => {
    const csv = plansToCsv(plans)
    const [head, ...rows] = csv.trim().split('\r\n')
    expect(head).toContain('price,link,benefits,footage')
    expect(rows).toHaveLength(5)
    expect(rows[2]).toContain('https://cedar.example/buy'); expect(rows[2]).toContain('selected_item: https://cedar.example/m/Item2.mp4')
    expect(rows[3]).toContain('none:')
  })
})
