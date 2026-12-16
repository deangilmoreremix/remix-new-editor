/**
 * eSpeak IPA -> the symbols Kokoro's tokenizer knows. Follows misaki's EspeakG2P (the text front end Kokoro was trained with): affricates are tied
 * (tʃ -> ʧ, dʒ -> ʤ) and symbols Kokoro's vocabulary lacks are mapped to near ones (r -> ɹ, x -> k, ɬ -> l, palatalisation ʲ -> j).
 * Pure and dependency free, so the worker, the app and the unit tests share it.
 */
export function toKokoroPhonemes(ipa) {
  return String(ipa)
    .replace(/_/g, '').replace(/\n+/g, ' ').replace(/\([a-z-]+\)/g, '')
    .replace(/t\u0361?ʃ/g, 'ʧ').replace(/d\u0361?ʒ/g, 'ʤ')
    .replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l')
    .replace(/\s+/g, ' ').trim();
}

const PUNCT = /([.,;:!?…。।¿¡—]+)/;
const MARKS = { '¿': '', '¡': '', '。': '.', '।': '.' };
/**
 * Text -> Kokoro phonemes with the punctuation kept (Kokoro uses it for pauses and intonation). eSpeak's IPA output drops punctuation, so the text is cut
 * at it, each piece goes through `ipaOf` (eSpeak NG), and the marks are put back after the piece they ended.
 * @param {string} text
 * @param {(piece: string) => string} ipaOf  eSpeak IPA for one punctuation-free piece
 */
export function phonemizeClauses(text, ipaOf) {
  let out = '';
  for (const part of String(text).replace(/\s+/g, ' ').trim().split(PUNCT)) {
    if (!part) continue;
    if (PUNCT.test(part)) { out += part.replace(/[¿¡。।]/g, (c) => MARKS[c]); continue; }
    const piece = part.trim();
    if (!/[\p{L}\p{N}]/u.test(piece)) continue;
    const ph = toKokoroPhonemes(ipaOf(piece));
    if (ph) out += `${out && !/\s$/.test(out) ? ' ' : ''}${ph}`;
  }
  return out.replace(/\s+([.,;:!?…])/g, '$1').replace(/\s+/g, ' ').trim();
}
