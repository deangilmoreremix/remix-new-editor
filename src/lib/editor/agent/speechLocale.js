/**
 * Language and locale helpers for Smart Speech (pure, no network):
 *   - detectLanguageLocal: a script and stop-word guess, used when the browser's own Language Detector is not available;
 *   - detectSourceLanguage: the browser detector first (when its model is already on the device), else the local guess;
 *   - text direction (right-to-left scripts) and Unicode-safe clean-up (NFC, stray bidi / zero-width controls removed);
 *   - localizeFormats: ISO dates and currency amounts written the way the target language writes them, never changing a number.
 * Nothing here changes a protected word: `localizeFormats` only rewrites a date or an amount and refuses (keeps the original)
 * when the digits would not be the same afterwards.
 */

const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'dv', 'ug']);
export const langOf = (language) => String(language || 'en').toLowerCase().split(/[-_]/)[0];
export const isRtlLanguage = (language) => RTL.has(langOf(language));

// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufeff\u202a-\u202e\u2066-\u2069]/g;
/** NFC, no control, zero-width or bidi-override characters (they can reorder text on screen or hide characters), whitespace kept. */
export const cleanUnicode = (text) => String(text ?? '').normalize('NFC').replace(CONTROLS, '');

const SCRIPTS = [
  ['ja', /[぀-ヿ]/u], ['ko', /[가-힯ᄀ-ᇿ]/u], ['zh', /[一-鿿]/u], ['ar', /[؀-ۿݐ-ݿ]/u],
  ['he', /[֐-׿]/u], ['hi', /[ऀ-ॿ]/u], ['th', /[฀-๿]/u], ['ru', /[Ѐ-ӿ]/u], ['el', /[Ͱ-Ͽ]/u],
];
const STOP = {
  en: 'the and you your to of in is for with this that are on at we our it be have from your book today welcome thanks hello',
  es: 'el la los las de que y en un una es por con para su sus del al se no más hola gracias bienvenido reserva hoy tu tus para',
  fr: 'le la les de des et en un une est pour avec sur vous votre vos que qui dans au aux bonjour merci bienvenue aujourd',
  de: 'der die das und ist nicht ein eine für mit auf den dem des von zu sie ihr ihre wir hallo danke willkommen heute',
  pt: 'o a os as de que e em um uma é para com seu sua dos das não olá obrigado bem-vindo hoje você',
  it: 'il lo la i gli le di che e in un una è per con su suo sua del della non ciao grazie benvenuto oggi',
};
const STOPSETS = Object.fromEntries(Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(' '))]));

/**
 * @param {string} text
 * @returns {{ lang: string|null, confidence: number, source: 'local', basis: 'script'|'words'|'none' }}
 */
export function detectLanguageLocal(text) {
  const t = cleanUnicode(text).replace(/\{\{[^}]*\}\}/g, ' ').replace(/https?:\/\/\S+|\b[\w.-]+\.(?:com|net|org|io|app)\b/gi, ' ');
  const letters = [...t].filter((c) => /\p{L}/u.test(c));
  if (letters.length < 3) return { lang: null, confidence: 0, source: 'local', basis: 'none' };
  for (const [lang, re] of SCRIPTS) {
    const n = letters.filter((c) => re.test(c)).length;
    if (n / letters.length >= 0.3) return { lang, confidence: Math.min(0.99, 0.6 + n / letters.length / 2), source: 'local', basis: 'script' };
  }
  const words = t.toLowerCase().match(/[\p{L}'-]+/gu) || [];
  if (words.length < 3) return { lang: null, confidence: 0, source: 'local', basis: 'none' };
  const scores = Object.entries(STOPSETS).map(([lang, set]) => [lang, words.filter((w) => set.has(w)).length / words.length]).sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  // diacritics are a hint the stop words do not cover (ñ, ¿, ¡ -> es; ç, œ -> fr; ß, ä -> de)
  const hint = /[ñ¿¡]/.test(t) ? 'es' : /[ßäöü]/i.test(t) ? 'de' : /[çœàèêîô]/i.test(t) ? 'fr' : null;
  if (hint && best[0] !== hint && best[1] < 0.25) return { lang: hint, confidence: 0.6, source: 'local', basis: 'words' };
  if (best[1] < 0.12 || best[1] - second[1] < 0.04) return { lang: null, confidence: best[1], source: 'local', basis: 'words' };
  return { lang: best[0], confidence: Math.min(0.95, 0.5 + (best[1] - second[1]) * 2), source: 'local', basis: 'words' };
}

/** The language of a line: the browser's detector when it is ready (confident), else the local guess. Never throws. */
export async function detectSourceLanguage(text, { browserDetect = null } = {}) {
  try {
    const b = browserDetect ? await browserDetect(text) : null;
    if (b) return { lang: b, confidence: 0.8, source: 'browser' };
  } catch { /* fall through to the local guess */ }
  const l = detectLanguageLocal(text);
  return l.lang && l.confidence >= 0.6 ? { lang: l.lang, confidence: l.confidence, source: 'local' } : { lang: null, confidence: l.confidence, source: 'none' };
}

/** 'rtl' | 'ltr' for a language, or, with no language, from the first strong letter. */
export function textDirection(text, language) {
  if (language) return isRtlLanguage(language) ? 'rtl' : 'ltr';
  const m = String(text ?? '').match(/[\p{L}]/u);
  return m && /[֐-ࣿ]/.test(m[0]) ? 'rtl' : 'ltr';
}

const CUR = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };
const LOCALE = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-PT', it: 'it-IT', ja: 'ja-JP', zh: 'zh-CN', ar: 'ar-EG', ru: 'ru-RU', nl: 'nl-NL', pl: 'pl-PL', tr: 'tr-TR', ko: 'ko-KR', hi: 'hi-IN' };
export const localeFor = (language) => LOCALE[langOf(language)] || langOf(language) || 'en-US';
const digitsOf = (s) => String(s).replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');

/** An amount ("$1,234.50" or "€20") in the locale's currency format, or the original when the digits would change. */
export function formatCurrencyFor(symbol, amount, language) {
  const code = CUR[symbol];
  const n = Number(String(amount).replace(/,/g, ''));
  if (!code || !Number.isFinite(n)) return null;
  const hasCents = /\.\d/.test(String(amount));
  try {
    const out = new Intl.NumberFormat(localeFor(language), { style: 'currency', currency: code, ...(hasCents ? {} : { minimumFractionDigits: 0, maximumFractionDigits: 0 }) }).format(n);
    return digitsOf(out.normalize('NFKC')) === digitsOf(amount) || localeDigits(out) === digitsOf(amount) ? out : null;
  } catch { return null; }
}
// Arabic-Indic and other digit systems: compare by value, not by glyph
const localeDigits = (s) => String(s).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0)).replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');

/** A date ("2026-03-14") in the language's long form, or null. */
export function formatDateFor(iso, language) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const dt = new Date(t);
  if (Number.isNaN(t) || dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return null;
  try { return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'long', timeZone: 'UTC' }).format(dt); } catch { return null; }
}

/**
 * Writes the dates and currency amounts in `text` the way `language` writes them. ISO dates become long dates; "$49.99" becomes
 * "49,99 US$" in Spanish. An amount is only rewritten when its digits stay the same. Returns what changed so the window can say so.
 * @returns {{ text: string, changes: Array<{ kind: 'date'|'currency', from: string, to: string }> }}
 */
export function localizeFormats(text, language) {
  const changes = [];
  let out = String(text ?? '').replace(/(^|[^\d-])(\d{4}-\d{2}-\d{2})(?![\d-])/g, (m, pre, iso) => {
    const f = formatDateFor(iso, language);
    if (!f) return m;
    changes.push({ kind: 'date', from: iso, to: f });
    return `${pre}${f}`;
  });
  out = out.replace(/([$€£])\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d])/g, (m, sym, whole, cents) => {
    const f = formatCurrencyFor(sym, `${whole}${cents || ''}`, language);
    if (!f || f === m) return m;
    changes.push({ kind: 'currency', from: m, to: f });
    return f;
  });
  return { text: out, changes };
}


// ---- plain numbers in a translated line (TRN-029) ---------------------------------------------------------------------------------

const separatorsOf = (language) => {
  try {
    const parts = new Intl.NumberFormat(localeFor(language)).formatToParts(12345.6);
    return { group: parts.find((x) => x.type === 'group')?.value || '', decimal: parts.find((x) => x.type === 'decimal')?.value || '.' };
  } catch { return { group: ',', decimal: '.' }; }
};
const norm = (c) => (c === '\u00a0' || c === '\u202f' ? ' ' : c);

/**
 * A number written the way `from` writes it ("12,500" and "3.5" in English), read exactly: the value and how many decimals it has.
 * Null when the token is not a clean number in that convention (so "1,5,0" or "12.500" read as English decimals are never guessed).
 */
function readNumber(token, from) {
  const { group, decimal } = separatorsOf(from);
  const g = norm(group), d = decimal;
  const t = [...token].map(norm).join('');
  const re = new RegExp(`^(\\d{1,3}(?:${g ? g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '(?!)'}\\d{3})+|\\d+)(?:${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+))?$`);
  const m = t.match(re);
  if (!m) return null;
  const whole = m[1].split(g).join('');
  return { value: Number(`${whole}${m[2] ? `.${m[2]}` : ''}`), decimals: m[2] ? m[2].length : 0 };
}

/**
 * Rewrites the plain numbers of a translated line the way `to` writes them. A number is found in the SOURCE line in the source language's
 * own convention, then the same characters are looked up in the translated line and replaced; so "12,500" and "3.5" in an English line
 * become "12.500" and "3,5" in the Spanish one. Nothing is guessed: a number whose digits would change, or that the translation did not
 * keep as written, stays as it is. Dates and amounts with a currency symbol are handled by `localizeFormats`.
 * @returns {{ text: string, changes: Array<{ kind: 'number', from: string, to: string }> }}
 */
export function localizeNumbers(translated, source, from, to) {
  const out = String(translated ?? '');
  const changes = [];
  if (langOf(from) === langOf(to)) return { text: out, changes };
  const seen = new Set();
  let text = out;
  const re = /(?<![\d.,\u00a0\u202f-])\d[\d.,\u00a0\u202f]*\d(?!\d|[.,]\d)/g;
  for (const m of String(source ?? '').matchAll(re)) {
    const tok = m[0];
    if (seen.has(tok) || !/[.,\u00a0\u202f]/.test(tok)) continue;
    seen.add(tok);
    const n = readNumber(tok, from);
    if (!n) continue;
    let f;
    try { f = new Intl.NumberFormat(localeFor(to), { useGrouping: true, minimumFractionDigits: n.decimals, maximumFractionDigits: n.decimals }).format(n.value); } catch { continue; }
    if (f === tok || localeDigits(f) !== localeDigits(tok)) continue;
    const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const find = new RegExp(`(?<![\\d.,])${esc}(?![\\d]|[.,]\\d)`, 'g');
    if (!find.test(text)) continue;
    text = text.replace(new RegExp(`(?<![\\d.,])${esc}(?![\\d]|[.,]\\d)`, 'g'), f);
    changes.push({ kind: 'number', from: tok, to: f });
  }
  return { text, changes };
}

// ---- recipient values (VAR-018) ---------------------------------------------------------------------------------------------------

/** How many digits each group of a phone number has, by language (the way it is read aloud or written). Digits are never changed. */
const PHONE_GROUPS = {
  en: { 10: [3, 3, 4], 7: [3, 4] }, fr: { 10: [2, 2, 2, 2, 2] }, es: { 9: [3, 3, 3] }, it: { 10: [3, 3, 4], 9: [3, 3, 3] }, pt: { 9: [3, 3, 3] },
  de: { 10: [3, 3, 4], 11: [4, 3, 4] }, ja: { 10: [2, 4, 4], 11: [3, 4, 4] }, zh: { 11: [3, 4, 4] }, ru: { 10: [3, 3, 2, 2] }, ar: { 10: [3, 3, 4] }, hi: { 10: [5, 5] }, ko: { 11: [3, 4, 4] },
};
const groupDigits = (digits, sizes) => { const out = []; let at = 0; for (const n of sizes) { out.push(digits.slice(at, at + n)); at += n; } return out.join(' '); };

/** A phone number with its digits grouped the way `language` groups them ("(555) 010-0199" -> "555 010 0199"; French pairs). Null when unsure. */
export function formatPhoneFor(value, language) {
  const raw = String(value).trim();
  if (!/^\+?[\d\s().-]{7,20}$/.test(raw)) return null;
  const plus = raw.startsWith('+');
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  // a country code (+ or a leading 00) is spoken first, then the rest; only a plain national number is regrouped here
  if (plus || digits.startsWith('00')) {
    const cc = digits.length - 10 >= 1 && digits.length - 10 <= 3 && !digits.startsWith('00') ? digits.length - 10 : 0;
    if (!cc) return null;
    const rest = formatPhoneFor(digits.slice(cc), language);
    return rest ? `+${digits.slice(0, cc)} ${rest}` : null;
  }
  const sizes = (PHONE_GROUPS[langOf(language)] || {})[digits.length] || PHONE_GROUPS.en[digits.length] || (digits.length === 9 ? [3, 3, 3] : null);
  if (!sizes) return null;
  const out = groupDigits(digits, sizes);
  return out.replace(/\s/g, '') === digits ? out : null;
}

/** A plain number ("12,500", "1234.5", "1 234,5") in the language's own grouping and decimal mark. Null when the digits would change. */
export function formatNumberFor(value, language) {
  const raw = String(value).trim();
  if (!/^-?\d{1,3}(?:[,. \u00a0]\d{3})+(?:[.,]\d+)?$|^-?\d+(?:[.,]\d+)?$/.test(raw)) return null;
  // which mark is the decimal one: the last "," or "." that is followed by fewer than 3 digits, or the only one when it is not a grouping of 3
  const last = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'));
  const tail = last >= 0 ? raw.slice(last + 1) : '';
  const hasDecimal = last >= 0 && (tail.length !== 3 || (raw.match(/[.,]/g) || []).length === 1 && /^\d+[.,]\d{1,2}$/.test(raw));
  const intPart = hasDecimal ? raw.slice(0, last) : raw;
  const frac = hasDecimal ? tail : '';
  const n = Number(`${intPart.replace(/[^\d-]/g, '')}${frac ? `.${frac}` : ''}`);
  if (!Number.isFinite(n)) return null;
  try {
    const out = new Intl.NumberFormat(localeFor(language), { useGrouping: true, minimumFractionDigits: frac.length, maximumFractionDigits: frac.length }).format(n);
    return localeDigits(out) === localeDigits(raw) ? out : null;
  } catch { return null; }
}

/** A numeric date (month/day/year) when it can only be read one way; the day must be above 12 or the order is a guess and nothing is changed. */
function numericDateToIso(v) {
  const m = String(v).trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (!m) return null;
  const a = +m[1], b = +m[2];
  const [mo, da] = a > 12 && b <= 12 ? [b, a] : b > 12 && a <= 12 ? [a, b] : [0, 0];
  return mo ? `${m[3]}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}` : null;
}

/**
 * A recipient's value (a price, a date, a phone number, a plain number) written the way the video's language writes it. `kind` says what was recognised.
 * Anything else (names, addresses, free text) is returned untouched, and a value is only changed when every digit is still there.
 * @returns {{ value: string, kind: 'date'|'currency'|'number'|'phone'|null }}
 */
export function localizeVariableValue(value, language, key = '') {
  const v = String(value ?? '').trim();
  if (!v) return { value: String(value ?? ''), kind: null };
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : numericDateToIso(v);
  if (iso) { const f = formatDateFor(iso, language); if (f) return { value: f, kind: 'date' }; }
  const cur = v.match(/^([$€£¥])\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?$/);
  if (cur) { const f = formatCurrencyFor(cur[1], `${cur[2]}${cur[3] || ''}`, language); if (f) return { value: f, kind: 'currency' }; }
  const isPhoneKey = /phone|mobile|tel|whatsapp/i.test(key);
  if (isPhoneKey || /^\+?[\d\s().-]{7,20}$/.test(v) && /[\s().-]/.test(v) && !/^\d{1,3}(?:[,.]\d{3})+/.test(v)) { const f = formatPhoneFor(v, language); if (f) return { value: f, kind: 'phone' }; }
  if (!isPhoneKey) { const f = formatNumberFor(v, language); if (f && f !== v) return { value: f, kind: 'number' }; }
  return { value: v, kind: null };
}
