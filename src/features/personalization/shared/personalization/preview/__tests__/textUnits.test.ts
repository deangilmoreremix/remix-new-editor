import { describe, it, expect } from 'vitest'
import { countUnits, isJoiningScript, splitGraphemes, splitUnits, splitWordUnits } from '../textUnits'
import { staggerPlan } from '../motionPlan'

const FAMILY = '\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}' // man, woman, girl, boy joined by ZWJ
const THUMB_TONE = '\u{1F44D}\u{1F3FD}'
const FLAG = '\u{1F1EF}\u{1F1F5}'
const E_ACUTE_COMBINING = 'é'
const ARABIC = 'مرحبا بالعالم'
const ARABIC_MARKS = 'السَّلَامُ'
const CJK = '東京都千代田区丸の内'
const HANGUL = '한국어'
const THAI = 'สวัสดีครับ'

const join = (parts: readonly string[]) => parts.join('')

describe('splitGraphemes', () => {
  it('keeps emoji sequences, skin tones, flags and combining marks as one unit', () => {
    expect(splitGraphemes(FAMILY)).toEqual([FAMILY])
    expect(splitGraphemes(THUMB_TONE)).toEqual([THUMB_TONE])
    expect(splitGraphemes(FLAG)).toEqual([FLAG])
    expect(splitGraphemes(E_ACUTE_COMBINING)).toEqual([E_ACUTE_COMBINING])
    expect(splitGraphemes(`a${E_ACUTE_COMBINING}b`)).toEqual(['a', E_ACUTE_COMBINING, 'b'])
    expect(splitGraphemes(`Hi ${FAMILY}!`)).toEqual(['H', 'i', ' ', FAMILY, '!'])
  })
  it('never splits a surrogate pair and always reassembles to the input', () => {
    for (const s of [FAMILY, THUMB_TONE, FLAG, ARABIC, ARABIC_MARKS, CJK, HANGUL, THAI, `Sale ${THUMB_TONE} ${FLAG} ${E_ACUTE_COMBINING}`, '']) {
      const parts = splitGraphemes(s)
      expect(join(parts)).toBe(s)
      for (const p of parts) {
        // No lone surrogates: every unit is well formed.
        expect(p.isWellFormed()).toBe(true)
      }
    }
  })
  it('splits CJK per character and Hangul per syllable block', () => {
    expect(splitGraphemes(CJK)).toHaveLength(CJK.length)
    expect(splitGraphemes(HANGUL)).toEqual(['한', '국', '어'])
  })
  it('keeps Arabic letters with their marks together', () => {
    const parts = splitGraphemes(ARABIC_MARKS)
    expect(join(parts)).toBe(ARABIC_MARKS)
    // The marks (fatha, shadda, ...) are never a unit of their own.
    for (const p of parts) expect(/^[ً-ٰٟ]/.test(p)).toBe(false)
  })
})

describe('splitWordUnits', () => {
  it('reassembles exactly and keeps punctuation with the word', () => {
    const units = splitWordUnits('Hello, world! 50% off.')
    expect(units.map((u) => u.text).join('')).toBe('Hello, world! 50% off.')
    const words = units.filter((u) => !u.space).map((u) => u.text)
    expect(words[0]).toBe('Hello,')
    expect(words[1]).toBe('world!')
    expect(words.at(-1)).toBe('off.')
  })
  it('splits Chinese / Japanese into several words without spaces and loses nothing', () => {
    const units = splitWordUnits(CJK)
    expect(units.map((u) => u.text).join('')).toBe(CJK)
    expect(units.filter((u) => !u.space).length).toBeGreaterThan(1)
  })
  it('splits Arabic on spaces', () => {
    const units = splitWordUnits(ARABIC)
    expect(units.filter((u) => !u.space).map((u) => u.text)).toEqual(['مرحبا', 'بالعالم'])
  })
})

describe('splitUnits', () => {
  it('character mode on Arabic falls back to words so letters keep joining', () => {
    expect(isJoiningScript(ARABIC)).toBe(true)
    expect(isJoiningScript('Hello')).toBe(false)
    const units = splitUnits(ARABIC, 'char')
    expect(units.filter((u) => !u.space).map((u) => u.text)).toEqual(['مرحبا', 'بالعالم'])
  })
  it('character mode on mixed emoji / Latin / CJK is by grapheme, spaces are not counted', () => {
    const text = `Go ${FAMILY} ${CJK.slice(0, 2)}`
    const units = splitUnits(text, 'char')
    expect(join(units.map((u) => u.text))).toBe(text)
    expect(countUnits(units)).toBe(2 + 1 + 2)
    expect(units.some((u) => u.text === FAMILY && !u.space)).toBe(true)
  })
  it('a stagger plan over emoji / Arabic / CJK lines indexes units 0..n-1 without gaps', () => {
    const lines = [`Sale ${FAMILY}`, ARABIC, CJK]
    for (const mode of ['char', 'word', 'line'] as const) {
      const plan = staggerPlan(lines, mode)
      const idx = plan.lines.flatMap((l) => l.units.filter((u) => !u.space).map((u) => u.index))
      expect(idx).toEqual(Array.from({ length: plan.count }, (_, i) => i))
      expect(plan.lines.map((l) => l.units.map((u) => u.text).join(''))).toEqual(lines)
    }
  })
})
