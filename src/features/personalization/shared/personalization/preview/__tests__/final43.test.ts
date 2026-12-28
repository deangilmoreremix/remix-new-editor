import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { analyzeRuns, mergeUnitRuns } from '../OutlineStrokeUnderlay'
import { hasUnspacedScript, layoutText, setTextMeasurer, type TextMeasurer } from '../textLayout'
import { captionLineStarts } from '../../captions/captionFit'

describe('mergeUnitRuns (stroke row of a per-character entrance)', () => {
  it('writes a settled row as one piece so the SVG keeps the kerning pairs', () => {
    const us = [{ text: 'S', opacity: 1, lift: 1e-12 }, { text: 'a', opacity: 1, lift: 5e-12 }, { text: ' ', opacity: 1 }, { text: 'b', opacity: 1, lift: -3e-9 }]
    expect(mergeUnitRuns(us)).toEqual([{ text: 'Sa b', opacity: 1, lift: 1e-12 }])
  })
  it('keeps pieces apart where the fade or the lift differ', () => {
    const us = [{ text: 'a', opacity: 1 }, { text: 'b', opacity: 0.5 }, { text: 'c', opacity: 0.5, lift: 4 }, { text: 'd', opacity: 0.5, lift: 4 }]
    expect(mergeUnitRuns(us).map((u) => u.text)).toEqual(['a', 'b', 'cd'])
  })
  it('does not merge a unit that travels or blurs, and does not mutate its input', () => {
    const us = [{ text: 'a', opacity: 1 }, { text: 'b', opacity: 1, shiftX: 3 }, { text: 'c', opacity: 1, blur: 2 }]
    const before = JSON.stringify(us)
    expect(mergeUnitRuns(us).map((u) => u.text)).toEqual(['a', 'b', 'c'])
    expect(JSON.stringify(us)).toBe(before)
  })
})

describe('analyzeRuns: letters of a word that holds a left-to-right bracket (final43)', () => {
  it('marks the "d" of "(d)" after a Latin word in a Hebrew sentence', () => {
    const a = analyzeRuns('שלום עולם abc (d)', true)
    const compact = [...'שלוםעולםabc(d)']
    const marked = compact.filter((_, i) => a.ltr?.[i])
    expect(marked.join('')).toBe('(d)')
  })
  it('leaves a Latin word without bracket or digit alone', () => {
    const a = analyzeRuns('שלום עולם abc def', true)
    expect(a.ltr).toBeUndefined()
  })
  it('marks the whole word "(Acme)" and not its neighbour', () => {
    const a = analyzeRuns('שלום Hello (Acme) שלום', true)
    const compact = [...'שלוםHello(Acme)שלום']
    expect(compact.filter((_, i) => a.ltr?.[i]).join('')).toBe('(Acme)')
  })
})

describe('layoutText: zero-width format controls', () => {
  let previous: TextMeasurer
  // a measurer that, like the browser one, has nothing to answer for a token made only of controls
  const m: TextMeasurer = (t, _f, size) => (/^[\u202A-\u202E\u2066-\u2069]+$/.test(t) ? null : [...t].length * 0.5 * size)
  beforeEach(() => { previous = setTextMeasurer(m) })
  afterEach(() => { setTextMeasurer(previous) })
  it('stays measured when a lone PDF / PDI token follows a space', () => {
    const r = layoutText({ text: 'Save \u2066more text \u2069 end', maxWidthPx: 1000, fontSizePx: 50, font: { family: 'T', weight: 800, letterSpacingEm: 0 }, lineHeight: 1.1 })
    expect(r.source).toBe('measured')
    expect(r.lines.length).toBeGreaterThan(0)
  })
})

describe('line breaks of text without spaces (final43)', () => {
  let previous: TextMeasurer
  // CJK and fullwidth marks are one em, Thai half an em, everything else 0.55 em
  const m: TextMeasurer = (t, _f, size) => [...t].reduce((n, ch) => n + (/[\u3000-\uffef\uac00-\ud7af]/.test(ch) ? 1 : 0.55) * size, 0)
  beforeEach(() => { previous = setTextMeasurer(m) })
  afterEach(() => { setTextMeasurer(previous) })
  const lay = (text: string, w: number) => layoutText({ text, maxWidthPx: w, fontSizePx: 60, font: { family: 'x', weight: 800, letterSpacingEm: 0 }, lineHeight: 1.2, autoFit: false }).lines
  it('never starts a line with a closing mark or ends one with an opening mark', () => {
    const texts = ['私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。「安心」と『信頼』をお届けします！本当ですか？はい。', '我们以合理的价格，精心为您的家做清洁，让您住得更舒心。“放心”服务！真的吗？是的。（全国）', '【重要】本日限定の特別価格〈二十パーセント引き〉でご提供中です。ぜひご利用ください！']
    for (const t of texts) for (const w of [400, 620, 900]) {
      const lines = lay(t, w)
      expect(lines.length).toBeGreaterThan(1)
      for (const l of lines.slice(1)) expect(l[0]).not.toMatch(/[！？。、，：；）」』】〉》”’]/)
      for (const l of lines.slice(0, -1)) expect(l[l.length - 1]).not.toMatch(/[「『（【〈《“‘]/)
    }
  })
  it('detects scripts written without spaces', () => {
    expect(hasUnspacedScript('こんにちは')).toBe(true)
    expect(hasUnspacedScript('안녕하세요')).toBe(true)
    expect(hasUnspacedScript('สวัสดี')).toBe(true)
    expect(hasUnspacedScript('hello مرحبا')).toBe(false)
  })
  it('maps the layout lines onto the words of a caption (offsets of each new line)', () => {
    expect(captionLineStarts(['私たちはお客様のお住まいを'], ['私たちはお客様の', 'お住まいを'])).toEqual([8])
    expect(captionLineStarts(['aa', 'bb', 'cc'], ['aa bb', 'cc'])).toEqual([6])
    expect(captionLineStarts(['aa', 'bb'], ['aa', 'zz'])).toBeNull()
    expect(captionLineStarts(['abc'], ['abc'])).toEqual([])
  })
})
