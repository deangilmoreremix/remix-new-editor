/**
 * Translates a Smart Speech line on this device (free): the browser's own Translator when it has the language pair,
 * else the M2M100 model (about 480 MB, downloaded only after a yes). Personalization {{tokens}}, URLs and protected brand
 * terms are swapped for placeholders before translation and put back after; if any is lost or duplicated the result is rejected
 * rather than spoken with a corrupted name.
 */
import { protect, restore } from '../../../features/personalization/shared/personalization/localAI/speech/protectedTokens';

export const TRANSLATE_MODEL_MB = 480;
const CONSENT_KEY = 'remix.smartSpeech.translateModelOk';

async function browserTranslate(text, from, to) {
  const T = globalThis.Translator;
  if (!T?.availability) return null;
  const pair = { sourceLanguage: from, targetLanguage: to };
  if ((await T.availability(pair)) !== 'available') return null; // not downloading browser models silently either
  const t = await T.create(pair);
  return t.translate(text);
}

async function localTranslate(text, from, to, { signal, confirmDownload, storage = globalThis.localStorage }) {
  let consented = false;
  try { consented = storage?.getItem(CONSENT_KEY) === '1'; } catch { /* storage blocked */ }
  if (!consented) {
    if (!confirmDownload || !(await confirmDownload({ sizeMB: TRANSLATE_MODEL_MB }))) {
      throw Object.assign(new Error('The translation model was not downloaded.'), { name: 'AbortError' });
    }
    try { storage?.setItem(CONSENT_KEY, '1'); } catch { /* storage blocked */ }
  }
  const { translateTexts } = await import('../../../features/personalization/shared/personalization/localAI/engine');
  const [out] = await translateTexts([text], from, to, { signal });
  return out;
}

/**
 * @param {{ text: string, from: string, to: string, terms?: string[], signal?: AbortSignal, confirmDownload?: Function, storage?: Storage, translators?: { browser?: Function, local?: Function } }} i
 * @returns {Promise<{ text: string, engine: 'browser'|'m2m100'|'none' }>}
 */
export async function translateLine({ text, from, to, terms = [], signal, confirmDownload, storage, translators = {} }) {
  const src = String(text || '');
  if (!src.trim() || from === to) return { text: src, engine: 'none' };
  const p = protect(src, { terms });
  const viaBrowser = translators.browser ?? browserTranslate;
  const viaLocal = translators.local ?? ((t, f, o) => localTranslate(t, f, o, { signal, confirmDownload, storage }));
  let engine = 'browser';
  let out = null;
  try { out = await viaBrowser(p.text, from, to); } catch { out = null; }
  if (out == null) { engine = 'm2m100'; out = await viaLocal(p.text, from, to); }
  const r = restore(String(out ?? ''), p);
  if (!r.ok) throw new Error(`The translation was rejected so nothing is spoken wrongly: ${r.problems.join(' ')} Edit the line or try again.`);
  return { text: r.text, engine };
}

/** The language of a line, when the browser's own detector is available and confident; otherwise null (the chosen language is used). */
export async function detectLanguage(text) {
  try {
    const D = globalThis.LanguageDetector;
    if (!D?.create || (D.availability && (await D.availability()) !== 'available')) return null;
    const best = (await (await D.create()).detect(String(text || '')))?.[0];
    return best && best.confidence >= 0.8 ? String(best.detectedLanguage).split('-')[0] : null;
  } catch { return null; }
}
