import { describe, expect, it } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BlurGroupMark, blurReachPx } from '../TextOpacityGroup'
import { MotionText } from '../MotionText'
import { foldBlurPx } from '../motionFx'
import { DIGIT_JOINER, analyzeRuns, bidiClassOf, bidiContext, breakParts, pieceStarts, realRuns, resolveBrackets, resolveNeutrals, strokedParts } from '../OutlineStrokeUnderlay'

const html = (node: React.ReactNode) => renderToStaticMarkup(React.createElement(React.Fragment, null, node))

describe('blur reaches the exporter as one filter on the unit (final10)', () => {
  it('folds the block blur and the unit blur into one root-sum-square radius (two Gaussians in a row)', () => {
    expect(foldBlurPx(3, 4)).toBe(5)
    expect(foldBlurPx(0, 6.7)).toBe(6.7)
    expect(foldBlurPx(2.5)).toBe(2.5)
  })
  it('a blurred stagger unit carries the folded blur and a group marker that covers 3 sigma', () => {
    const props = { lines: ['abc'], rows: true, mode: 'char' as const, frame: 1, startFrame: 0, fps: 30, motion: undefined, animation: 'blur-in', fontSizePx: 100 }
    const plain = html(React.createElement(MotionText, props))
    const folded = html(React.createElement(MotionText, { ...props, revealBlurPx: 30 }))
    const blurOf = (s: string) => Number(/filter:blur\(([0-9.]+)px\)/.exec(s)?.[1])
    expect(blurOf(folded)).toBeGreaterThan(blurOf(plain))
    expect(blurOf(folded)).toBeGreaterThanOrEqual(30)
    expect(plain).toContain('data-testid="blur-group-mark"')
    expect(plain).toContain('mix-blend-mode:multiply')
    expect(plain).toContain('opacity:0')
  })
  it('a sharp unit has neither a filter nor a marker', () => {
    const settled = html(React.createElement(MotionText, { lines: ['abc'], rows: true, mode: 'char', frame: 300, startFrame: 0, fps: 30, motion: undefined, animation: 'blur-in', fontSizePx: 100 }))
    expect(settled).not.toContain('filter')
    expect(settled).not.toContain('blur-group-mark')
  })
  it('the marker reaches past the blur and is absent for no blur', () => {
    expect(blurReachPx(10)).toBe(32)
    expect(html(React.createElement(BlurGroupMark, { blurPx: 10 }))).toContain('left:-32px')
    expect(html(React.createElement(BlurGroupMark, { blurPx: 0 }))).toBe('')
  })
})

describe('paired brackets (UAX #9 BD16, rule N0)', () => {
  it('a pair around Latin text after Arabic text takes the paragraph direction (right to left)', () => {
    const text = 'خدمات (HVAC) و'
    const dirs = resolveBrackets(text.replace(/ /g, ''), true)
    const chars = [...text.replace(/ /g, '')]
    expect(dirs[chars.indexOf('(')]).toBe('R')
    expect(dirs[chars.indexOf(')')]).toBe('R')
  })
  it('a pair around Latin text after Latin text stays left to right', () => {
    const chars = [...'Smart(HVAC)و']
    const dirs = resolveBrackets(chars.join(''), true)
    expect(dirs[chars.indexOf('(')]).toBe('L')
    expect(dirs[chars.indexOf(')')]).toBe('L')
  })
  it('a pair that holds text of the paragraph direction takes it; an empty or unmatched bracket is left to N1/N2', () => {
    const chars = [...'A(ب)B']
    expect(resolveBrackets(chars.join(''), true)[1]).toBe('R')
    expect(resolveBrackets('()', true)).toEqual([null, null])
    expect(resolveBrackets('a(b', false)).toEqual([null, null, null])
  })
  it('a number inside a pair counts as right to left unless it follows a Latin letter (W7 makes it Latin)', () => {
    expect(resolveBrackets('\u05D0(12)', true)[1]).toBe('R')
    expect(resolveBrackets('A(12)', true)[1]).toBe('L')
  })
  it('nested pairs are matched innermost first and canonical equivalents match', () => {
    const d = resolveBrackets('ب([ب])ب', true)
    expect(d.filter(Boolean).length).toBe(4)
    expect(resolveBrackets('ب\u2329ب\u3009', true).filter(Boolean).length).toBe(2)
  })
  it('a bracket inside an isolate is not paired with one outside it', () => {
    expect(resolveBrackets('ب(\u2066ب)\u2069', true).filter(Boolean).length).toBe(0)
  })
  it('bidiContext marks a paired bracket with the direction of its pair on both sides', () => {
    const parts = ['خدمات', '(', 'HVAC', ')', 'و']
    expect(bidiContext(parts, 1).text).toBe('\u200f(\u200f')
    expect(bidiContext(parts, 3).text).toBe('\u200f)\u200f')
    expect(bidiContext(parts, 2).text).toBeUndefined()
    const latin = ['Smart', '(', 'HVAC', ')', 'و']
    expect(bidiContext(latin, 1).text).toBe('\u200e(\u200e')
  })
})

describe('the real text of a right-to-left paragraph, as the exporter draws it', () => {
  it('writes a right-to-left bracket as its mirror inside a left-to-right isolate (the exporter does not mirror)', () => {
    const text = 'خدمات (التدفئة) والتبريد'
    const a = analyzeRuns(text)
    const out = html(realRuns('(التدفئة)', 5, a))
    expect(out).toContain('data-testid="mirrored-char"')
    expect(out).toContain('unicode-bidi:isolate')
    expect(out).toContain('>)</span>')
    expect(out).toContain('>(</span>')
    expect(out.indexOf('>)</span>')).toBeLessThan(out.indexOf('>(</span>'))
    expect(out).toContain('\u200f')
  })
  it('leaves a bracket that resolves left to right, and text with no right-to-left letters, alone', () => {
    expect(realRuns('(HVAC)', 0, analyzeRuns('Smart (HVAC) home'))).toBe('(HVAC)')
    expect(realRuns('(x)', 0, analyzeRuns('(x)'))).toBe('(x)')
  })
  it('mirrors guillemets and angle brackets between Arabic words', () => {
    const out = html(realRuns('«نص»', 0, analyzeRuns('«نص»')))
    expect(out).toContain('>»</span>')
    expect(out).toContain('>«</span>')
  })
  it('gives digits and punctuation that follow an Arabic letter no letter-spacing, and leaves those after Latin text', () => {
    const text = 'رقم 1,200 Smart 24-7'
    const a = analyzeRuns(text)
    const arabicNumber = html(realRuns('1,200', 3, a))
    expect(arabicNumber).toContain('data-testid="unspaced-run"')
    expect(arabicNumber).toContain('letter-spacing:0')
    // Letter-spacing untouched after Latin text; the number sits in a left-to-right run of a right-to-left paragraph, so each character is a `direction: ltr` span (see RunAnalysis.ltr).
    const after = html(realRuns('24-7', 3 + 5 + 5, a))
    expect(after).not.toContain('unspaced-run')
    expect(after).not.toContain('letter-spacing')
    expect(after).toBe(['2', '4', '-', '7'].map((c) => `<span data-testid="ltr-char" style="direction:ltr">${c}</span>`).join(''))
  })
  const ltrChars = (node: React.ReactNode) => [...html(node).matchAll(/data-testid="ltr-char" style="direction:ltr">([^<]*)</g)].map((m) => m[1]).join('')
  it('writes the characters drawn inside a left-to-right run of a right-to-left paragraph as direction: ltr spans, and nothing else', () => {
    const text = 'שלום עולם 1,234.5 abc, (d) abc'
    const a = analyzeRuns(text)
    // The number, the word "abc," (its letters go with the comma that is Latin between two Latin letters) and the word "(d)" (its letter goes with its brackets, final43).
    expect(ltrChars(realRuns(text, 0, a))).toBe('1,234.5abc,(d)')
    expect(html(realRuns(text, 0, a)).replace(/<span[^>]*>[^<]*<\/span>/g, '')).toBe('שלום עולם    abc')
    const b = 'שלום עולם abc (d)'
    expect(ltrChars(realRuns(b, 0, analyzeRuns(b)))).toBe('(d)')
    // Hebrew only: punctuation is right to left (odd level), a number is not.
    expect(ltrChars(realRuns('שלום, עולם (x) 12', 0, analyzeRuns('שלום, עולם (x) 12')))).toBe('12')
  })
  it('final54: a per-word entrance unit made only of a number (1,234.5) in a Hebrew paragraph is written one character at a time, like the plain text', () => {
    const base = { lines: ['שלום עולם 1,234.5'], rows: true, mode: 'word' as const, frame: 90, startFrame: 0, fps: 30, motion: undefined, animation: 'slide-up' as const, fontSizePx: 100, plain: true, host: { direction: 'rtl' as const } }
    const out = html(React.createElement(MotionText, base))
    expect([...out.matchAll(/data-testid="ltr-char" style="direction:ltr">([^<]*)</g)].map((m) => m[1]).join('')).toBe('1,234.5')
    // The Hebrew words stay whole units, and a left-to-right paragraph is unchanged.
    expect(out).toContain('>שלום<')
    expect(html(React.createElement(MotionText, { ...base, lines: ['Save 1,234.5 today'], host: { direction: 'ltr' as const } }))).not.toContain('ltr-char')
  })
  it('does nothing in a left-to-right paragraph, and does not touch Arabic-run numbers (letter-spacing 0 runs)', () => {
    expect(analyzeRuns('Save 1,234.5 today').ltr).toBeUndefined()
    expect(realRuns('Save 1,234.5 today', 0, analyzeRuns('Save 1,234.5 today'))).toBe('Save 1,234.5 today')
    expect(ltrChars(realRuns('1,200', 3, analyzeRuns('رقم 1,200')))).toBe('')
  })
  it('a bracket inside an isolate (a phone number the normaliser keeps in reading order) resolves in the isolate, left to right, and is not mirrored', () => {
    const text = 'اتصل أو \u2066(555) 010-0100\u2069 Smart'
    const a = analyzeRuns(text)
    expect(a.swap.some(Boolean)).toBe(false)
    expect(html(realRuns('\u2066(555) 010-0100\u2069', 5, a))).not.toContain('mirrored-char')
  })
  it('the same bracket outside an isolate is mirrored', () => {
    expect(analyzeRuns('اتصل أو (555) و').swap.filter(Boolean).length).toBe(2)
  })
  it('counts the characters of a piece without white space, so a piece starts where the one before ended', () => {
    expect(pieceStarts(['ab cd', 'e', 'f g'])).toEqual([0, 4, 5])
  })
  it('returns the piece itself with no analysis', () => {
    expect(realRuns('abc', 0, undefined)).toBe('abc')
  })
  it('strokedParts writes the real part of a paired bracket mirrored, and the stroke part with the marks (the underlay copy keeps the real text, to size the host)', () => {
    const parts = ['خدمات', '(', 'HVAC', ')', 'و']
    const real = html(strokedParts('(', undefined, parts, 1))
    expect(real).toContain('mirrored-char')
    const stroke = html(strokedParts('(', (t, ctx) => React.createElement('b', { 'data-t': ctx?.text ?? t }), parts, 1))
    expect(stroke).toContain('data-t="\u200f(\u200f"')
  })
  it('a number with a hyphen between digits is its own part drawn without contextual alternates, in the real text', () => {
    expect(DIGIT_JOINER.test('24-7')).toBe(true)
    expect(DIGIT_JOINER.test('a-b')).toBe(false)
    const parts = breakParts('24-7')
    expect(parts).toEqual(['24-7'])
    expect(html(strokedParts('24-7', undefined, parts, 0))).toContain('font-feature-settings:&quot;calt&quot; 0')
  })
})

describe('full N1/N2 for single mirrored characters (final15)', () => {
  // Every row was checked against the browser's own drawing in real Chromium (harness/bidiprobe.mjs, evidence/final15/bidiprobe-full-rule.txt):
  // [text, paragraph is right to left, the character index, whether it is at an odd level (mirrored)]
  const cases: Array<[string, boolean, number, boolean]> = [
    ['Step 1) \u0628\u062F\u0621', false, 0, false], // digit after Latin is Latin (W7), so the ")" sits between L and R: the left-to-right paragraph's direction
    ['ab 12) \u0628', false, 0, false],
    ['\u0628 A(12)', true, 0, false], // W7 inside a right-to-left paragraph: "(" is between Latin and Latin
    ['\u0628 A(12)', true, 1, false],
    ['\u062E\u062F\u0645\u0627\u062A 1) abc', true, 0, true], // Arabic number (W2), then Latin: the paragraph's direction, right to left
    ['\u05E9\u05D9\u05E8\u05D5\u05EA 1) abc', true, 0, true],
    ['\u0628 ) \u0628', true, 0, true], // between R and R
    ['abc ) \u062E\u062F\u0645\u0629', false, 0, false], // between L and R in a left-to-right paragraph
    ['\u062E\u062F\u0645\u0629 ( abc', true, 0, true],
    ['\u0628 ! ) a', true, 0, true], // a run of neutrals between R and L: the paragraph's direction
    ['a 1,2) \u0628', false, 0, false], // a comma between two European numbers joins them (W4), Latin before them: L
    ['\u062E\u062F\u0645\u0627\u062A $12 (a', true, 0, true], // a currency sign next to a number is part of the number (W5)
  ]
  it.each(cases)('%j (rtl %s): bracket %i mirrored: %s', (text, rtl, nth, mirrored) => {
    const at = [...text].map((c, i) => (/[()<>]/.test(c) ? i : -1)).filter((i) => i >= 0)[nth]
    expect(resolveNeutrals(text, rtl)[at] === 'R').toBe(mirrored)
  })
  it('the simplified rule (nearest strong letter or digit on each side) was wrong for digits after a Latin letter', () => {
    // A digit after Latin text is Latin: the old rule counted it as right to left and mirrored the ")" the browser leaves alone.
    expect(analyzeRuns('Step 1) \u0628\u062F\u0621 \u0627\u0644\u0639\u0645\u0644').swap.some(Boolean)).toBe(false)
  })
  it('classifies digits, separators and terminators the way UAX #9 does', () => {
    expect(bidiClassOf('5')).toBe('EN')
    expect(bidiClassOf('\u0665')).toBe('AN')
    expect(bidiClassOf('\u06F5')).toBe('EN')
    expect(bidiClassOf('+')).toBe('ES')
    expect(bidiClassOf(',')).toBe('CS')
    expect(bidiClassOf('$')).toBe('ET')
    expect(bidiClassOf('%')).toBe('ET')
    expect(bidiClassOf('(')).toBe('ON')
    expect(bidiClassOf(' ')).toBe('WS')
    expect(bidiClassOf('\u0652')).toBe('NSM')
    expect(bidiClassOf('\u061F')).toBe('AL')
    expect(bidiClassOf('\u0928')).toBe('L')
  })
  it('an explicit paragraph direction overrides the one read from the first letter', () => {
    expect(analyzeRuns('abc ) \u062E', true).swap.some(Boolean)).toBe(true)
    expect(analyzeRuns('abc ) \u062E', false).swap.some(Boolean)).toBe(false)
  })
})
