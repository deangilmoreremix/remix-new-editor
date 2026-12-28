import { describe, expect, it } from 'vitest'
import { deletePreset, loadPresets, MAX_PRESETS, PRESETS_KEY, sanitizePreset, savePreset } from '../brandPresets'

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, raw: m } }
const PNG = 'data:image/png;base64,iVBORw0KGgo='
const base = { name: 'Acme Agency', mode: 'both' as const, logo: PNG, primary: '#112233', secondary: '#223344', accent: '#334455', logoPos: 'top-right' as const, fontFamily: 'Brand Poppins' }

describe('brand presets', () => {
  it('saves, lists and deletes presets', () => {
    const s = memory()
    const list = savePreset(base, s)
    expect(list).toHaveLength(1)
    expect(loadPresets(s)[0]).toMatchObject({ name: 'Acme Agency', mode: 'both', primary: '#112233', logoPos: 'top-right', fontFamily: 'Brand Poppins', logo: PNG })
    expect(deletePreset(list[0].id, s)).toHaveLength(0)
    expect(loadPresets(s)).toHaveLength(0)
  })
  it('replaces a preset with the same name instead of adding a copy, newest first', () => {
    const s = memory()
    savePreset(base, s, 1); savePreset({ ...base, name: 'Other' }, s, 2)
    const list = savePreset({ ...base, name: 'acme agency', primary: '#ffffff' }, s, 3)
    expect(list.map((p) => p.name)).toEqual(['acme agency', 'Other']); expect(list[0].primary).toBe('#ffffff')
  })
  it('keeps at most twelve', () => {
    const s = memory()
    for (let i = 0; i < 15; i++) savePreset({ ...base, name: `Brand ${i}` }, s, i)
    expect(loadPresets(s)).toHaveLength(MAX_PRESETS)
    expect(loadPresets(s)[0].name).toBe('Brand 14')
  })
  it('needs a name', () => { expect(() => savePreset({ ...base, name: '   ' }, memory())).toThrow(/name/i) })
  it('drops anything unsafe: scripts as a logo, bad colours, odd fonts, unknown corners and modes', () => {
    const p = sanitizePreset({ id: 'a1', name: 'x', mode: 'weird', logo: 'javascript:alert(1)', primary: 'red', secondary: '#12', accent: '#abcdef', logoPos: 'middle', fontFamily: 'Arial; background:url(x)' })!
    expect(p).toMatchObject({ mode: 'prospect', logo: '', primary: '', secondary: '', accent: '#abcdef', logoPos: 'bottom-left', fontFamily: '' })
    expect(sanitizePreset({ id: 'bad id!', name: 'x' })).toBeNull(); expect(sanitizePreset(null)).toBeNull(); expect(sanitizePreset({ id: 'a', name: '' })).toBeNull()
    expect(sanitizePreset({ id: 'a', name: 'x', logo: 'data:image/svg+xml;base64,PHN2Zz4=' })!.logo).toBe('')
  })
  it('survives damaged storage and a full browser', () => {
    const s = memory(); s.raw.set(PRESETS_KEY, '{not json'); expect(loadPresets(s)).toEqual([])
    s.raw.set(PRESETS_KEY, JSON.stringify([{ id: 'ok', name: 'Fine' }, 5, null])); expect(loadPresets(s)).toHaveLength(1)
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(() => savePreset(base, full)).toThrow(/no room/i)
  })
})
