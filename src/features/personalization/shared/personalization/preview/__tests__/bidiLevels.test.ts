import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import { analyzeRuns, hasExplicitBidi, mirrorOf, neutralizeBidiOverrides, openAtLines, overrideRun, pieceStarts, realRuns, resolveLevels, strokeUnderlayEligible, strokeUnitEligible } from '../OutlineStrokeUnderlay'

const LRE = '\u202A', RLE = '\u202B', PDF = '\u202C', LRO = '\u202D', RLO = '\u202E', LRI = '\u2066', RLI = '\u2067', FSI = '\u2068', PDI = '\u2069', RLM = '\u200F', LRM = '\u200E'
const AR = 'خ'

describe('resolveLevels: the full Unicode bidi algorithm (final18)', () => {
  it('plain text sits at the paragraph level, strong letters of the other direction one level up', () => {
    expect(resolveLevels('ab', false)).toEqual([0, 0])
    expect(resolveLevels(`a${AR}`, false)).toEqual([0, 1])
    expect(resolveLevels(`${AR}a`, true)).toEqual([1, 2])
  })
  it('explicit embeddings raise the level; the controls take the level before them', () => {
    expect(resolveLevels(`a${RLE}b${PDF}c`, false)).toEqual([0, 0, 2, 2, 0])
    expect(resolveLevels(`${RLE}ab${PDF}`, false).slice(1, 3)).toEqual([2, 2])
    expect(resolveLevels(`${LRE}${AR}${PDF}`, false)[1]).toBe(3)
  })
  it('an override makes every character strong, whatever it is', () => {
    expect(resolveLevels(`${RLO}ab(c)${PDF}`, false).slice(1, 6)).toEqual([1, 1, 1, 1, 1])
    expect(resolveLevels(`${LRO}${AR}${AR}${PDF}`, true).slice(1, 3)).toEqual([2, 2])
  })
  it('an isolate hides its content from the text around it, and an unmatched PDF or PDI changes nothing', () => {
    const l = resolveLevels(`a ${RLI}(b)${PDI} c`, false)
    expect(l[0]).toBe(0)
    expect(l[4]).toBe(2)
    expect(resolveLevels(`${PDF}${PDI}a`, false)).toEqual([0, 0, 0])
  })
  it('FSI takes the direction of its first strong character', () => {
    expect(resolveLevels(`${FSI}${AR}${PDI}`, false)[1]).toBe(1)
    expect(resolveLevels(`${FSI}a${PDI}`, true)[1]).toBe(2)
  })
  it('never throws on deep nesting, lone controls or an empty string', () => {
    expect(resolveLevels('', true)).toEqual([])
    const deep = (RLE + LRE).repeat(80) + 'a' + PDF.repeat(200)
    expect(resolveLevels(deep, false).length).toBe([...deep].length)
    const iso = (RLI + LRI).repeat(80) + 'a' + PDI.repeat(10)
    expect(resolveLevels(iso, false).every((v) => v >= 0 && v <= 126)).toBe(true)
    expect(resolveLevels(`${RLO}${RLO}${RLO}`, false).length).toBe(3)
  })
  it('matches the reference implementation (bidi-js) on random strings, when it is installed', async () => {
    let ref: { getEmbeddingLevels: (t: string, d: 'ltr' | 'rtl') => { levels: Uint8Array | number[] } } | null = null
    try { ref = ((await import(/* @vite-ignore */ 'bidi-js')) as { default: () => typeof ref }).default() as typeof ref } catch { ref = null }
    if (!ref) return
    const alphabet = ['a', 'b', 'x', AR, 'ب', 'א', '1', '2', '٣', ' ', ' ', '(', ')', '[', ']', '<', '>', '«', '»', ',', '.', '-', '+', '$', '%', '≤', '∈', LRE, RLE, PDF, LRO, RLO, LRI, RLI, FSI, PDI, PDI, PDF, LRM, RLM]
    let seed = 12345
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
    let bad = 0
    for (let n = 0; n < 3000; n++) {
      const len = 1 + Math.floor(rnd() * 14)
      let s = ''
      for (let i = 0; i < len; i++) s += alphabet[Math.floor(rnd() * alphabet.length)]
      const rtl = rnd() < 0.5
      const want = Array.from(ref.getEmbeddingLevels(s, rtl ? 'rtl' : 'ltr').levels)
      const got = resolveLevels(s, rtl)
      // Not compared: the controls the algorithm removes, and the white space and isolate controls at the end of the line (rule L1 resets those to the paragraph level, a line concern).
      const chars = [...s]
      let end = chars.length - 1
      while (end >= 0 && /[\s\u2066-\u2069\u202A-\u202E]/.test(chars[end])) end--
      for (let i = 0; i <= end; i++) if (!/[\u202A-\u202E]/.test(chars[i]) && got[i] !== want[i]) { bad++; break }
    }
    expect(bad).toBe(0)
  })
})

describe('analyzeRuns with explicit bidi controls and math symbols (final18)', () => {
  const swapAt = (text: string, ch: string, rtl?: boolean): boolean[] => {
    const a = analyzeRuns(text, rtl)
    const out: boolean[] = []
    let n = 0
    for (const c of text) { if (/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(c)) continue; if (c === ch) out.push(a.swap[n]); n++ }
    return out
  }
  it('a bracket inside a right-to-left embedding is mirrored, inside a left-to-right one it is not', () => {
    expect(swapAt(`a ${RLE}(b)${PDF} c`, '(')).toEqual([true])
    expect(swapAt(`${AR} ${LRE}(b)${PDF} ${AR}`, '(')).toEqual([false])
  })
  it('an override decides by itself: right-to-left override mirrors, left-to-right override does not', () => {
    expect(swapAt(`a ${RLO}(bc)${PDF} d`, '(')).toEqual([true])
    expect(swapAt(`${AR} ${LRO}(${AR})${PDF}`, '(')).toEqual([false])
  })
  it('mirrors math symbols the way the browser does', () => {
    expect(mirrorOf('≤')).toBe('≥')
    expect(mirrorOf('∈')).toBe('∋')
    expect(swapAt(`${AR} x ≤ ${AR}`, '≤')).toEqual([true])
    expect(swapAt('a ≤ b', '≤')).toEqual([false])
  })
  it('an unmirrored character counts the same wherever the control sits, so piece positions stay aligned', () => {
    const text = `a ${RLE}(b)${PDF} c`
    const a = analyzeRuns(text)
    const word = '(b)'
    expect(realRuns(word, 2 + 0, a)).not.toBe(word)
    expect(hasExplicitBidi(text)).toBe(true)
    expect(hasExplicitBidi('plain')).toBe(false)
  })
  it('lone, nested and unterminated controls do not throw', () => {
    for (const s of [RLO, PDF, `${RLO}(`, `(${RLE}`, `${PDI}${PDI}(`, RLE.repeat(200) + '(a)', `${FSI}(${PDI})${PDI}`]) {
      expect(() => analyzeRuns(s)).not.toThrow()
      expect(() => realRuns(s, 0, analyzeRuns(s))).not.toThrow()
    }
  })
})

describe('overrides and the stroke (final18)', () => {
  it('overrides become the matching embedding, everything else is untouched', () => {
    expect(neutralizeBidiOverrides(`a${RLO}b${PDF}`)).toBe(`a${RLE}b${PDF}`)
    expect(neutralizeBidiOverrides(`${LRO}x${PDF}`)).toBe(`${LRE}x${PDF}`)
    expect(neutralizeBidiOverrides('plain (text)')).toBe('plain (text)')
    expect(neutralizeBidiOverrides('')).toBe('')
  })
  const typography = { outline: { color: '#f00', width: 0.05 } } as never
  const base = { typography, align: 'center', rtl: false, mixed: false, wordMode: false, unitMode: false }
  it('text with an explicit embedding takes the row stroke when static and the ring of shadows when drawn word by word', () => {
    const lines = [`Call ${RLE}(a)${PDF} now`]
    expect(strokeUnderlayEligible({ ...base, lines })).toBe(true)
    expect(strokeUnderlayEligible({ ...base, lines, mixed: true, wordMode: true })).toBe(false)
    expect(strokeUnitEligible({ ...base, lines, wordMode: true })).toBe(false)
    expect(strokeUnitEligible({ ...base, lines: ['Call now'], wordMode: true })).toBe(true)
  })
})

describe('overrides drawn exactly for the exporter (final21)', () => {
  const text = (node: React.ReactNode) => render(React.createElement('div', null, node)).container.textContent
  it('analyzeRuns marks the characters an override forces, nothing else', () => {
    const a = analyzeRuns(`a ${RLO}(bc)${PDF} d`)
    expect(a.forced).toEqual([null, null, 'R', 'R', 'R', 'R', null, null])
    expect(analyzeRuns(`a ${LRE}(b)${PDF}`).forced).toBeUndefined()
    // a left-to-right override in plain left-to-right text changes nothing, so it is left alone; with a right-to-left letter in the line it is kept
    expect(analyzeRuns(`${LRO}x(y)${PDF}z`).forced?.filter(Boolean).length).toBe(0)
    expect(analyzeRuns(`${AR} ${LRO}x(y)${PDF}z`).forced?.filter(Boolean).length).toBe(4)
  })
  it('RLO reverses the run and mirrors its brackets, LRO keeps the order', () => {
    expect(text(overrideRun('(20%)', 'R', 0))).toBe('(%02)')
    expect(text(overrideRun('[ab]', 'R', 0))).toBe('[ba]')
    expect(text(overrideRun('(20%)', 'L', 0))).toBe('(20%)')
  })
  it('letters of a right-to-left script are written reversed in an isolate of their own, as presentation forms for Arabic', () => {
    const hebrew = render(React.createElement('div', null, overrideRun('אבג', 'L', 0))).container
    expect(hebrew.textContent).toBe('גבא')
    const arabic = render(React.createElement('div', null, overrideRun('خدمة', 'L', 0))).container.textContent as string
    // Chromium joins a forced left-to-right Arabic run with the chain read the other way (measured against a browser-drawn LRO): the last letter has no letter before it in that
    // chain (isolated ta marbuta), the meem joins the dal after it (initial), the dal ends the chain (final), the first letter has nothing after it (isolated kha)
    expect(arabic).toBe('\uFE93\uFEE3\uFEAA\uFEA5')
    // right-to-left override: the normal reading chain, and lam + alef stay one ligature
    const rlo = render(React.createElement('div', null, overrideRun('خدمة', 'R', 0))).container.textContent as string
    expect(rlo).toBe('\uFEA7\uFEAA\uFEE3\uFE94')
    expect(render(React.createElement('div', null, overrideRun('لا', 'R', 0))).container.textContent).toBe('\uFEFB')
    // in an LRO there is no ligature: lam and alef are drawn separately
    expect(render(React.createElement('div', null, overrideRun('لا', 'L', 0))).container.textContent).not.toBe('\uFEFB')
  })
  it('realRuns wraps each forced word and leaves the rest of the line alone', () => {
    const t = `Save ${RLO}(20%) today${PDF} now`
    const a = analyzeRuns(t)
    const out = render(React.createElement('div', null, realRuns(t, 0, a))).container
    const runs = [...out.querySelectorAll('[data-testid="override-run"]')].map((n) => n.textContent)
    expect(runs).toEqual(['(%02)', 'yadot'])
    expect(out.textContent?.startsWith('Save ')).toBe(true)
  })
  it('an override opened on one wrapped line holds on the next: the line starts with the controls still open', () => {
    const lines = [`${AR} ${LRO}${AR} (b)`, `${AR} c${PDF} d`, 'e f']
    const open = openAtLines(lines)
    expect(open).toEqual(['', LRO, ''])
    const a = analyzeRuns(lines.join(' '))
    const starts = pieceStarts(lines)
    // the second line begins with the open override, the first (nothing open) and the third (closed) do not
    expect(text(realRuns(lines[1], starts[1], a, true))?.startsWith(LRO)).toBe(true)
    expect(text(realRuns(lines[0], starts[0], a, true))?.startsWith(LRO)).toBe(false)
    expect(text(realRuns(lines[2], starts[2], a, true))?.startsWith(LRO)).toBe(false)
    // without `carry` nothing is added; text with no override has nothing to carry
    expect(text(realRuns(lines[1], starts[1], a))?.startsWith(LRO)).toBe(false)
    expect(openAtLines(['a (b)', 'c d'])).toEqual(['', ''])
    // nested: an RLO inside an LRO carries both, in order
    const nested = [`${AR} ${LRO}a ${RLO}(b)`, `c${PDF} d${PDF}`]
    expect(openAtLines(nested)[1]).toBe(`${LRO}${RLO}`)
  })
  it('never throws on odd input', () => {
    for (const t of [`${RLO}`, `${LRO}${PDF}${PDF}`, `${RLO}${'(' .repeat(200)}`, `${LRO}${AR}${AR}\u064E${AR}`]) expect(() => realRuns(t, 0, analyzeRuns(t))).not.toThrow()
  })
})

describe('embeddings and isolates are carried like overrides (final36)', () => {
  const E = { LRE: '\u202A', RLE: '\u202B', PDF: '\u202C', LRI: '\u2066', RLI: '\u2067', FSI: '\u2068', PDI: '\u2069' }
  it('analyzeRuns reports the controls still open before each character for an embedding or isolate (no `forced`)', () => {
    const a = analyzeRuns(`Save ${E.RLE}(20%) today${E.PDF} now`)
    expect(a.forced).toBeUndefined()
    expect(a.open).toBeDefined()
    // characters: S a v e <RLE> ( 2 0 % ) ... (white space and isolate controls are not counted, embedding controls are)
    expect(a.open?.[0]).toBe('')
    expect(a.open?.[4]).toBe('')
    expect(a.open?.[5]).toBe(E.RLE)
    expect(a.open?.[a.open.length - 1]).toBe('')
    const b = analyzeRuns(`${E.RLI}abc ${E.LRI}x${E.PDI}${E.PDI} y`)
    // the isolate control right before a character belongs to that character's own piece, so a piece that starts with it is not given it a second time
    expect(b.open?.[0]).toBe('')
    expect(b.open?.[3]).toBe(E.RLI)
    expect(b.open?.[4]).toBe('')
  })
  it('text with no explicit control has no `open`; a line carried over starts with the controls open at its start (openAtLines)', () => {
    expect(analyzeRuns('Save today now').open).toBeUndefined()
    expect(openAtLines(['Save big today', 'only now'])).toEqual(['', ''])
    expect(openAtLines([`Save ${E.RLE}(20%) today`, `only${E.PDF} now`])).toEqual(['', E.RLE])
    // a line that starts with the isolate control itself carries nothing (the control is in its text)
    expect(openAtLines([`${E.RLI}one two`, `three${E.PDI} four`])).toEqual(['', E.RLI])
  })
})
