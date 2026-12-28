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
