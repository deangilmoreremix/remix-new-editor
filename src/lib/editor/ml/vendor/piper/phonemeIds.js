/**
 * Phonemes -> model ids the way the reference Piper does it: with the voice's OWN `phoneme_id_map` from its .onnx.json.
 * The vendored phonemiser prints ids from one built-in default table. Voices trained on a smaller table (130 symbols: every
 * de, fr, is, vi, uk, zh and ne voice) read those ids out of range ("Gather ... indices element out of data bounds") or,
 * worse, in range but as the wrong sound. Rules (same as piper's `phonemes_to_ids`): BOS id, then PAD after every symbol,
 * EOS id; a phoneme the voice never saw in training is skipped; one run (BOS ... EOS) per sentence.
 * Plain data in, plain data out: no model code, so it is unit-tested and shared with scripts/speech-live/piperOffline.mjs.
 */

/** One text per sentence: the phonemiser prints one result per input item, and one item = one run of the model (as in the reference Piper). */
export function splitSentences(text) {
  const t = String(text || '').trim();
  if (!t) return [];
  let parts;
  try { parts = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(t)].map((x) => x.segment.trim()); } catch { parts = t.split(/(?<=[.!?。！？…])\s+/); }
  return parts.filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/** @param {string[][]} sentences phonemes of each sentence */
export function sentencesToIds(sentences, map) {
  const ids = [], skipped = [];
  for (const ph of sentences) { const r = phonemesToIds(ph, map); ids.push(...r.ids); skipped.push(...r.skipped); }
  return { ids, skipped };
}

/** Looks one symbol up: as is, then composed (c + U+0327 -> ç), then each code point on its own. Returns the ids or null. */
function lookup(map, cluster) {
  if (map[cluster]) return map[cluster];
  const composed = cluster.normalize('NFC');
  if (map[composed]) return map[composed];
  const out = [];
  for (const ch of cluster.normalize('NFD')) { if (map[ch]) out.push(...map[ch]); }
  return out.length ? out : null;
}

/**
 * @param {string[]} phonemes  what the phonemiser printed in "phonemes"
 * @param {Record<string, number[]>} map  the voice's phoneme_id_map
 * @returns {{ ids: number[], skipped: string[] }}
 */
export function phonemesToIds(phonemes, map) {
  return symbolsToIds([...phonemes.join('')], map);
}

/**
 * Voices with `phoneme_type: "text"` (uk_UA-ukrainian_tts) were trained on letters, not phonemes: the model's symbols are the
 * lower-case decomposed characters of the text itself, so the espeak phonemiser must not be used for them.
 */
export function textToIds(text, map) {
  const ids = [], skipped = [];
  for (const sentence of splitSentences(text)) { const r = symbolsToIds([...sentence.toLowerCase().normalize('NFD')], map); ids.push(...r.ids); skipped.push(...r.skipped); }
  return { ids, skipped };
}

function symbolsToIds(chars, map) {
  const bos = map['^']?.[0], eos = map.$?.[0], pad = map._?.[0] ?? 0;
  const skipped = [];
  const ids = [];
  // walk "base letter + its combining marks" as one symbol (the phonemiser prints decomposed text)
  let sentence = [];
  const flush = () => {
    if (!sentence.length) return;
    if (bos != null) ids.push(bos, pad);
    for (const id of sentence) ids.push(id, pad);
    if (eos != null) ids.push(eos);
    sentence = [];
  };
  for (let i = 0; i < chars.length; i++) {
    let cluster = chars[i];
    while (i + 1 < chars.length && /\p{M}/u.test(chars[i + 1])) cluster += chars[++i];
    const found = lookup(map, cluster);
    if (!found) { skipped.push(cluster); continue; }
    sentence.push(...found);
  }
  flush();
  return { ids, skipped };
}
