/**
 * Mandarin text front end for Kokoro-82M v1.0 (the zf_* / zm_* voices): turns Chinese text into the phoneme string the model was trained on.
 *
 * This is a JavaScript port of the Mandarin G2P of misaki 0.7.x (hexgrad/misaki, Apache-2.0: zh.py + transcription.py), which is Python only
 * (pypinyin + jieba + cn2an). The pinyin table, initials/finals mapping and tone marks are a line-for-line port, so the output can be checked
 * against the Python original (see tests/ in __tests__/kokoroZhFrontend.test.js). The word splitter and the pinyin lookup are injected:
 * the app uses jieba-wasm (MIT) and pinyin-pro (MIT), loaded lazily by kokoroJaZhLoader.js.
 *
 * Pure functions, no browser or Node APIs, so it runs in the worker, in Node and in unit tests.
 */

const INITIAL_MAPPING = {
  b: 'p', c: 'ʦʰ', ch: 'ꭧʰ', d: 't', f: 'f', g: 'k', h: 'x', j: 'ʨ', k: 'kʰ', l: 'l', m: 'm', n: 'n', p: 'pʰ', q: 'ʨʰ', r: 'ɻ',
  s: 's', sh: 'ʂ', t: 'tʰ', x: 'ɕ', z: 'ʦ', zh: 'ꭧ',
};
// misaki's _INITIALS order (pypinyin): a single letter is tested before zh/ch/sh, then zh/ch/sh before r/z/c/s; startswith picks the first hit.
const INITIALS = ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's'];
const INITIALS_NOT_STRICT = [...INITIALS, 'y', 'w'];

const SYLLABIC = { hm: ['h', 'm0'], hng: ['h', 'ŋ0'], m: ['m0'], n: ['n0'], ng: ['ŋ0'] };
const INTERJECTION = { io: ['j', 'ɔ0'], ê: ['ɛ0'], er: ['ɚ0'], o: ['ɔ0'] };

const FINAL_MAPPING = {
  a: ['a0'], ai: ['ai̯0'], an: ['a0', 'n'], ang: ['a0', 'ŋ'], ao: ['au̯0'], e: ['ɤ0'], ei: ['ei̯0'], en: ['ə0', 'n'], eng: ['ə0', 'ŋ'], i: ['i0'],
  ia: ['j', 'a0'], ian: ['j', 'ɛ0', 'n'], iang: ['j', 'a0', 'ŋ'], iao: ['j', 'au̯0'], ie: ['j', 'e0'], in: ['i0', 'n'], iou: ['j', 'ou̯0'],
  ing: ['i0', 'ŋ'], iong: ['j', 'ʊ0', 'ŋ'], ong: ['ʊ0', 'ŋ'], ou: ['ou̯0'], u: ['u0'], uei: ['w', 'ei̯0'], ua: ['w', 'a0'], uai: ['w', 'ai̯0'],
  uan: ['w', 'a0', 'n'], uen: ['w', 'ə0', 'n'], uang: ['w', 'a0', 'ŋ'], ueng: ['w', 'ə0', 'ŋ'], uo: ['w', 'o0'], o: ['w', 'o0'],
  'ü': ['y0'], 'üe': ['ɥ', 'e0'], 'üan': ['ɥ', 'ɛ0', 'n'], 'ün': ['y0', 'n'],
};
const AFTER_ZH_CH_SH_R = { i: ['ɻ̩0'] };
const AFTER_Z_C_S = { i: ['ɹ̩0'] };
const FINALS = ['i', 'u', 'ü', 'a', 'ia', 'ua', 'o', 'uo', 'e', 'ie', 'üe', 'ai', 'uai', 'ei', 'uei', 'ao', 'iao', 'ou', 'iou', 'an', 'ian', 'uan', 'üan', 'en', 'in', 'uen', 'ün', 'ang', 'iang', 'uang', 'eng', 'ing', 'ueng', 'ong', 'iong', 'er', 'ê'];

const TONE_MAPPING = { 1: '˥', 2: '˧˥', 3: '˧˩˧', 4: '˥˩', 5: '' };

// pypinyin.standard.convert_finals on a toneless syllable
const convertZeroConsonant = (py) => {
  let out = py;
  if (py.startsWith('y')) {
    const rest = py.slice(1), c = rest[0];
    if (c === 'u') out = `ü${py.slice(2)}`;
    else if (c === 'i') out = rest;
    else out = `i${rest}`;
  }
  if (py.startsWith('w')) out = py.slice(1)[0] === 'u' ? py.slice(1) : `u${py.slice(1)}`;
  return FINALS.includes(out) ? out : py;
};
const convertFinals = (py) => {
  let p = convertZeroConsonant(py);
  p = p.replace(/^(j|q|x)u(.*)$/, '$1ü$2');
  p = p.replace(/^([a-z]+)iu$/, '$1iou');
  p = p.replace(/([a-z]+)ui$/, '$1uei');
  p = p.replace(/([a-z]+)un$/, '$1uen');
  return p;
};
const getInitials = (py, strict) => (strict ? INITIALS : INITIALS_NOT_STRICT).find((i) => py.startsWith(i)) || '';
const getFinals = (pyIn) => {
  const py = convertFinals(pyIn);
  const initial = getInitials(py, true);
  const finals = py.slice(initial.length);
  if (!FINALS.includes(finals)) {
    const init2 = getInitials(py, false);
    const f2 = py.slice(init2.length);
    return FINALS.includes(f2) ? f2 : '';
  }
  return finals;
};

/** "ni3" / "lv3" / "ma5" -> the phoneme string of one syllable (first variant, as misaki takes pinyin_to_ipa(py)[0]). */
export function syllableToPhonemes(syllable) {
  const m = /^([a-züêv]+?)([1-5])?$/i.exec(String(syllable).trim());
  if (!m) throw new Error(`Unreadable pinyin: ${syllable}`);
  const tone = m[2] ? Number(m[2]) : 5;
  const normal = m[1].toLowerCase().replace(/v/g, 'ü').replace(/ü/g, 'v');
  const toneIpa = TONE_MAPPING[tone];
  const apply = (parts) => parts.map((p) => p.replace('0', toneIpa));
  let parts;
  if (INTERJECTION[normal]) parts = apply(INTERJECTION[normal]);
  else if (SYLLABIC[normal]) parts = apply(SYLLABIC[normal]);
  else {
    const initial = getInitials(normal, true);
    const final = getFinals(normal.replace(/v/g, 'ü'));
    if (!final) throw new Error(`Final not found: ${syllable}`);
    const f = (['zh', 'ch', 'sh', 'r'].includes(initial) && AFTER_ZH_CH_SH_R[final]) || (['z', 'c', 's'].includes(initial) && AFTER_Z_C_S[final]) || FINAL_MAPPING[final];
    parts = [...(initial ? [INITIAL_MAPPING[initial]] : []), ...apply(f)];
  }
  return retone(parts.join(''));
}

function retone(p) {
  return p.replace(/˧˩˧/g, '↓').replace(/˧˥/g, '↗').replace(/˥˩/g, '↘').replace(/˥/g, '→').replace(/ɻ̩|ɹ̩/g, 'ɨ').replace(/̯/g, (c) => c);
}

// ---- numbers: Arabic numerals to Chinese characters (cn2an "an2cn" subset: years, decimals, percent, fractions, negatives, integers) ----
const DIGIT = '零一二三四五六七八九';
const digitWise = (s) => [...s].map((d) => DIGIT[+d]).join('');
function section4(n) { // 1..9999 -> 一千二百三十四, with 零 where a place is skipped
  const units = ['', '十', '百', '千'];
  const ds = String(n).padStart(4, '0').split('').map(Number);
  let out = '', zero = false;
  ds.forEach((d, i) => {
    const place = 3 - i;
    if (d === 0) { zero = out !== ''; return; }
    if (zero) { out += '零'; zero = false; }
    out += DIGIT[d] + units[place];
  });
  return out;
}
export function integerToHan(str) {
  const s = str.replace(/^0+(?=\d)/, '');
  if (s === '0') return '零';
  if (s.length > 12) return digitWise(s);
  const n = Number(s);
  const yi = Math.floor(n / 1e8), wan = Math.floor((n % 1e8) / 1e4), ge = n % 1e4;
  let out = '';
  if (yi) out += `${integerToHan(String(yi))}亿`;
  if (wan) out += `${(out && wan < 1000) ? '零' : ''}${section4(wan)}万`;
  if (ge) out += `${(out && ge < 1000) ? '零' : ''}${section4(ge)}`;
  else if (!out) out = '零';
  return out.replace(/^一十/, '十');
}
export function numbersToHan(text) {
  return String(text)
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => `${integerToHan(b)}分之${integerToHan(a)}`)
    .replace(/(\d+(?:\.\d+)?)\s*[%％]/g, (_, n) => `百分之${n.includes('.') ? `${integerToHan(n.split('.')[0])}点${digitWise(n.split('.')[1])}` : integerToHan(n)}`)
    .replace(/(\d{2,4})(?=年)/g, (_, y) => digitWise(y))
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${integerToHan(a)}点${digitWise(b)}`)
    .replace(/-(?=\d)/g, '负')
    .replace(/\d{9,}/g, (n) => digitWise(n))
    .replace(/\d+/g, (n) => integerToHan(n));
}

// Capital-letter words (ABC, USB, FAQ) are spelled with Chinese letter names; other Latin words cannot be read by this model's Chinese voices.
const LETTER = { A: '诶', B: '比', C: '西', D: '迪', E: '伊', F: '艾弗', G: '吉', H: '艾奇', I: '艾', J: '杰', K: '凯', L: '艾勒', M: '艾姆', N: '恩', O: '欧', P: '匹', Q: '丘', R: '阿尔', S: '艾丝', T: '提', U: '优', V: '维', W: '达布溜', X: '艾克斯', Y: '歪', Z: '贼' };
export const spellAcronyms = (t) => String(t).replace(/\b[A-Z]{2,}\b/g, (w) => [...w].map((c) => LETTER[c]).join(''));

const ZH_RUN = /[一-鿿]+|[^一-鿿]+/g;

/**
 * @param {string} text
 * @param {{ segment: (zh: string) => string[], syllables: (zh: string) => string[] }} deps
 *   segment: Chinese run -> words (jieba "accurate" mode); syllables: the same run -> one pinyin per character with its tone digit ("ni3", "hao3";
 *   neutral tone "5" or "0"). The pinyin is read for the whole run so a polyphonic character sees its context (了 after a verb is le, not liao),
 *   then cut at the word boundaries so a space can be put between words like misaki does.
 */
export function zhToPhonemes(text, { segment, syllables }) {
  if (!text) return '';
  const han = numbersToHan(spellAcronyms(String(text).normalize('NFKC'))).replace(/。/g, '.').replace(/、/g, ',');
  let out = '';
  for (const run of han.match(ZH_RUN) || []) {
    if (/^[一-鿿]/.test(run)) {
      const py = syllables(run);
      let at = 0;
      out += segment(run).map((w) => { const n = [...w].length; const part = py.slice(at, at + n); at += n; return part.map((s) => syllableToPhonemes(s.replace(/0$/, '5'))).join(''); }).join(' ');
    } else out += run;
  }
  return out.replace(/̯/g, '').replace(/\s+/g, ' ').trim();
}

export { phonemeChunks } from './kokoroJaFrontend.js';
