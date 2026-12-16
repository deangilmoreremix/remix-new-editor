/**
 * Japanese text front end for Kokoro-82M v1.0 (the jf_* / jm_* voices): turns Japanese text into the phoneme string the model was trained on.
 *
 * JavaScript port of the Japanese G2P of misaki 0.7.x (hexgrad/misaki, Apache-2.0: ja.py + num2kana.py), which is Python only (it calls
 * MeCab through fugashi). The kana-to-phoneme rules, digraph handling, moraic nasal, sokuon, long vowel, punctuation and number reading are a
 * line-for-line port. The morphological analyser is injected: the app uses kuromoji (Apache-2.0, IPADIC) loaded lazily by kokoroJaZhLoader.js,
 * which supplies each word's pronunciation in katakana the way MeCab/UniDic does (は read as ワ when it is the topic particle, 東京 as トーキョー).
 *
 * Pure functions, no browser or Node APIs, so it runs in the worker, in Node and in unit tests.
 */
import { HEPBURN, KATAKANA_EXT } from './kokoroJaTable.js';

// ---- numbers (misaki num2kana.py, hiragana table) ----
const H = { '.': 'てん', 0: 'ゼロ', 1: 'いち', 2: 'に', 3: 'さん', 4: 'よん', 5: 'ご', 6: 'ろく', 7: 'なな', 8: 'はち', 9: 'きゅう', 10: 'じゅう', 100: 'ひゃく', 1000: 'せん', 10000: 'まん', 100000000: 'おく', 300: 'さんびゃく', 600: 'ろっぴゃく', 800: 'はっぴゃく', 3000: 'さんぜん', 8000: 'はっせん', '01000': 'いっせん' };
const len2 = (s) => {
  if (s[0] === '0') return H[s[1]];
  if (s === '10') return H[10];
  if (s[0] === '1') return H[10] + H[s[1]];
  if (s[1] === '0') return H[s[0]] + H[10];
  return H[s[0]] + H[10] + H[s[1]];
};
const len3 = (s) => {
  let out = '';
  if (s[0] === '1') out = H[100];
  else if (s[0] === '3') out = H[300];
  else if (s[0] === '6') out = H[600];
  else if (s[0] === '8') out = H[800];
  else out = H[s[0]] + H[100];
  if (!(s.slice(1) === '00')) out += s[1] === '0' ? H[s[2]] : len2(s.slice(1));
  return out;
};
const len4 = (sIn, standalone) => {
  let s = sIn;
  if (s === '0000') return '';
  while (s[0] === '0') s = s.slice(1);
  if (s.length === 1) return H[s];
  if (s.length === 2) return len2(s);
  if (s.length === 3) return len3(s);
  let out = '';
  if (s[0] === '1' && standalone) out = H[1000];
  else if (s[0] === '1') out = H['01000'];
  else if (s[0] === '3') out = H[3000];
  else if (s[0] === '8') out = H[8000];
  else out = H[s[0]] + H[1000];
  if (!(s.slice(1) === '000')) out += s[1] === '0' ? len2(s.slice(2)) : len3(s.slice(1));
  return out;
};
const lenX = (s) => {
  const head = s.slice(0, -4);
  let out = '';
  if (head.length === 1) out = H[head] + H[10000];
  else if (head.length === 2) out = len2(head) + H[10000];
  else if (head.length === 3) out = len3(head) + H[10000];
  else if (head.length === 4) out = len4(head, false) + H[10000];
  else {
    out = H[s[0]] + H[100000000] + len4(s.slice(1, 5), false);
    if (s.slice(1, 5) !== '0000') out += H[10000];
  }
  return out + len4(s.slice(-4), false);
};
/** "2024" -> "にせんにじゅうよん" (misaki num2kana.Convert, hiragana). More than 9 digits are read digit by digit. */
export function numberToKana(digits) {
  const s = String(digits).replace(/,/g, '').replace(/^0+(?=\d)/, '');
  if (s.length > 9) return [...s].map((d) => H[d]).join('');
  if (s.length === 1) return H[s];
  if (s.length === 2) return len2(s);
  if (s.length === 3) return len3(s);
  if (s.length === 4) return len4(s, true);
  return lenX(s);
}

// ---- kana to phonemes (misaki ja.py) ----
const SUTEGANA = new Set([...'ゃゅょぁぃぅぇぉ']);
const ODORI = new Set([...'〃々ゝゞヽ']);
const TABLE = HEPBURN;
const kata2hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const addDakuten = (k) => { const i = 'かきくけこさしすせそたちつてとはひふへほ'.indexOf(k); return i < 0 ? null : 'がぎぐげござじずぜぞだぢづでどばびぶべぼ'[i]; };

function single(pk, kk, nk) {
  if (ODORI.has(kk)) {
    if ('ゝヽ'.includes(kk)) return pk || '';
    if ('ゞヾ'.includes(kk)) { if (!pk) return ''; const v = addDakuten(pk); return v ? TABLE[v] : ''; }
    return '';
  }
  if (pk && (pk + kk) in TABLE) return TABLE[pk + kk];
  if (nk && (kk + nk) in TABLE) return '';
  if (nk && SUTEGANA.has(nk)) { if (kk === 'っ') return ''; return TABLE[kk].slice(0, -1) + TABLE[nk]; }
  if (SUTEGANA.has(kk)) return '';
  if (kk === 'ー') return 'ː';
  if (kk === 'っ') return 'ʔ';
  if (kk === 'ん') {
    const t = TABLE[nk];
    if (t) {
      if ('mpb'.includes(t[0])) return 'm';
      if ('kɡ'.includes(t[0])) return 'ŋ';
      if (['ɲ', 'ʨ', 'ʥ'].some((p) => t.startsWith(p))) return 'ɲ';
      if ('ntdɾz'.includes(t[0])) return 'n';
    }
    return 'ɴ';
  }
  return TABLE[kk] ?? '';
}

function romajiWord(w) {
  const { surface, hira, charType } = w;
  if ([...surface].every((c) => c.charCodeAt(0) < 128)) return surface;
  if (charType === 3) return [...surface].map((c) => TABLE[c] ?? c).join('');
  if (charType !== 6) return '';
  let out = '';
  const k = [...hira];
  for (let i = 0; i < k.length; i++) out += single(k[i - 1], k[i], k[i + 1]);
  return out;
}

const KANA_RE = /[ぁ-ゟ゠-ヿ]/;
const KANJI_RE = /[一-鿿々]/;
const SYMBOL_RE = /^[\p{P}\p{S}]+$/u;

// Capital-letter words (ABC, USB) are spelled with Japanese letter names so they are heard as letters; other Latin words pass through untouched, as in misaki.
const LETTER = { A: 'エー', B: 'ビー', C: 'シー', D: 'ディー', E: 'イー', F: 'エフ', G: 'ジー', H: 'エイチ', I: 'アイ', J: 'ジェー', K: 'ケー', L: 'エル', M: 'エム', N: 'エヌ', O: 'オー', P: 'ピー', Q: 'キュー', R: 'アール', S: 'エス', T: 'ティー', U: 'ユー', V: 'ブイ', W: 'ダブリュー', X: 'エックス', Y: 'ワイ', Z: 'ゼット' };
export const spellAcronyms = (t) => String(t).replace(/\b[A-Z]{2,}\b/g, (w) => [...w].map((c) => LETTER[c]).join(''));

/** Normalise like misaki: wave dash ranges, katakana extensions, NFKC (full-width Latin to half-width, half-width kana to full-width). Digits stay. */
export function normalizeJa(text) {
  let t = String(text).replace(/[〜～](?=\d)/g, 'から');
  for (const [k, v] of Object.entries(KATAKANA_EXT)) t = t.split(k).join(v);
  return spellAcronyms(t.normalize('NFKC'));
}

// ---- counters after a number: IPADIC reads 6時 as ろくとき; MeCab/UniDic (misaki) reads it ろくじ. A small table keeps the common ones right. ----
const SOKUON = { いち: 'いっ', ろく: 'ろっ', はち: 'はっ', じゅう: 'じゅっ', ひゃく: 'ひゃっ' };
const geminate = (kana) => kana.replace(/(いち|ろく|はち|じゅう|ひゃく)$/, (m) => SOKUON[m]);
const ones = (n) => n % 10;
const DAYS = { 1: 'ついたち', 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' };
/** (digits, counter char) -> the number and counter in kana, or null when the counter is not special-cased. */
function countedKana(digits, counter) {
  const n = Number(digits), base = numberToKana(digits), k = ones(n);
  const yon = n === 4 ? 'よ' : null;
  switch (counter) {
    case '時': return (n === 4 ? 'よ' : n === 7 ? 'しち' : n === 9 ? 'く' : base) + 'じ';
    case '月': return n >= 1 && n <= 12 ? ({ 4: 'し', 7: 'しち', 9: 'く' }[n] || base) + 'がつ' : null;
    case '日': return DAYS[n] || `${base}にち`;
    case '年': return `${yon || base}ねん`;
    case '人': return n === 1 ? 'ひとり' : n === 2 ? 'ふたり' : `${yon || base}にん`;
    case '円': return `${yon || base}えん`;
    case '歳': case '才': return n === 20 ? 'はたち' : `${[1, 6, 8, 10].includes(k) && n % 100 === k ? geminate(base) : base}さい`;
    case '分': return `${[1, 6, 8, 0].includes(k) ? geminate(base) : base}${[1, 3, 4, 6, 8, 0].includes(k) ? 'ぷん' : 'ふん'}`;
    case '本': return `${[1, 6, 8, 0].includes(k) ? geminate(base) : base}${[1, 6, 8, 0].includes(k) ? 'ぽん' : k === 3 ? 'ぼん' : 'ほん'}`;
    case '回': return `${[1, 6, 8, 0].includes(k) ? geminate(base) : base}かい`;
    case '個': return `${[1, 6, 8, 0].includes(k) ? geminate(base) : base}こ`;
    case '階': return `${[1, 6, 8, 0].includes(k) ? geminate(base) : base}${k === 3 ? 'がい' : 'かい'}`;
    case '割': return `${base}わり`;
    case '秒': return `${base}びょう`;
    default: return null;
  }
}

// ---- kuromoji (IPADIC) adapter ----
// IPADIC writes long vowels as ー only inside nouns (トーキョー); MeCab/UniDic, which misaki was built on, also does it for particles, adjectives,
// auxiliaries and verbs (いい -> イー, ましょう -> マショー, 響い -> ヒビー), and keeps the plain う of a verb dictionary form (思う -> オモウ).
const O_ROW = 'オコゴソゾトドノホボポモヨョロヲ';
const E_ROW = 'エケゲセゼテデネヘベペメレ';
const U_ROW = 'ウクグスズツヅヌフブプムユュルヴ';
const star = (x) => (x && x !== '*' ? x : '');
function lengthen(pron, pos, isVerbEnd) {
  const o = `([${O_ROW}])`;
  const p = pron.replace(new RegExp(`${o}オ`, 'g'), '$1ー').replace(new RegExp(`([${E_ROW}])イ`, 'g'), '$1ー').replace(/イイ/g, 'イー').replace(new RegExp(`([${U_ROW}])ウ`, 'g'), '$1ー');
  return p.replace(new RegExp(`${o}ウ${pos === '動詞' && isVerbEnd ? '(?!$)' : ''}`, 'g'), '$1ー');
}
const toKata = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
// A number read out in kana is cut after each place unit (さんぜん|きゅうひゃく|...) so the pauses sit where a reader would put them.
const numberTokens = (kana) => kana.split(/(?<=せん|ぜん|ひゃく|びゃく|ぴゃく|まん|おく)/).filter(Boolean).map((k) => ({ surface: k, pron: lengthen(toKata(k), '名詞', false), known: true }));
/** kuromoji tokens (surface_form, pronunciation, reading, pos, word_type) -> tokens for jaToPhonemes */
export function fromKuromoji(tokens) {
  const out = [];
  tokens.forEach((k, i) => {
    let pron = star(k.pronunciation) || star(k.reading);
    const surface = k.surface_form;
    if (pron) {
      const prev = out[out.length - 1];
      // volitional う / よう after an o-row syllable (行こ+う, 食べよ+う) is a long vowel
      if (k.pos === '助動詞' && pron === 'ウ' && prev && new RegExp(`[${O_ROW}]$`).test(prev.pron || '')) pron = 'ー';
      else pron = lengthen(pron, k.pos, true);
    }
    out.push({ surface, pron, known: k.word_type === 'KNOWN' });
  });
  return out;
}

/**
 * @param {string} text
 * @param {(text: string) => Array<{ surface: string, pron?: string, known: boolean }>} tokenize  morphological analysis (kuromoji adapter)
 * @param {Set<string>} [jaWords]  misaki's word list: neighbouring tokens that form a listed word are joined into one (no space between them)
 */
export function jaToPhonemes(text, tokenize, jaWords) {
  if (!text) return '';
  const raw = [];
  const parts = normalizeJa(text).match(/\d+|\D+/g) || [];
  for (let i = 0; i < parts.length; i++) {
    if (!/^\d/.test(parts[i])) { raw.push(...tokenize(parts[i])); continue; }
    const counter = parts[i + 1] ? [...parts[i + 1]][0] : '';
    const counted = counter && parts[i].length <= 4 ? countedKana(parts[i], counter) : null;
    if (counted) { raw.push(...numberTokens(counted)); parts[i + 1] = parts[i + 1].slice(counter.length); } else raw.push(...numberTokens(numberToKana(parts[i])));
  }
  let words = raw.filter((t) => t.surface).map((t) => ({
    surface: t.surface,
    hira: kata2hira(t.pron || t.surface),
    charType: t.known || KANA_RE.test(t.surface[0]) ? 6 : (SYMBOL_RE.test(t.surface) ? 3 : (KANJI_RE.test(t.surface[0]) ? 2 : 0)),
  }));
  if (jaWords) {
    const groups = [];
    let i = 0;
    while (i < words.length) {
      let z = i + 1;
      while (z < words.length && words[z].charType === words[i].charType) z++;
      let j = null;
      for (let jj = z; jj > i; jj--) if (jaWords.has(words.slice(i, jj).map((w) => w.surface).join(''))) { j = jj; break; }
      if (j === null) { groups.push([words[i]]); i += 1; } else { groups.push(words.slice(i, j)); i = j; }
    }
    words = groups.map((g) => ({ surface: g.map((w) => w.surface).join(''), hira: g.map((w) => w.hira).join(''), charType: g[0].charType }));
  }
  const out = [];
  for (const word of words) {
    const roma = romajiWord(word);
    const tok = { surface: roma, space: false };
    const po = out[out.length - 1];
    if ('「『«'.includes(word.surface) || roma === '(' || roma === '[') { if (po) po.space = true; } else if ('」』»'.includes(word.surface) || [']', ')', '.', ',', '?', '!', ':'].includes(roma)) { if (po) po.space = false; tok.space = true; } else if (roma === ' ') tok.space = false;
    else tok.space = true;
    out.push(tok);
  }
  for (const tok of out) tok.surface = tok.surface.replace(/っ/g, '');
  let ps = out.map((t) => t.surface + (t.space ? ' ' : '')).join('').trim().replace(/\s+/g, ' ').replace(/\(/g, '«').replace(/\)/g, '»');
  ps = ps.replace(/(?<![!",.:;?»—…”]) (?=ʔ)|(?<=ʔ) (?!["«“])/g, '');
  return ps;
}

/** Kokoro reads at most 510 phoneme tokens at once. Text is cut at sentence ends (then commas, then spaces) and the pieces packed to stay under `max`. */
export function phonemeChunks(text, toPhonemes, max = 400) {
  const sentences = String(text).replace(/\s+/g, ' ').trim().match(/[^。！？!?.…\n]+[。！？!?.…]*/g) || [];
  const out = [];
  let cur = '';
  const push = (ph) => { if (!ph) return; if (cur && (cur + ' ' + ph).length > max) { out.push(cur); cur = ph; } else cur = cur ? `${cur} ${ph}` : ph; };
  const piece = (t) => {
    const ph = toPhonemes(t).trim();
    if (ph.length <= max || t.length < 2) { push(ph); return; }
    const parts = t.split(/(?<=[、，,;；:：])/);
    if (parts.length > 1) { parts.forEach(piece); return; }
    const mid = Math.floor(t.length / 2); piece(t.slice(0, mid)); piece(t.slice(mid));
  };
  sentences.forEach((x) => piece(x.trim()));
  if (cur) out.push(cur);
  return out;
}
