/**
 * Cheap, honest checks on a machine translation. They catch the failures small models really produce (the same word repeated over and over,
 * output in the wrong writing system, a sentence reduced to nothing, doubled punctuation); they cannot judge whether the meaning is right,
 * so a pair that has not been read by a person always carries a "have someone who speaks it read this" note.
 */
const SCRIPTS: Record<string, RegExp> = {
  ja: /[぀-ヿ㐀-鿿]/u, zh: /[㐀-鿿]/u, ko: /[가-힯ᄀ-ᇿ]/u, ar: /[؀-ۿ]/u, fa: /[؀-ۿ]/u, ur: /[؀-ۿ]/u,
  he: /[֐-׿]/u, hi: /[ऀ-ॿ]/u, mr: /[ऀ-ॿ]/u, ne: /[ऀ-ॿ]/u, bn: /[ঀ-৿]/u, ta: /[஀-௿]/u, te: /[ఀ-౿]/u,
  th: /[฀-๿]/u, el: /[Ͱ-Ͽ]/u, ru: /[Ѐ-ӿ]/u, uk: /[Ѐ-ӿ]/u, bg: /[Ѐ-ӿ]/u, sr: /[Ѐ-ӿĀ-ſ]/u,
}
const NON_LATIN = /[\u0370-\u03FF\u0400-\u04FF\u0590-\u06FF]|[\u0900-\u0DFF]|[\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/u

/** Pairs read by a person (or verified against known-good output) in this project. Every other pair is flagged for a human read. */
export const READ_PAIRS: ReadonlySet<string> = new Set(['en-es', 'en-fr', 'en-de', 'es-en', 'fr-en', 'de-en'])

const want_nonLatin = (to: string): boolean => to in SCRIPTS && !['sr'].includes(to)

export interface QualityResult { ok: boolean; problems: string[] }

export function checkTranslation(source: string, output: string, to: string, protectedTexts: readonly string[] = []): QualityResult {
  const problems: string[] = []
  let out = output
  for (const p of protectedTexts) out = out.split(p).join(' ')
  const tokens = out.split(/\s+/).filter(Boolean)
  // the same word 4 or more times in a row, or one word making up most of a longer output
  let run = 1
  for (let i = 1; i < tokens.length; i++) { run = tokens[i] === tokens[i - 1] ? run + 1 : 1; if (run >= 4) { problems.push('A word is repeated over and over.'); break } }
  if (to in SCRIPTS && tokens.some((t, i) => i > 0 && t.length > 2 && t === tokens[i - 1])) problems.push('A word is doubled.')
  if (tokens.length >= 8) {
    const counts = new Map<string, number>()
    for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1)
    if (Math.max(...counts.values()) / tokens.length > 0.5) problems.push('One word makes up most of the translation.')
  }
  const letters = out.replace(/[^\p{L}]/gu, '')
  const srcLetters = source.replace(/[^\p{L}]/gu, '')
  if (srcLetters.length >= 12 && letters.length < srcLetters.length * 0.2) problems.push('Most of the sentence is missing.')
  const cjk = ['ja', 'zh', 'ko', 'th'].includes(to)
  if (!cjk && srcLetters.length > 0 && letters.length > srcLetters.length * 4) problems.push('The translation is far longer than the original.')
  if (/[?!]{2,}|[?!.][=;]|\.[a-z]\.|[:;,،]{2,}|:[،,]/.test(out)) problems.push('The translation contains stray punctuation.')
  if (want_nonLatin(to)) {
    const latin = (letters.match(/\p{Script=Latin}/gu) ?? []).length
    if (letters.length && latin > letters.length * 0.25) problems.push('Too much of the translation is still in Latin letters.')
  }
  const want = SCRIPTS[to]
  if (want) {
    if (letters.length && !want.test(letters)) problems.push(`The translation is not written in the script ${to} uses.`)
    else if (to === 'ja' || to === 'zh' || to === 'ko') {
      const foreign = [...letters].filter((c) => NON_LATIN.test(c) && !want.test(c) && !(to === 'ja' && /[぀-ヿ㐀-鿿]/u.test(c))).length
      if (foreign > letters.length * 0.1) problems.push('Part of the translation is in another language.')
    } else {
      const foreign = [...letters].filter((c) => NON_LATIN.test(c) && !want.test(c)).length
      if (foreign > letters.length * 0.1) problems.push('Part of the translation is in another language.')
    }
  } else if (letters.length) {
    const foreign = [...letters].filter((c) => NON_LATIN.test(c)).length
    if (foreign > 0) problems.push('The translation contains characters from another writing system.')
  }
  return { ok: problems.length === 0, problems }
}

/** "word.." becomes "word."; a real ellipsis stays. */
export const tidyPunctuation = (text: string): string => text.replace(/([。！？])\1+/g, '$1').replace(/(?<![.!?])([.!?])\1(?![.!?])/g, '$1').replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()

export function pairNote(from: string, to: string): string | undefined {
  return READ_PAIRS.has(`${from}-${to}`) ? undefined : 'This language pair has not been read by a person in this project. Have someone who speaks it read the line before it is used.'
}
