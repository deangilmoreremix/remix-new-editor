import { describe, expect, it } from 'vitest'
import { applyProfileEdits, editId, originalOf, upsertEdit, type ProfileEdit } from '../profileEdits'
import type { BeamBusinessProfile } from '../beamProfileContent'
import { sanitizeProfile } from '../savedProfile'

const S = 'https://x.example/'
const base: BeamBusinessProfile = {
  about_text: 'We sell tea.', brand: { slogan: 'Tea time', headline: 'Welcome' },
  products: [{ name: 'Green tea', price: '$5', source_url: S }, { name: 'Black tea', source_url: S }],
  services: [{ name: 'Tasting', source_url: S }], offers: [{ text: '10% off', source_url: S }],
  selling_points: [{ text: 'Family owned', kind: 'ownership', source_url: S }], ctas: [{ text: 'Book', url: S, intent: 'booking', source_url: S }],
  faqs: [{ question: 'Open Sundays?', answer: 'No.', source_url: S }],
}

describe('profile edits', () => {
  it('replaces only the edited row, marks it, and remembers the website wording', () => {
    const out = applyProfileEdits(base, [{ kind: 'product', original: 'Green tea', value: 'Sencha' }])!
    expect(out.products!.map((p) => p.name)).toEqual(['Sencha', 'Black tea'])
    expect(out.products![0]).toMatchObject({ edited: true, edited_from: 'Green tea', method: 'edited', price: '$5' })
    expect(out.products![1].edited).toBeUndefined()
  })

  it('edits the answer to a question, the about text, slogan and headline', () => {
    const out = applyProfileEdits(base, [
      { kind: 'faq_answer', original: 'Open Sundays?', value: 'Yes, 10 to 4.' },
      { kind: 'about', original: 'We sell tea.', value: 'We sell loose-leaf tea.' },
      { kind: 'slogan', original: 'Tea time', value: 'Always tea time' },
    ])!
    expect(out.faqs![0].answer).toBe('Yes, 10 to 4.')
    expect(out.about_text).toBe('We sell loose-leaf tea.')
    expect(out.brand!.slogan).toBe('Always tea time')
    expect(out.brand!.headline).toBe('Welcome')
    expect(out.edited_fields).toEqual(['about_text', 'slogan'])
  })

  it('leaves the profile untouched when nothing matches, and never mutates the input', () => {
    const copy = JSON.stringify(base)
    expect(applyProfileEdits(base, [{ kind: 'product', original: 'Oolong', value: 'x' }])!.products![0].name).toBe('Green tea')
    applyProfileEdits(base, [{ kind: 'offer', original: '10% off', value: '15% off' }])
    expect(JSON.stringify(base)).toBe(copy)
    expect(applyProfileEdits(null, [{ kind: 'about', original: 'a', value: 'b' }])).toBeNull()
  })

  it('lands on the same row when the same edits are applied to a fresh crawl', () => {
    const edits: ProfileEdit[] = [{ kind: 'offer', original: '10% off', value: '15% off this week' }]
    const fresh = { ...base, offers: [{ text: '10% off', source_url: S }, { text: 'Free shipping', source_url: S }] }
    expect(applyProfileEdits(fresh, edits)!.offers!.map((o) => o.text)).toEqual(['15% off this week', 'Free shipping'])
    const changedSite = { ...base, offers: [{ text: '20% off', source_url: S }] }
    expect(applyProfileEdits(changedSite, edits)!.offers![0].text).toBe('20% off')
  })

  it('upsert replaces the same row, and removes the edit when the website wording is typed back or the value is empty', () => {
    let e = upsertEdit([], { kind: 'product', original: 'Green tea', value: 'Sencha' })
    e = upsertEdit(e, { kind: 'product', original: ' green  TEA ', value: 'Gyokuro' })
    expect(e).toEqual([{ kind: 'product', original: ' green  TEA ', value: 'Gyokuro' }])
    expect(upsertEdit(e, { kind: 'product', original: 'Green tea', value: 'green tea' })).toEqual([])
    expect(upsertEdit(e, { kind: 'product', original: 'Green tea', value: '   ' })).toEqual([])
    expect(editId({ kind: 'cta', original: 'Book  Now' })).toBe('cta:book now')
  })

  it('a second edit of an already-edited row still targets the website wording', () => {
    const once = applyProfileEdits(base, [{ kind: 'product', original: 'Green tea', value: 'Sencha' }])!
    expect(originalOf(once.products![0], once.products![0].name!)).toBe('Green tea')
    expect(originalOf(once.products![1], 'Black tea')).toBe('Black tea')
  })

  it('keeps working on a profile that was saved with an edit already in it', () => {
    const saved = applyProfileEdits(base, [{ kind: 'product', original: 'Green tea', value: 'Sencha' }])!
    const again = applyProfileEdits(saved, [{ kind: 'product', original: 'Green tea', value: 'Gyokuro' }])!
    expect(again.products![0]).toMatchObject({ name: 'Gyokuro', edited_from: 'Green tea' })
  })

  it('caps very long values', () => {
    expect(upsertEdit([], { kind: 'about', original: 'a', value: 'x'.repeat(2000) })[0].value.length).toBe(600)
  })

  it('survives saving: the edited wording, the website wording and the edited-by-you marks are kept', () => {
    const edited = applyProfileEdits(base, [{ kind: 'product', original: 'Green tea', value: 'Sencha' }, { kind: 'about', original: 'We sell tea.', value: 'We sell loose-leaf tea.' }])!
    const kept = sanitizeProfile(JSON.parse(JSON.stringify(edited)))!
    expect(kept.products![0]).toMatchObject({ name: 'Sencha', edited: true, edited_from: 'Green tea' })
    expect(kept.about_text).toBe('We sell loose-leaf tea.')
    expect(kept.edited_fields).toEqual(['about_text'])
  })

  it('remembers the website wording of an edited description, slogan and headline so a second edit targets it', () => {
    const p = { name: 'Bella', about_text: 'We bake.', brand: { slogan: 'Fresh daily', headline: 'Pizza time' } } as never
    const once = applyProfileEdits(p, [
      { kind: 'about', original: 'We bake.', value: 'We bake bread.' },
      { kind: 'slogan', original: 'Fresh daily', value: 'Fresh every day' },
      { kind: 'headline', original: 'Pizza time', value: 'Pizza o clock' },
    ])!
    expect(once.about_text).toBe('We bake bread.')
    expect(once.edited_originals).toEqual({ about: 'We bake.', slogan: 'Fresh daily', headline: 'Pizza time' })
    // editing the second time keeps the SAME key, so it replaces the first edit instead of adding one that never matches
    const edits = upsertEdit([{ kind: 'slogan', original: 'Fresh daily', value: 'Fresh every day' }], { kind: 'slogan', original: once.edited_originals!.slogan!, value: 'Baked fresh' })
    expect(edits).toEqual([{ kind: 'slogan', original: 'Fresh daily', value: 'Baked fresh' }])
    expect(applyProfileEdits(p, edits)!.brand?.slogan).toBe('Baked fresh')
    expect(applyProfileEdits(p, [])!.edited_originals).toBeUndefined()
  })
})
