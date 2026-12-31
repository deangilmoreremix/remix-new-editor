import { describe, expect, it } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings, toBox } from '../presets'
import { withTextColumns } from '../textColumn'
import type { PersonalizationPreviewSettings, PreviewLayer } from '../types'

const LONG = 'The Very Long Named Neighbourhood Community Veterinary and Pet Wellness Clinic: New customers save on every single visit this month'
const settingsOf = (): PersonalizationPreviewSettings => applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 150 }), 'product-showcase')
const withText = (s: PersonalizationPreviewSettings, kind: string, text: string): PersonalizationPreviewSettings => ({ ...s, layers: s.layers.map((l) => (l.kind === kind ? { ...l, text } : l)) })
const layer = (s: PersonalizationPreviewSettings, kind: string): PreviewLayer => s.layers.find((l) => l.kind === kind)!
const tile = (s: PersonalizationPreviewSettings) => toBox(layer(s, 'productImage'), s.width, s.height)

describe('withTextColumns', () => {
  it('puts the headline and the call to action in the column left of the product tile', () => {
    const s = withTextColumns(withText(withText(settingsOf(), 'headline', LONG), 'offer', 'Two for one every Tuesday through the end of the month, no code needed'))
    const t = tile(s)
    for (const kind of ['headline', 'offer']) {
      const c = layer(s, kind).column!
      expect(c).toBeTruthy()
      expect(c.left).toBeCloseTo(0.02)
      expect(c.right * s.width).toBeLessThan(t.leftPx)
    }
  })

  it('keeps the drawn text box left of the tile for a long headline and a two-line call to action (preview and export read the same box)', () => {
    const s = withTextColumns(withText(withText(settingsOf(), 'headline', LONG), 'offer', 'Two for one every Tuesday through the end of the month, no code needed'))
    const t = tile(s)
    for (const kind of ['headline', 'offer']) {
      const l = layer(s, kind)
      const b = toBox(l, s.width, s.height, l.text)
      expect(b.leftPx).toBeGreaterThanOrEqual(Math.round(s.width * 0.02) - 1)
      expect(b.leftPx + b.widthPx).toBeLessThanOrEqual(t.leftPx)
    }
    // Without a column the same long text ran across the tile (the defect).
    const before = withText(settingsOf(), 'headline', LONG)
    const lb = layer(before, 'headline')
    const bb = toBox(lb, before.width, before.height, lb.text)
    expect(bb.leftPx + bb.widthPx).toBeGreaterThan(tile(before).leftPx)
  })

  it('leaves short text where it was (same box with and without the column)', () => {
    const base = withText(withText(settingsOf(), 'headline', 'Save 20%'), 'offer', 'Free quote in 24h')
    const col = withTextColumns(base)
    for (const kind of ['headline', 'offer']) {
      const a = toBox(layer(base, kind), base.width, base.height, layer(base, kind).text)
      const b = toBox(layer(col, kind), col.width, col.height, layer(col, kind).text)
      expect(b).toEqual(a)
    }
  })

  it('does nothing when there is no product tile, and is idempotent', () => {
    const noTile = { ...settingsOf(), layers: settingsOf().layers.filter((l) => l.kind !== 'productImage' && l.kind !== 'serviceImage') }
    expect(withTextColumns(noTile)).toBe(noTile)
    const once = withTextColumns(settingsOf())
    expect(withTextColumns(once)).toEqual(once)
  })

  it('drops a stale column when the tile is gone', () => {
    const s = withTextColumns(settingsOf())
    const hidden = { ...s, layers: s.layers.map((l) => (l.kind === 'productImage' ? { ...l, visible: false } : l)) }
    expect(withTextColumns(hidden).layers.some((l) => l.column)).toBe(false)
  })

  it('survives odd content: empty, one 60-character word, RTL, CJK, emoji', () => {
    for (const text of ['', 'x'.repeat(60), 'مرحبا بكم في عيادة الأسنان الجديدة الكبيرة جدا جدا جدا جدا', 'שלום וברוכים הבאים למרפאה השכונתית הגדולה ביותר בעיר', '東京ラーメン一番東京ラーメン一番東京ラーメン一番東京ラーメン一番東京ラーメン一番', '😀🎉🍕'.repeat(15)]) {
      const s = withTextColumns(withText(settingsOf(), 'headline', text))
      const l = layer(s, 'headline')
      const b = toBox(l, s.width, s.height, text)
      expect(Number.isFinite(b.leftPx) && Number.isFinite(b.widthPx)).toBe(true)
      expect(b.leftPx + b.widthPx).toBeLessThanOrEqual(tile(s).leftPx)
    }
  })
})
