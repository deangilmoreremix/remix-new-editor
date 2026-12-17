import { describe, expect, it } from 'vitest'
import { BULK_FIELDS, contactData, contactsFromTable, findDuplicates, guessMapping, manifestCsv, parseTable } from '../bulk'
import { applyBranding } from '../branding'

const sample = 'Name,Company,URL,Logo,Brand Colour\r\n"Nair, Priya",Nair Dental,https://nairdental.com,https://x.test/logo.png,#1a73e8\r\nSam Lee,"Lee ""Best"" Bakery",leebakery.com,http://insecure.test/l.png,red\r\n'

describe('bulk contact list', () => {
  it('reads quoted commas, doubled quotes and a BOM', () => {
    const t = parseTable('﻿' + sample)
    expect(t[0]).toEqual(['Name', 'Company', 'URL', 'Logo', 'Brand Colour'])
    expect(t[1][0]).toBe('Nair, Priya')
    expect(t[2][1]).toBe('Lee "Best" Bakery')
  })
  it('detects tab and semicolon lists', () => {
    expect(parseTable('a\tb\n1\t2')[1]).toEqual(['1', '2'])
    expect(parseTable('a;b\n1;2')[1]).toEqual(['1', '2'])
  })
  it('matches columns by their usual names, once each', () => {
    const m = guessMapping(['Name', 'Company', 'URL', 'Logo', 'Brand Colour', 'Notes', 'Business'])
    expect(m).toMatchObject({ Name: 'name', Company: 'business', URL: 'website', Logo: 'logo', 'Brand Colour': 'brandColor', Notes: null })
    expect(m.Business).toBeNull() // "business" is already used by Company
  })
  it('builds each contact from their own row only', () => {
    const t = parseTable(sample)
    const { contacts } = contactsFromTable(t, guessMapping(t[0]))
    expect(contacts).toHaveLength(2)
    const a = contactData(contacts[0], null)
    const b = contactData(contacts[1], null)
    expect(a.data.fullName).toBe('Nair, Priya')
    expect(a.data.logoUrl).toBe('https://x.test/logo.png')
    expect(a.data.brandColor).toBe('#1a73e8')
    // the second contact never inherits the first one's logo, and a non-https picture link is dropped with a warning
    expect(b.data.logoUrl).toBe('')
    expect(b.warnings.join(' ')).toMatch(/Logo link ignored/)
    expect(b.warnings.join(' ')).toMatch(/Brand colour ignored/)
    expect(b.data.domain).toBe('leebakery.com')
  })
  it('ignores, with a warning, a pasted picture that was too long for a cell and so was cut off (it would draw blank)', () => {
    const huge = `data:image/png;base64,${'A'.repeat(20000)}`;
    const table = parseTable(`name,business,screenshot\nPriya,Nair Dental,"${huge}"`);
    const c = contactsFromTable(table, guessMapping(table[0])).contacts[0];
    const b = contactData(c, null);
    expect(b.data.screenshotUrl).toBe('');
    expect(b.warnings.join(' ')).toMatch(/Website screenshot ignored: the picture is too large to paste/);
  });
  it('carries only campaign wording from the open design and never another contact\'s pictures', () => {
    const base = { ...contactData({ key: 'k', line: 2, values: { name: 'Sender', logo: 'https://x.test/mine.png', headline: 'Watch this', offer: 'Free consult' } }, null).data, presenterUrl: 'https://x.test/me.png' }
    const c = contactData({ key: 'row-2', line: 2, values: { business: 'ABC Dental' } }, base)
    expect(c.data.headline).toBe('Watch this')
    expect(c.data.offer).toBe('Free consult')
    expect(c.data.presenterUrl).toBe('https://x.test/me.png')
    expect(c.data.logoUrl).toBe('')
    expect(c.data.fullName).toBe('')
    expect(c.errors).toEqual([])
  })
  it('refuses a row with no name and no business', () => {
    expect(contactData({ key: 'row-2', line: 2, values: { offer: 'x' } }, null).errors[0]).toMatch(/name or a business/)
  })
  it('flags repeated contacts', () => {
    const cs = contactsFromTable(parseTable('name,business\nA,B\na,b\nC,D'), { name: 'name', business: 'business' }).contacts
    expect(findDuplicates(cs)).toEqual({ 'row-3': 2 })
  })
  it('writes a manifest that cannot run as a spreadsheet formula', () => {
    const csv = manifestCsv([{ line: 2, name: '=HYPERLINK("x")', business: 'A, B', file: '001-a.png', status: 'done', note: '' }])
    expect(csv.split('\r\n')[1]).toContain("\"'=HYPERLINK(\"\"x\"\")\"")
    expect(csv).toContain('"A, B"')
  })
  it('has a field for every thumbnail value the brief names', () => {
    for (const id of ['name', 'business', 'website', 'logo', 'screenshot', 'product', 'service', 'brandColor', 'headline', 'offer', 'cta']) expect(BULK_FIELDS.some((f) => f.id === id)).toBe(true)
  })
})

describe('wording with fields', () => {
  it('fills the same line differently for each contact and never leaves a token', async () => {
    const { FIELD_CHOICES } = await import('../bulk')
    expect(FIELD_CHOICES.map((f) => f.token)).toContain('{{firstName}}')
    const w = { headline: 'A video for {{firstName}} at {{businessName}}' }
    const a = contactData({ key: 'r2', line: 2, values: { name: 'Priya Nair', business: 'Nair Dental' } }, null, w)
    const b = contactData({ key: 'r3', line: 3, values: { business: 'Webb Plumbing' } }, null, w)
    expect(a.data.headline).toBe('A video for Priya at Nair Dental')
    // no first name for the second contact: the line is dropped, not shown as "A video for  at ..." or with a token
    expect(b.data.headline).toBe('')
    expect(`${a.data.headline}${b.data.headline}`).not.toMatch(/\{\{/)
  })
  it('a headline column beats the shared wording', () => {
    const c = contactData({ key: 'r2', line: 2, values: { name: 'Priya Nair', headline: 'Hello {{firstName}}!' } }, null, { headline: 'ignored {{firstName}}' })
    expect(c.data.headline).toBe('Hello Priya!')
  })
})

import { savedContactsTable } from '../bulk'
describe('savedContactsTable', () => {
  it('turns saved Outreach contacts into a table the Bulk tab maps by itself', () => {
    const t = savedContactsTable([{ firstName: 'Priya', lastName: 'Nair', company: 'Nair, Dental "Care"', website: 'https://nairdental.com' }, { company: 'Only Co' }, {}])
    const parsed = parseTable(t)
    expect(parsed).toHaveLength(3)
    expect(parsed[1]).toEqual(['Priya', 'Nair', 'Nair, Dental "Care"', 'https://nairdental.com'])
    const m = guessMapping(parsed[0])
    expect(Object.values(m)).toEqual(['firstName', 'lastName', 'business', 'website'])
    expect(savedContactsTable([])).toBe('')
  })
})

describe('branding carried into a bulk list', () => {
  const sender = { logoUrl: 'https://me.test/agency.png', color: '#6d28d9', secondary: '#f472b6', accent: '#14b8a6', logoPos: 'top-right' as const }
  const baseFor = (mode: 'prospect' | 'sender' | 'both') => applyBranding({ ...contactData({ key: 'b', line: 1, values: { name: 'Base' } }, null).data }, mode, sender)
  const row = (values: Record<string, string>) => ({ key: 'r', line: 2, values })
  it('my brand: every contact wears my logo and colours, never their own logo', () => {
    const d = contactData(row({ name: 'Priya', business: 'Nair Dental', logo: 'https://nair.test/logo.png', brandColor: '#112233' }), baseFor('sender')).data
    expect(d.logoUrl).toBe(sender.logoUrl); expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['#6d28d9', '#f472b6', '#14b8a6']); expect(d.coLogoUrl).toBe('')
  })
  it('both brands: a contact keeps their own colour and gets my badge in my chosen corner', () => {
    const d = contactData(row({ name: 'Priya', business: 'Nair Dental', logo: 'https://nair.test/logo.png', brandColor: '#112233' }), baseFor('both')).data
    expect(d.logoUrl).toBe('https://nair.test/logo.png'); expect(d.brandColor).toBe('#112233'); expect(d.coLogoUrl).toBe(sender.logoUrl); expect(d.coLogoPos).toBe('top-right')
  })
  it('both brands: a contact with a logo and no colour is left for their own logo to colour, not painted in my colours', () => {
    const d = contactData(row({ name: 'Marco', business: 'Sunrise', logo: 'https://sun.test/logo.png' }), baseFor('both')).data
    expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['', '', '']); expect(d.coLogoUrl).toBe(sender.logoUrl)
  })
  it('both brands: a contact with neither a logo nor a colour falls back to my colours', () => {
    const d = contactData(row({ name: 'Dana', business: 'Redline' }), baseFor('both')).data
    expect([d.brandColor, d.secondaryColor, d.accentColor]).toEqual(['#6d28d9', '#f472b6', '#14b8a6'])
  })
  it('their brand (the default): no badge, and each contact keeps only their own values', () => {
    const d = contactData(row({ name: 'Priya', logo: 'https://nair.test/logo.png', brandColor: '#112233' }), baseFor('prospect')).data
    expect(d.coLogoUrl).toBe(''); expect(d.brandColor).toBe('#112233'); expect(d.logoUrl).toBe('https://nair.test/logo.png')
  })
  it('without any open design the list behaves as before', () => {
    const d = contactData(row({ name: 'Priya', logo: 'https://nair.test/logo.png' }), null).data
    expect(d.brandMode).toBe('prospect'); expect(d.coLogoUrl).toBe(''); expect(d.brandColor).toBe('')
  })
})
