/**
 * Names the large translator must not touch. Whisper writes a spoken name with a capital letter ("Hi Sarah, welcome to Acme Dental"), so a capitalised word
 * (or a run of them) inside a sentence is treated as a name or brand and passed to the translator's token protection, which swaps it for a placeholder and
 * checks it came back. A sentence's first word is not taken (any word is capitalised there), and neither are weekdays and months, which should be translated.
 * Links and prices are found by the protection itself.
 */
const COMMON = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'i', 'ok', 'okay'])

export function properNouns(text: string): string[] {
  const out: string[] = []
  const re = /[\p{L}][\p{L}\p{N}'’-]*/gu
  let run: string[] = []
  let runEnd = -1
  const flush = () => { if (run.length) out.push(run.join(' ')); run = [] }
  for (const m of text.matchAll(re)) {
    const w = m[0]; const at = m.index ?? 0
    const before = text.slice(0, at).replace(/[\s"'“‘(\[]+$/u, '')
    const sentenceStart = before === '' || /[.!?…。！？]$/u.test(before)
    const domainPart = /^\.[\p{L}]/u.test(text.slice(at + w.length)) || /[\p{L}\p{N}]\.$/u.test(before)
    const isCap = /^\p{Lu}/u.test(w) && !COMMON.has(w.toLowerCase()) && !domainPart && !(sentenceStart && run.length === 0)
    if (isCap && (run.length === 0 || /^[ ]+$/.test(text.slice(runEnd, at)))) { run.push(w); runEnd = at + w.length } else { flush(); if (isCap) { run = [w]; runEnd = at + w.length } }
  }
  flush()
  return [...new Set(out)]
}
