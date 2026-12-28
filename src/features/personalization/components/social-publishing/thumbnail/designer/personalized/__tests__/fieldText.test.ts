import { describe, expect, it } from 'vitest'
import { SAMPLE_DATA, type ThumbData } from '../data'
import { FIELD_CHOICES } from '../bulk'
import { hasFieldTokens, insertField, projectHasFields, resolveFieldText, resolveProjectFields, restoreFields } from '../fieldText'
import { addLayer, createProject, makeTextLayer, updateLayer } from '../../model'

const data = (over: Partial<ThumbData> = {}): ThumbData => ({ ...SAMPLE_DATA, isSample: false, firstName: 'Maria', businessName: 'ABC Dental', cta: 'Book a call', website: 'https://abcdental.com', location: 'Austin', ...over })

describe('field tokens in design text', () => {
  it('resolves every field the picker offers', () => {
    const d = data({ lastName: 'Lopez', fullName: 'Maria Lopez', industry: 'dental', offer: '20% off' })
    for (const f of FIELD_CHOICES) {
      const out = resolveFieldText(`x ${f.token}`, d)
      expect(out, f.key).not.toMatch(/\{\{/)
      expect(out.trim().length, `${f.key} resolved to nothing`).toBeGreaterThan(1)
    }
  })

  it('replaces a field with the contact value and leaves plain text alone', () => {
    expect(resolveFieldText('Hi {{firstName}}!', data())).toBe('Hi Maria!')
    expect(resolveFieldText('No fields here', data())).toBe('No fields here')
    expect(hasFieldTokens('Hi {{firstName}}')).toBe(true)
    expect(hasFieldTokens('Hi')).toBe(false)
  })

  it('never leaves a token visible when the contact has no value', () => {
    const out = resolveFieldText('A video for {{firstName}} at {{businessName}}', data({ firstName: '', businessName: '' }))
    expect(out).not.toMatch(/[{}]/)
  })

  it('inserts at the cursor and replaces a selection', () => {
    expect(insertField('Hi !', 3, 3, '{{firstName}}')).toEqual({ text: 'Hi {{firstName}}!', cursor: 16 })
    expect(insertField('Hello X', 6, 7, '{{firstName}}').text).toBe('Hello {{firstName}}')
  })

  it('resolves a project for drawing without touching the saved design', () => {
    let p = createProject(1280, 720, {})
    p = addLayer(p, makeTextLayer(p, 'headline', 'Hi {{firstName}}, {{businessName}}'))
    expect(projectHasFields(p)).toBe(true)
    const shown = resolveProjectFields(p, data())
    expect(shown.layers[0]).toMatchObject({ text: 'Hi Maria, ABC Dental' })
    expect(shown.layers[0].id).toBe(p.layers[0].id)
    expect((p.layers[0] as { text: string }).text).toBe('Hi {{firstName}}, {{businessName}}')
    const plain = addLayer(createProject(1280, 720, {}), makeTextLayer(createProject(1280, 720, {}), 'headline', 'Plain'))
    expect(resolveProjectFields(plain, data())).toBe(plain)
  })
  it('keeps the fields when the stage moves a layer on the resolved copy', () => {
    let p = createProject(1280, 720, {})
    p = addLayer(p, makeTextLayer(p, 'headline', 'Hi {{firstName}}'))
    const id = p.layers[0].id
    const moved = updateLayer(resolveProjectFields(p, data()), id, { x: 123, y: 45 })
    const back = restoreFields(moved, p)
    expect(back.layers[0]).toMatchObject({ x: 123, y: 45, text: 'Hi {{firstName}}' })
  })
})
