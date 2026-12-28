/**
 * Compares what an independent speech recogniser (Whisper) HEARD in the finished audio with the line that was meant to be spoken
 * (the script after every {{token}} was filled in for the recipient). Pure: the caller hands in the two texts; nothing is downloaded or
 * run here (the recogniser is run by `listenCheck.ts`, after the person agreed to the model download).
 *
 * A recogniser is itself fallible, especially on brand names and web addresses. So the verdicts are cautious:
 *  - the words are matched with a small tolerance (one letter off in a long word is the same word);
 *  - when the recogniser agrees with the script on less than `UNCERTAIN_BELOW` of the words, nothing is called "passed": every row says
 *    "uncertain" and asks for a listen;
 *  - a name, business, price, web address or call to action that was not heard is a warning with a fix, never a hard error.
 */
// @ts-expect-error plain JS language guesser (writing system, then common small words)
import { guessLanguage } from '../../../../../../lib/captionStudio/language.js'
import type { QaAction, QaCheck } from './speechQa'

/** Share of the script's words the recogniser must also have heard for its verdicts to be trusted. */
export const UNCERTAIN_BELOW = 0.6
const TOO_FEW_WORDS = 3

export interface ExpectedSpoken {
  name?: string
  business?: string
  price?: string
  url?: string
  cta?: string
  offer?: string
  product?: string
  service?: string
}

export interface HeardInput {
  /** The line as meant to be spoken, after personalization. */
  script: string
  /** What the recogniser wrote down. */
  heard: string
  /** ISO code of the language the line is meant to be in. */
  language?: string
  expected?: ExpectedSpoken
  /** Prefix for the check ids and the label ("Voiceover 2: ..."), so several lines can be listed together. */
  label?: string
  idSuffix?: string
  /** Target of the "speak again" action. */
  target?: string
}

export interface WordDiff { missing: string[]; extra: string[]; repeated: string[]; matched: number; scriptWords: number; heardWords: number; agreement: number }

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
/** English words for 0..999999 ("fifty", "one hundred twenty five"); used so "$50" and "fifty dollars" are the same thing when spoken. */
export function numberWords(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n >= 1e6) return String(n)
  if (n < 20) return ONES[n]
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '')
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberWords(n % 100)}` : ''}`
  return `${numberWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberWords(n % 1000)}` : ''}`
}

/** The text as it would be read aloud, for comparing with a transcript: symbols and digits written out, case and punctuation dropped. */
export function spokenForm(s: string, language = 'en'): string {
  let t = s.normalize('NFKC')
  t = t.replace(/\bhttps?:\/\//gi, ' ').replace(/\bwww\./gi, ' ')
  t = t.replace(/\$\s?(\d[\d,]*(?:\.\d+)?)/g, '$1 dollars').replace(/€\s?(\d[\d,]*)/g, '$1 euros').replace(/£\s?(\d[\d,]*)/g, '$1 pounds').replace(/(\d)\s?%/g, '$1 percent')
  t = t.replace(/@/g, ' at ').replace(/(\w)\.(com|net|org|io|co|app|ai|us|uk)\b/gi, '$1 dot $2').replace(/\//g, ' slash ')
  if (language === 'en') t = t.replace(/\d[\d,]*(?:\.\d+)?/g, (m) => { const n = Number(m.replace(/,/g, '')); return Number.isInteger(n) ? ` ${numberWords(n)} ` : m })
  return t.toLowerCase().replace(/[\p{M}]+/gu, '').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim()
}
const tokens = (s: string, language?: string) => spokenForm(s, language).split(' ').filter(Boolean)
const squash = (s: string) => spokenForm(s).replace(/\s+/g, '')

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i
    for (let j = 1; j <= b.length; j++) { const cur = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur }
  }
  return row[b.length]
}
/** Same word, allowing one wrong letter in a word of five or more letters (the recogniser's usual slip). */
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && lev(a, b, 1) <= 1)

/** "acme dental" heard for "acmedental" (or the other way round): joins the split words so the same name is not counted as three differences. */
function glue(x: string[], y: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < x.length; i++) {
    let joined = false
    if (!y.some((w) => sameWord(w, x[i]))) {
      for (const n of [3, 2]) {
        const cat = x.slice(i, i + n).join('')
        if (x.length >= i + n && y.some((w) => w.length >= 5 && sameWord(w, cat))) { out.push(y.find((w) => sameWord(w, cat)) as string); i += n - 1; joined = true; break }
      }
    }
    if (!joined) out.push(x[i])
  }
  return out
}

/** Word-by-word comparison (longest common subsequence, so a skipped or added word does not shift everything after it). */
export function diffWords(script: string, heard: string, language?: string): WordDiff {
  const a0 = tokens(script, language), b0 = tokens(heard, language)
  const a = glue(a0, b0), b = glue(b0, a0)
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = sameWord(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const missing: string[] = [], extra: string[] = []
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (sameWord(a[i], b[j])) { i++; j++ } else if (dp[i + 1][j] >= dp[i][j + 1]) missing.push(a[i++])
    else extra.push(b[j++])
  }
  while (i < a.length) missing.push(a[i++])
  while (j < b.length) extra.push(b[j++])
  // a word the recogniser heard twice in a row where the script has it once
  const repeated: string[] = []
  for (let k = 1; k < b.length; k++) if (b[k] === b[k - 1] && b[k].length > 1) { const inScript = a.some((w, x) => w === b[k] && a[x + 1] === b[k]); if (!inScript) repeated.push(b[k]) }
  const matched = dp[0][0]
  return { missing, extra, repeated: [...new Set(repeated)], matched, scriptWords: a.length, heardWords: b.length, agreement: a.length ? matched / a.length : 1 }
}

/** Is `value` among the words heard? Numbers match as digits or as words; a web address matches with its dots spoken or not. */
export function wasHeard(value: string, heard: string, language = 'en'): boolean {
  const want = spokenForm(value, language), got = spokenForm(heard, language)
  if (!want) return true
  if (got.includes(want)) return true
  // letters run together ("acmedental dot com" heard as "acme dental dot com")
  if (squash(heard).includes(squash(value))) return true
  const wt = want.split(' ')
  const gt = got.split(' ')
  // every word of the value heard in order within a window not much longer than the value (one extra word allowed, a misspelt long word allowed)
  for (let s = 0; s + wt.length <= gt.length + 1; s++) {
    let k = 0, g = s
    while (k < wt.length && g < gt.length && g - s <= wt.length + 1) { if (sameWord(wt[k], gt[g])) { k++; g++ } else g++ }
    if (k === wt.length) return true
  }
  return false
}

/** A price and a web address written in the line itself: they must be spoken as written whether or not the project names them. */
export function valuesInScript(script: string): ExpectedSpoken {
  const out: ExpectedSpoken = {}
  const price = /[$€£]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:dollars|euros|pounds|percent|%)/i.exec(script)?.[0]
  if (price) out.price = price.trim()
  const url = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|app|ai|us|uk|biz|info|dev)\b(?:\/[^\s,;]*)?/i.exec(script)?.[0]
  if (url) out.url = url.replace(/^https?:\/\//i, '').replace(/[.,;:!?]+$/, '')
  return out
}

const LABELS: Record<keyof ExpectedSpoken, string> = { name: 'name', business: 'business name', price: 'price', url: 'web address', cta: 'call to action', offer: 'offer', product: 'product', service: 'service' }
const speakAgain = (target?: string): QaAction => ({ kind: 'regenerate', op: 'speakAgain', label: 'Open Smart Speech', ...(target ? { target } : {}) })

/**
 * The checks that follow from a transcript. Ids start with `heard-` or `say-`; the label is prefixed with `i.label` when given.
 */
export function heardChecks(i: HeardInput): QaCheck[] {
  const out: QaCheck[] = []
  const lab = (s: string) => (i.label ? `${i.label}: ${s}` : s)
  const id = (s: string) => (i.idSuffix ? `${s}-${i.idSuffix}` : s)
  const lang = i.language ?? 'en'
  const d = diffWords(i.script, i.heard, lang)
  const pct = Math.round(d.agreement * 100)
  const tooShort = d.heardWords < TOO_FEW_WORDS || d.scriptWords < TOO_FEW_WORDS
  const uncertain = d.agreement < UNCERTAIN_BELOW || tooShort

  if (d.heardWords === 0) {
    out.push({ id: id('heard-agree'), label: lab('Heard by an independent listener'), status: 'fail', detail: 'The recogniser heard no words in the audio, so no spoken word could be confirmed.', fix: 'Speak the line again or pick another voice.', action: speakAgain(i.target) })
    return out
  }
  out.push(uncertain
    ? { id: id('heard-agree'), label: lab('Heard by an independent listener'), status: 'review', detail: `Uncertain: the recogniser matched ${pct}% of the words${tooShort ? ' (too few words to be sure)' : ''}. It can be wrong, so a pass is not claimed; listen to the line.`, fix: 'Listen to the line; speak it again if it is wrong.', action: speakAgain(i.target) }
    : { id: id('heard-agree'), label: lab('Heard by an independent listener'), status: 'pass', detail: `The recogniser matched ${pct}% of the words in the script (${d.matched} of ${d.scriptWords}).` })

  // missing, repeated, unexpected words (only judged when the recogniser was reliable on the rest of the line)
  const list = (w: string[]) => `"${w.slice(0, 6).join(' ')}${w.length > 6 ? ' …' : ''}"`
  if (!uncertain) {
    out.push(d.missing.length ? { id: id('heard-missing'), label: lab('No words missing'), status: d.missing.length > 2 ? 'warn' : 'review', detail: `${d.missing.length} word${d.missing.length === 1 ? '' : 's'} in the script were not heard: ${list(d.missing)}.`, fix: 'Listen to the line; speak it again if words are skipped.', action: speakAgain(i.target) } : { id: id('heard-missing'), label: lab('No words missing'), status: 'pass', detail: 'Every word of the script was heard.' })
    out.push(d.repeated.length ? { id: id('heard-repeat'), label: lab('No repeated words'), status: 'warn', detail: `Heard twice in a row: ${list(d.repeated)}.`, fix: 'Speak the line again.', action: speakAgain(i.target) } : { id: id('heard-repeat'), label: lab('No repeated words'), status: 'pass', detail: 'No word was heard twice in a row.' })
    out.push(d.extra.length > 1 ? { id: id('heard-extra'), label: lab('No unexpected words'), status: 'warn', detail: `Words that are not in the script were heard: ${list(d.extra)}.`, fix: 'Listen to the line; speak it again if the voice added or changed words.', action: speakAgain(i.target) } : { id: id('heard-extra'), label: lab('No unexpected words'), status: 'pass', detail: d.extra.length ? `One extra word (${list(d.extra)}), within what the recogniser mishears.` : 'Nothing was heard that is not in the script.' })
  }

  // wrong spoken name / business / price / URL / CTA
  for (const [key, value] of Object.entries({ ...valuesInScript(i.script), ...(i.expected ?? {}) }) as Array<[keyof ExpectedSpoken, string | undefined]>) {
    if (!value?.trim()) continue
    const inScript = wasHeard(value, i.script, lang)
    const name = LABELS[key] ?? key
    if (!inScript) { out.push({ id: id(`say-${key}`), label: lab(`Says the ${name}`), status: 'fail', detail: `"${value}" is not in the spoken line, so it cannot be heard.`, fix: 'Add it to the line.', action: speakAgain(i.target) }); continue }
    if (wasHeard(value, i.heard, lang)) out.push({ id: id(`say-${key}`), label: lab(`Says the ${name}`), status: uncertain ? 'review' : 'pass', detail: uncertain ? `Uncertain: "${value}" was heard, but the recogniser matched only ${pct}% of the line.` : `"${value}" was heard in the audio.`, ...(key === 'name' || key === 'business' ? { fix: 'A person should still listen to confirm how it is pronounced.' } : {}) })
    else out.push({ id: id(`say-${key}`), label: lab(`Says the ${name}`), status: uncertain ? 'review' : 'warn', detail: `${uncertain ? 'Uncertain: ' : ''}the recogniser did not hear "${value}" (it heard "${i.heard.slice(0, 90)}${i.heard.length > 90 ? '…' : ''}"). ${key === 'name' || key === 'business' || key === 'url' ? 'Names and web addresses are often misheard, so listen before deciding.' : 'Listen to the line.'}`, fix: key === 'name' || key === 'business' ? 'Listen to the line; add a pronunciation if it is wrong.' : 'Listen to the line; speak it again if it is wrong.', action: speakAgain(i.target) })
  }

  // wrong language
  const want = i.language
  const got = guessLanguage(i.heard) as string
  if (want && got) out.push(got === want.split('-')[0] ? { id: id('heard-language'), label: lab('Spoken in the right language'), status: uncertain ? 'review' : 'pass', detail: uncertain ? `Uncertain: the words heard look like ${got}, but only ${pct}% matched the script.` : `The words heard look like ${want}.` } : { id: id('heard-language'), label: lab('Spoken in the right language'), status: 'warn', detail: `The line is meant to be in ${want} but the words heard look like ${got}.`, fix: 'Pick a voice for this language and speak the line again.', action: speakAgain(i.target) })
  else if (want) out.push({ id: id('heard-language'), label: lab('Spoken in the right language'), status: 'not-checked', detail: 'There were too few words to tell which language was spoken.' })
  return out
}

/** Only the values that the spoken line itself contains: a business name in the headline is not required to be spoken. */
export function expectedInScript(script: string, e: ExpectedSpoken): ExpectedSpoken {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const out: ExpectedSpoken = {}
  for (const [k, v] of Object.entries(e) as Array<[keyof ExpectedSpoken, string]>) if (v && norm(script).includes(norm(v))) out[k] = v
  return out
}
