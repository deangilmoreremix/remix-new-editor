/**
 * Is this translation fit to ship? A pure check of the model's output for the failures seen in practice (Arabic, Chinese and Japanese came back
 * repeated, garbled or half in the wrong language): empty output, the source handed back untranslated, a phrase repeating in a loop, text in the
 * wrong writing system, and Latin text left inside a non-Latin translation. Names and contact details are kept out of the translator as `[n]`
 * placeholders, so they never count as leftover Latin.
 *
 * It judges the writing system and the shape of the text, not the meaning: it cannot tell a fluent translation from a wrong but fluent one, so a
 * passing result still goes to the person for review.
 */

export type QualityProblemCode = 'empty' | 'untranslated' | 'repetition' | 'wrong-script' | 'mixed-language' | 'length'
export interface QualityProblem { code: QualityProblemCode; message: string }
export interface QualityReport { ok: boolean; problems: QualityProblem[] }

type Script = 'latin' | 'arabic' | 'han' | 'kana' | 'hangul' | 'cyrillic' | 'hebrew' | 'devanagari' | 'thai' | 'greek'
const RANGES: Record<Script, RegExp> = {
  latin: /[A-Za-z\u00C0-\u024F]/g,
  arabic: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFE]/g,
  han: /[\u3400-\u4DBF\u4E00-\u9FFF]/g,
  kana: /[\u3040-\u30FF\u31F0-\u31FF]/g,
  hangul: /[\uAC00-\uD7AF\u1100-\u11FF]/g,
  cyrillic: /[\u0400-\u04FF]/g,
  hebrew: /[\u0590-\u05FF]/g,
  devanagari: /[\u0900-\u097F]/g,
  thai: /[\u0E00-\u0E7F]/g,
  greek: /[\u0370-\u03FF]/g,
}
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length

/** The writing systems a language is expected to use (any one of them counts). Languages not listed are treated as Latin-script. */
const SCRIPTS: Record<string, Script[]> = {
  ar: ['arabic'], fa: ['arabic'], ur: ['arabic'], he: ['hebrew'], ru: ['cyrillic'], uk: ['cyrillic'], bg: ['cyrillic'], el: ['greek'],
  hi: ['devanagari'], th: ['thai'], ko: ['hangul'], ja: ['kana', 'han'], zh: ['han'],
}
const baseLang = (code: string) => String(code || '').toLowerCase().split('-')[0]
export const expectedScripts = (code: string): Script[] => SCRIPTS[baseLang(code)] ?? ['latin']

/** A word or short phrase repeated back to back several times, the signature of a looping decoder. */
function hasLoop(text: string): boolean {
  const words = text.replace(/[\s[\]]+/g, ' ').trim().split(' ').filter(Boolean)
  for (let n = 1; n <= 4; n++) {
    let run = 1
    for (let i = n; i + n <= words.length; i++) {
      const same = words.slice(i, i + n).join(' ') === words.slice(i - n, i).join(' ')
      run = same ? run + 1 : 1
      if (run >= (n === 1 ? 4 : 3)) return true
    }
  }
  // Unspaced scripts (Chinese, Japanese): the same few characters over and over.
  return /(.{2,6})\1{3,}/u.test(text.replace(/\s+/g, ''))
}

export function checkTranslation(source: string, output: string, to: string): QualityReport {
  const problems: QualityProblem[] = []
  const add = (code: QualityProblemCode, message: string) => problems.push({ code, message })
  // Placeholders stand for names kept out of the translator: not language.
  const clean = String(output ?? '').replace(/\[\d+\]/g, ' ').trim()
  const src = String(source ?? '').replace(/\[\d+\]/g, ' ').trim()
  if (!clean) {
    if (src) add('empty', 'The translation came back empty.')
    return { ok: problems.length === 0, problems }
  }
  const expected = expectedScripts(to)
  const letters = Object.values(RANGES).reduce((n, re) => n + count(clean, re), 0)
  if (letters === 0) {
    add('wrong-script', 'The translation has no letters.')
    return { ok: false, problems }
  }
  const inExpected = expected.reduce((n, s) => n + count(clean, RANGES[s]), 0)
  const latin = count(clean, RANGES.latin)

  if (expected[0] !== 'latin') {
    if (inExpected / letters < 0.5) add('wrong-script', `Most of the translation is not in the ${expected.join('/')} writing system the language uses.`)
    else if (latin / letters > 0.25) add('mixed-language', 'Part of the translation was left in the original language.')
  } else {
    const other = letters - latin
    if (other / letters > 0.3) add('wrong-script', 'The translation is mostly in another writing system.')
  }
  const sameLang = baseLang(to) === 'en' || /^[a-z]{2}$/.test(baseLang(to)) // Latin pairs: handing the source back is the failure
  if (sameLang && src.length > 12 && clean.toLowerCase() === src.toLowerCase()) add('untranslated', 'The translation is identical to the original text.')
  if (hasLoop(clean)) add('repetition', 'A word or phrase repeats over and over: the translator looped.')
  const ratio = clean.length / Math.max(1, src.length)
  const cjk = ['zh', 'ja', 'ko'].includes(baseLang(to))
  const [lo, hi] = cjk ? [0.12, 3] : [0.3, 4]
  if (src.length >= 20 && (ratio < lo || ratio > hi)) add('length', `The translation is ${ratio < lo ? 'far shorter' : 'far longer'} than the original, so text was probably dropped or invented.`)
  return { ok: problems.length === 0, problems }
}
