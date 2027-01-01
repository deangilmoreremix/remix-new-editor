import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { normalizeBidiHyphen, phoneDigits, classifyLogo, cleanCta, cleanFieldText, dedupeOffer, displayPhone, displayWebsite, endCardContactLine, endCardContactParts, endCardLogoBox, BUSINESS_FIELD_MAP } from '../businessLayout'
import { resolveLayerText } from '../layerContent'
import { createLayer } from '../presets'
import { hasUrlLikeRun, layoutText, setTextMeasurer, type TextFont, type TextMeasurer } from '../textLayout'
import type { PreviewInputProps } from '../types'

const BRAND = (over: Partial<PreviewInputProps['brand']> = {}): PreviewInputProps['brand'] => ({ businessName: 'Acme', headline: 'Fast roofing', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, ...over })

describe('cleanFieldText', () => {
  it('draws nothing for empty, junk and raw-placeholder values', () => {
    for (const v of [undefined, null, 42, '', '   ', 'undefined', 'null', 'NaN', 'N/A', 'tbd', '[object Object]', '---', '{{firstname}}', '[[name]]', '%FIRST_NAME%', '<<company>>', 'Lorem ipsum dolor sit amet']) {
      expect(cleanFieldText(v as unknown)).toBe('')
    }
  })
  it('strips a token or a bare "undefined" out of real text and keeps the rest', () => {
    expect(cleanFieldText('Hello {{firstname}}, welcome')).toBe('Hello , welcome')
    expect(cleanFieldText('Call undefined')).toBe('Call')
    expect(cleanFieldText('Null Pointer Software')).toBe('Null Pointer Software')
  })
  it('keeps accents, emoji, RTL, CJK and joiners; removes control and zero-width junk', () => {
    expect(cleanFieldText('Café Zoë 🍕 🇫🇷')).toBe('Café Zoë 🍕 🇫🇷')
    expect(cleanFieldText('مؤسسة النور')).toBe('مؤسسة النور')
    expect(cleanFieldText('東京の工務店')).toBe('東京の工務店')
    expect(cleanFieldText('👨‍👩‍👧 Family')).toBe('👨‍👩‍👧 Family')
    expect(cleanFieldText('A\u0000B​C﻿D')).toBe('ABCD')
  })
  it('collapses spacing; multiline keeps line breaks, single line joins them', () => {
    expect(cleanFieldText('  two   words \n next ')).toBe('two words next')
    expect(cleanFieldText('Save $250\n\n\n\nthis month', { multiline: true })).toBe('Save $250\n\nthis month')
  })
  it('is idempotent', () => {
    for (const v of ['Hello {{x}} world', 'Call undefined', '  a   b ', 'Café 🍕', 'x\n\n\ny']) {
      const once = cleanFieldText(v, { multiline: true })
      expect(cleanFieldText(once, { multiline: true })).toBe(once)
    }
  })
  it('caps length with an ellipsis', () => {
    const t = cleanFieldText('abcdefghij', { maxChars: 5 })
    expect(Array.from(t).length).toBe(5)
    expect(t.endsWith('…')).toBe(true)
  })
})

describe('cta, phone, website', () => {
  it('hides a CTA that lost its object', () => {
    expect(cleanCta('Call')).toBe('')
    expect(cleanCta('Call undefined')).toBe('')
    expect(cleanCta('Call now')).toBe('Call now')
    expect(cleanCta('Book online')).toBe('Book online')
  })
  it('treats a phone without digits as missing, keeps international formats as typed', () => {
    expect(displayPhone('Call us')).toBe('')
    expect(displayPhone('+44 (0)20 7946 0958 ext 1234')).toBe('+44 (0)20 7946 0958 ext 1234')
    expect(displayPhone('+81-3-1234-5678')).toBe('+81-3-1234-5678')
  })
  it('shows a website the way a person reads it', () => {
    expect(displayWebsite('https://www.acme.com/')).toBe('acme.com')
    expect(displayWebsite('https://www.acme.com/book?utm_source=x&gclid=1')).toBe('acme.com/book')
    expect(displayWebsite('null')).toBe('')
  })
  it('the contact line never repeats what the CTA already says', () => {
    const b = { phone: '+1 (555) 010-9999', website: 'https://www.acme.com' }
    expect(endCardContactLine({ ...b, cta: 'Book online' })).toBe('+1 (555) 010-9999   ·   acme.com')
    expect(endCardContactParts({ ...b, cta: 'Visit https://www.acme.com' }).drop).toEqual(['website'])
    expect(endCardContactLine({ ...b, cta: 'Visit acme.com' })).toBe('+1 (555) 010-9999')
    expect(endCardContactLine({ ...b, cta: 'Call +1 555 010 9999' })).toBe('acme.com')
    expect(endCardContactLine({ phone: '', website: 'undefined', cta: '' })).toBe('')
  })
  it('an offer that repeats the headline or name is dropped', () => {
    expect(dedupeOffer('Fast roofing', { headline: 'fast  ROOFING!' })).toBe('')
    expect(dedupeOffer('Acme', { businessName: 'ACME' })).toBe('')
    expect(dedupeOffer('20% off', { headline: 'Fast roofing', businessName: 'Acme' })).toBe('20% off')
  })
})

describe('logo shapes', () => {
  it('classifies', () => {
    expect(classifyLogo(undefined, false)).toBe('missing')
    expect(classifyLogo(undefined)).toBe('square')
    expect(classifyLogo(1)).toBe('square')
    expect(classifyLogo(3)).toBe('wide')
    expect(classifyLogo(9)).toBe('extreme-wide')
    expect(classifyLogo(0.4)).toBe('tall')
    expect(classifyLogo(0.1)).toBe('extreme-tall')
  })
  it('keeps the historical square box for square or unknown logos', () => {
    expect(endCardLogoBox(1, 1920, 1080)).toEqual({ width: 346, height: 346 })
    expect(endCardLogoBox(undefined, 1080, 1920)).toEqual({ width: 194, height: 194 })
  })
  it('gives a wide logo a wide box and a tall logo a tall one, inside the frame limits', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080], [1080, 1350]]) {
      for (const a of [3, 8, 20, 0.4, 0.12, 0.05]) {
        const b = endCardLogoBox(a, w, h)
        expect(b.width / b.height).toBeCloseTo(a, 0)
        expect(b.width).toBeLessThanOrEqual(w * 0.6 + 1)
        expect(b.height).toBeLessThanOrEqual(h * 0.22 + 1)
        expect(b.width).toBeGreaterThan(0)
      }
    }
    const square = endCardLogoBox(1, 1080, 1920)
    expect(endCardLogoBox(8, 1080, 1920).width).toBeGreaterThan(square.width)
  })
})

describe('resolveLayerText uses the same cleaning everywhere', () => {
  it('hides raw tokens and junk, leaves real copy', () => {
    const l = createLayer('headline')
    expect(resolveLayerText(l, BRAND({ headline: '{{firstname}}' }))).toBe('')
    expect(resolveLayerText(l, BRAND({ headline: 'undefined' }))).toBe('')
    expect(resolveLayerText(l, BRAND({ headline: 'Fast roofing' }))).toBe('Fast roofing')
    expect(resolveLayerText({ ...l, text: '{{firstname}}' }, BRAND())).toBe('')
    expect(resolveLayerText(createLayer('cta'), BRAND({ cta: 'Call' }))).toBe('')
  })
})

describe('field map', () => {
  it('lists every business field the audit covers', () => {
    const names = BUSINESS_FIELD_MAP.map((f) => f.field).join(' ')
    for (const f of ['businessName', 'headline', 'offer', 'cta', 'website', 'phone', 'logo', 'address']) expect(names).toContain(f)
  })
})

describe('long web addresses wrap at safe break points', () => {
  const fixed: TextMeasurer = (text, _font: TextFont, size) => Array.from(text).length * size * 0.5
  let previous: TextMeasurer
  beforeEach(() => { previous = setTextMeasurer(fixed) })
  afterEach(() => { setTextMeasurer(previous) })
  const font: TextFont = { family: 'x', weight: 700, letterSpacingEm: 0 }
  const URL = 'www.averyveryverylongcompanynamedotcomforroofingandsiding.com/schedule-your-appointment'
  it('detects url-like runs', () => {
    expect(hasUrlLikeRun(`Visit ${URL}`)).toBe(true)
    expect(hasUrlLikeRun('Fast roofing for every home')).toBe(false)
    expect(hasUrlLikeRun('+1 (555) 010-9999')).toBe(false)
  })
  it('never cuts inside a word when a separator exists, and the pieces rejoin to the original', () => {
    const r = layoutText({ text: URL, maxWidthPx: 1200, fontSizePx: 40, font, lineHeight: 1.1, minFontSizePx: 22 })
    expect(r.lines.length).toBeGreaterThan(1)
    expect(r.lines.join('')).toBe(URL)
    // every line break is after / - or before a dot
    for (let i = 0; i < r.lines.length - 1; i += 1) {
      const end = r.lines[i]!.slice(-1), next = r.lines[i + 1]![0]
      expect(/[/?&=#_@-]/.test(end) || next === '.').toBe(true)
    }
  })
  it('keeps the old behaviour for a plain over-long word', () => {
    const r = layoutText({ text: 'Supercalifragilisticexpialidocious'.repeat(2), maxWidthPx: 300, fontSizePx: 40, font, lineHeight: 1.1, minFontSizePx: 22 })
    expect(r.lines.length).toBeGreaterThan(1)
  })
})

describe('normalizeBidiHyphen (U+2011 / multi-group numbers in RTL text)', () => {
  const L = '\u2066', P = '\u2069'
  it('turns U+2010/U+2011 into an ASCII hyphen and isolates the number when the text has an RTL letter', () => {
    expect(normalizeBidiHyphen('اتصل 555\u20110100 الآن')).toBe(`اتصل ${L}555-0100${P} الآن`)
    expect(normalizeBidiHyphen('شלום Wi\u2010Fi')).toBe('شלום Wi-Fi')
  })
  it('isolates spaced and bracketed phone numbers, leaves single numbers and LTR text alone', () => {
    expect(normalizeBidiHyphen('اتصل +971 4 555-0100')).toBe(`اتصل ${L}+971 4 555-0100${P}`)
    expect(normalizeBidiHyphen('اتصل (555) 010-0100 الآن')).toBe(`اتصل ${L}(555) 010-0100${P} الآن`)
    expect(normalizeBidiHyphen('مقهى 2025')).toBe('مقهى 2025')
    expect(normalizeBidiHyphen('Call 555\u20110100')).toBe('Call 555\u20110100')
  })
  it('keeps a comma between digits inside the number (1,234.5 was cut into "1," + an isolate "234.5" and drawn 234.5,1)', () => {
    expect(normalizeBidiHyphen('שלום עולם 1,234.5 (d)')).toBe(`שלום עולם ${L}1,234.5${P} (d)`)
    expect(normalizeBidiHyphen('שלום 1,234,567.25 עולם')).toBe(`שלום ${L}1,234,567.25${P} עולם`)
    // Digits and commas only: the browser already keeps them in order, nothing is added.
    expect(normalizeBidiHyphen('שלום 12,345 עולם')).toBe('שלום 12,345 עולם')
    // A comma followed by a space is a list separator, not part of a number.
    expect(normalizeBidiHyphen('שלום 9, 10 עולם')).toBe('שלום 9, 10 עולם')
  })
  it('is idempotent', () => {
    const once = normalizeBidiHyphen('اتصل 555\u20110100 الآن')
    expect(normalizeBidiHyphen(once)).toBe(once)
  })
  it('is applied by cleanFieldText and cleanCta; phone digits are unchanged', () => {
    expect(cleanFieldText('مقهى Wi\u2011Fi')).toBe('مقهى Wi-Fi')
    expect(cleanCta('اتصل 555\u20110100 الآن')).toBe(`اتصل ${L}555-0100${P} الآن`)
    expect(phoneDigits(cleanCta('اتصل 555\u20110100 الآن'))).toBe('5550100')
    expect(cleanFieldText('Open Wi\u2011Fi')).toBe('Open Wi\u2011Fi')
  })
})
