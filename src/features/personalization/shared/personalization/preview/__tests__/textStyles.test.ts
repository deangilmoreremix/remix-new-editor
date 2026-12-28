// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  MAX_TEXT_STYLES, addStyle, applyCaptionStyle, applyTextStyle, captureCaptionStyle, captureTextStyle, deleteStyle, normalizeTextStyles,
  readBrowserStyles, renameStyle, rememberInBrowser, uniqueName, BROWSER_STYLES_KEY, type SavedTextStyle,
} from '../textStyles'
import { captionPreset } from '../captions'
import { normalizePreviewSettings } from '../presets'
import type { PreviewLayer } from '../types'

const brand = { primary: '#112233', accent: '#ddeeff', text: '#ffffff' }
const other = { primary: '#aa0000', accent: '#00aa00', text: '#0000aa' }
const layer = { id: 'headline', kind: 'headline', visible: true, x: 0.3, y: 0.4, scale: 1.4, animation: 'pop', animationDelay: 6, startFrame: 12, endFrame: 90, opacity: 0.9, rotation: -5, text: 'Hello', color: '#112233', locked: false, keyframes: [{ frame: 5, easing: 'linear' }] } as unknown as PreviewLayer

afterEach(() => window.localStorage.clear())

describe('captureTextStyle / applyTextStyle', () => {
  it('captures only the look, never text, position, timing, lock or keyframes', () => {
    const look = captureTextStyle(layer, brand)
    expect(Object.keys(look).sort()).toEqual(['animation', 'animationDelay', 'color', 'opacity', 'rotation', 'scale', 'typography'])
    const patch = applyTextStyle(look, brand)
    for (const k of ['text', 'x', 'y', 'startFrame', 'endFrame', 'locked', 'keyframes']) expect(k in patch).toBe(false)
  })
  it('stores brand colors as references and resolves them against another project', () => {
    const look = captureTextStyle(layer, brand)
    expect(look.color).toBe('@primary')
    expect(applyTextStyle(look, other).color).toBe('#aa0000')
  })
  it('keeps a color that is not a brand color as it is', () => {
    expect(captureTextStyle({ ...layer, color: '#abcdef' }, brand).color).toBe('#abcdef')
  })
  it('clears the rotation and delay a style does not have', () => {
    const patch = applyTextStyle({ scale: 1, opacity: 1, animation: 'fade' }, brand)
    expect(patch.animationDelay).toBe(0)
    expect(patch.rotation).toBeUndefined()
  })
})

describe('saved text styles carry typography', () => {
  const typo = { letterSpacing: 0.06, lineHeight: 1.3, textCase: 'upper', textOpacity: 0.8, outline: { color: '#ff0000', width: 0.05 }, shadow: { color: '#000000', distance: 0.1, softness: 0.2 }, background: { color: '#0000ff', opacity: 0.9, padding: 0.4, radius: 0.3 }, fontSizePx: 72, fitText: false, anchor: 'top-left' } as const
  it('captures typography without the anchor and restores it on another layer', () => {
    const look = captureTextStyle({ ...layer, typography: { ...typo } }, brand)
    expect(look.typography).toBeDefined()
    expect('anchor' in (look.typography ?? {})).toBe(false)
    const patch = applyTextStyle(look, brand, { typography: { anchor: 'bottom-right' } })
    expect(patch.typography).toEqual({ ...typo, anchor: 'bottom-right' })
  })
  it('survives the saved JSON round trip (normalize) and a layer without typography saves an empty one', () => {
    const saved: SavedTextStyle[] = [{ id: 'a', name: 'Loud', kind: 'text', style: captureTextStyle({ ...layer, typography: { ...typo } }, brand) }, { id: 'b', name: 'Plain', kind: 'text', style: captureTextStyle(layer, brand) }]
    const back = normalizeTextStyles(JSON.parse(JSON.stringify(saved)))
    expect((back?.[0].style as { typography?: object }).typography).toMatchObject({ letterSpacing: 0.06, textCase: 'upper', fontSizePx: 72, fitText: false, outline: { width: 0.05 } })
    expect((back?.[1].style as { typography?: object }).typography).toEqual({})
  })
  it('applying a style saved before typography existed leaves the layer typography alone; an empty one clears it', () => {
    expect('typography' in applyTextStyle({ scale: 1, opacity: 1, animation: 'fade' }, brand, { typography: { letterSpacing: 0.1 } })).toBe(false)
    expect(applyTextStyle({ scale: 1, opacity: 1, animation: 'fade', typography: {} }, brand, { typography: { letterSpacing: 0.1 } }).typography).toBeUndefined()
  })
  it('an old saved style (no typography field) loads unchanged', () => {
    const old = [{ id: 'o', name: 'Old', kind: 'text', style: { scale: 1, opacity: 1, animation: 'fade', color: '#ffffff' } }]
    expect(normalizeTextStyles(old)).toEqual(old)
  })
  it('drops malformed typography instead of failing the style', () => {
    const r = normalizeTextStyles([{ id: 'x', name: 'Bad', kind: 'text', style: { scale: 1, opacity: 1, animation: 'fade', typography: { letterSpacing: 'wide', outline: 5, textCase: 'sideways' } } }])
    expect((r?.[0].style as { typography?: object }).typography).toEqual({})
  })
})

describe('captions styles', () => {
  it('round-trips and follows the new brand', () => {
    const style = captionPreset('boxed', brand)!
    const look = captureCaptionStyle({ ...style, boxColor: brand.primary }, brand)
    expect(look.boxColor).toBe('@primary')
    const back = applyCaptionStyle(look, other)
    expect(back.boxColor).toBe('#aa0000')
    expect(back.preset).toBe('custom')
  })
})

describe('list operations', () => {
  const mk = (name: string) => addStyle([], { kind: 'text', name, style: captureTextStyle(layer, brand) } as never).list
  it('makes names unique per kind', () => {
    const list = mk('Hero')
    expect(uniqueName('hero', list, 'text')).toBe('hero 2')
    expect(uniqueName('Hero', list, 'captions')).toBe('Hero')
  })
  it('renames, deletes and caps', () => {
    let list = mk('A')
    list = renameStyle(list, list[0].id, '  B  ')
    expect(list[0].name).toBe('B')
    expect(deleteStyle(list, list[0].id)).toEqual([])
    let full: SavedTextStyle[] = []
    for (let i = 0; i < MAX_TEXT_STYLES; i++) full = addStyle(full, { kind: 'text', name: `s${i}`, style: captureTextStyle(layer, brand) } as never).list
    expect(addStyle(full, { kind: 'text', name: 'x', style: captureTextStyle(layer, brand) } as never).added).toBeNull()
  })
})

describe('normalizeTextStyles', () => {
  it('drops bad entries and clamps', () => {
    const good = mkLook()
    const out = normalizeTextStyles([good, { id: 'x', name: '', kind: 'text', style: good.style }, { id: 'y', name: 'n', kind: 'text', style: { scale: 'a' } }, { ...good, id: good.id }, 5, null])!
    expect(out).toHaveLength(1)
    expect(normalizeTextStyles([{ ...good, style: { ...good.style, scale: 99, color: 'red' } }])![0].style).toMatchObject({ scale: 6 })
    expect(normalizeTextStyles('nope')).toBeUndefined()
    expect(normalizeTextStyles([])).toBeUndefined()
  })
  it('is read by normalizePreviewSettings and absent otherwise', () => {
    const base = normalizePreviewSettings({ textStyles: [mkLook()] } as never)
    expect(base.textStyles).toHaveLength(1)
    expect(normalizePreviewSettings({} as never).textStyles).toBeUndefined()
  })
})

describe('this browser library', () => {
  it('remembers styles, replaces same-name ones, survives bad data and blocked storage', () => {
    const a = mkLook('Hero')
    rememberInBrowser(a)
    rememberInBrowser({ ...a, id: 'other', style: { ...a.style, scale: 2 } } as SavedTextStyle)
    const list = readBrowserStyles()
    expect(list).toHaveLength(1)
    expect((list[0].style as { scale: number }).scale).toBe(2)
    window.localStorage.setItem(BROWSER_STYLES_KEY, '{bad')
    expect(readBrowserStyles()).toEqual([])
    const spy = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
    expect(readBrowserStyles()).toEqual([])
    expect(() => rememberInBrowser(a)).not.toThrow()
    Object.defineProperty(window, 'localStorage', spy)
  })
})

function mkLook(name = 'Hero'): SavedTextStyle & { kind: 'text' } {
  return { id: `id-${name}`, name, kind: 'text', style: captureTextStyle(layer, brand) }
}
