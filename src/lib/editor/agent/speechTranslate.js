/**
 * Translates a Smart Speech line on this device (free). Personalization {{tokens}}, URLs and protected brand
 * terms are swapped for placeholders before translation and put back after; if any is lost or duplicated the result is rejected
 * rather than spoken with a corrupted name.
 */
import { protect, restore, splitSegments, lostAmounts } from '../../../features/personalization/shared/personalization/localAI/speech/protectedTokens';
import { splitSentences, normalizeQuotes } from '../../../features/personalization/shared/personalization/localAI/translation/LocalTranslationEngine';
import { checkTranslation, tidyPunctuation, pairNote } from '../../../features/personalization/shared/personalization/localAI/translation/quality';
import { rankProviders, opusAttribution } from '../../../features/personalization/shared/personalization/localAI/translation/TranslationProviderRegistry';
import { TRANSLATION_PROVIDERS } from '../../../features/personalization/shared/personalization/localAI/translation/providers';
import { memoryLookup, memoryStore, applyGlossaryPlan } from './translationMemory.js';
import { localizeFormats, localizeNumbers, cleanUnicode } from './speechLocale.js';

const CONSENT_PREFIX = 'remix.smartSpeech.translateOk:';


/** What the model may use on this device: 40% of the memory the browser reports (it rounds down and caps at 8 GB); no limit when it does not report. */
export const deviceMemoryBudgetMB = (nav = globalThis.navigator) => (nav?.deviceMemory ? Math.round(nav.deviceMemory * 1024 * 0.4) : undefined);
const NON_LATIN_TARGETS = new Set(['ar', 'zh', 'ja', 'ko', 'hi', 'th', 'he', 'fa', 'ru', 'uk', 'el']);
const withoutSpans = (text, spans) => spans.reduce((t, sp) => t.split(sp).join(' '), text);
const hasLetters = (t) => /[\p{L}\p{N}]/u.test(t);

/**
 * Translation that cannot corrupt a protected word. First whole sentences with a placeholder in place of each name, token and link
 * (sentence by sentence, so a small model cannot drop one); if a placeholder does not survive, the text between the protected words is
 * translated on its own and the protected words are put back untouched. The second way is slightly less fluent, so it is reported.
 */
async function runStrategies(provider, src, from, to, { terms, signal, onStatus }) {
  const wholeSentences = async (style) => {
    const p = protect(src, { terms, style });
    const sentences = splitSentences(normalizeQuotes(p.text));
    const out = await provider.translate(sentences, from, to, { signal, onStatus });
    if (out.length !== sentences.length || out.some((t) => !String(t ?? '').trim())) return { ok: false, problems: ['A sentence came back empty.'] };
    // a run of full stops at the end (。。。) is where the model ran on after the sentence; only that is cleaned before the checks
    const joined = out.map((t) => String(t).trim()).join(' ').replace(/([。！？])\1+/g, '$1');
    // protected words are carried through unchanged, so they count on neither side of the length checks
    // in 'literal' style the protected words sit in the output as they are, so they are taken out of it before the script checks, as in the pieces path
    const q = checkTranslation(withoutSpans(src, p.map.map((m) => m.original)), joined, to, style === 'literal' ? p.map.map((m) => m.original) : []);
    if (!q.ok) return { ok: false, problems: q.problems };
    const r = restore(joined, p);
    return r.ok ? { ok: true, text: tidyPunctuation(r.text) } : { ok: false, problems: r.problems };
  };
  const tried = [];
  // Measured: small models drop or garble [[n]] and ZQX ids when the target is Arabic, Chinese or Japanese, but copy <n> and [n] through.
  // The Latin-script pairs verified earlier keep their order.
  const styles = to === 'ja' ? ['names', 'literal', 'angle', 'square'] : NON_LATIN_TARGETS.has(to) ? ['angle', 'square', 'literal', 'names'] : ['brackets', 'zqx', 'names'];
  for (const style of styles) {
    const r = await wholeSentences(style);
    if (r.ok) return { text: r.text, strategy: 'sentences', warnings: [] };
    tried.push(...r.problems);
  }
  // the model mangled the placeholders: translate only the words between protected ones, keep the protected ones exactly
  const p = protect(src, { terms, style: 'zqx' });
  const segs = splitSegments(p);
  const idx = segs.map((sg, i) => (sg.kind === 'text' && hasLetters(sg.value) ? i : -1)).filter((i) => i >= 0);
  const out = idx.length ? await provider.translate(idx.map((i) => normalizeQuotes(segs[i].value.trim())), from, to, { signal, onStatus }) : [];
  if (idx.some((_, k) => !String(out[k] ?? '').trim())) throw new Error('The translation was rejected so nothing is spoken wrongly: part of the line came back empty. Edit the line or try again.');
  const text = segs.map((sg, i) => {
    const k = idx.indexOf(i);
    if (k < 0) return sg.value;
    const lead = sg.value.match(/^\s*/)[0];
    const trail = sg.value.match(/\s*$/)[0];
    return `${lead}${String(out[k] ?? '').trim()}${trail}`;
  }).join('');
  const spans = segs.filter((sg) => sg.kind === 'span').map((sg) => sg.value);
  const q = checkTranslation(withoutSpans(src, spans), text, to, spans);
  if (!q.ok) throw new Error(`The translation was rejected so nothing is spoken wrongly: ${q.problems.join(' ')} Edit the line or pick another language.`);
  const lostAmt = lostAmounts(text, p);
  if (lostAmt.length) throw new Error(`The translation was rejected so nothing is spoken wrongly: ${lostAmt.join(' ')} Edit the line or try again.`);
  if (!spans.every((sp) => text.includes(sp))) throw new Error('The translation was rejected so nothing is spoken wrongly: a protected word was lost. Edit the line or try again.');
  return { text: tidyPunctuation(text), strategy: 'pieces', warnings: ['Names and links were kept as they are and the words around them were translated separately, so the wording may be less fluent. Read it before using it.'] };
}

/**
 * Translates a line with the best free provider for the pair: the browser's own translator when it has the pair, else the small
 * OPUS-MT model for that pair, else M2M100. A model is only downloaded after a yes (`confirmDownload`, told the provider and size),
 * and the yes is remembered per provider. If the chosen provider fails, the next free one is tried and the result says which ran.
 * Status events report the real stages: downloading (with measured speed), initializing, translating.
 *
 * @param {{ text: string, from: string, to: string, terms?: string[], signal?: AbortSignal, confirmDownload?: Function, storage?: Storage, providers?: object[], onStatus?: Function, maxMemoryMB?: number, disabled?: string[] }} i
 * @returns {Promise<{ text: string, engine: string, strategy?: string, warnings?: string[], attribution?: string }>}
 */
export async function translateLine({ text, from, to, terms: baseTerms = [], signal, confirmDownload, storage = globalThis.localStorage, providers = TRANSLATION_PROVIDERS, onStatus, maxMemoryMB, disabled, glossary = [], useMemory = true, localize = false }) {
  const src = cleanUnicode(text);
  if (!src.trim() || from === to) return { text: src, engine: 'none' };
  const plan = applyGlossaryPlan(src, glossary);
  // a remembered translation of this exact line (the person's own correction wins); reused only when every protected word is still in it
  if (useMemory) {
    const hit = memoryLookup(from, to, src, storage);
    if (hit && protect(src, { terms: baseTerms, style: 'zqx' }).map.every((m) => hit.text.includes(m.original)) && plan.used.every(([, want]) => hit.text.includes(want))) {
      onStatus?.({ stage: 'complete', provider: 'memory' });
      return { text: hit.text, engine: 'memory', strategy: 'memory', fromMemory: true, edited: !!hit.edited };
    }
  }
  const terms = [...baseTerms, ...plan.terms];
  const ranked = await rankProviders({ providers, from, to, maxMemoryMB: maxMemoryMB ?? deviceMemoryBudgetMB(), disabled });
  if (!ranked.length) throw new Error(`No free translator on this device can do ${from} to ${to}. Try another language or a device with more memory.`);
  let lastError = null;
  for (const { provider, availability, sizeMB } of ranked) {
    if (signal?.aborted) { onStatus?.({ stage: 'cancelled' }); throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' }); }
    const consentKey = `${CONSENT_PREFIX}${provider.id}`;
    if (availability === 'downloadable') {
      let ok = false;
      try { ok = storage?.getItem(consentKey) === '1'; } catch { /* storage blocked */ }
      if (!ok) {
        onStatus?.({ stage: 'not-downloaded', provider: provider.id, message: `${provider.label}: about ${sizeMB} MB, downloaded once.` });
        if (!confirmDownload || !(await confirmDownload({ sizeMB, provider: provider.id, label: provider.label }))) {
          throw Object.assign(new Error('The translation model was not downloaded.'), { name: 'AbortError' });
        }
        try { storage?.setItem(consentKey, '1'); } catch { /* storage blocked */ }
      }
    }
    try {
      const done = await runStrategies(provider, src, from, to, { terms, signal, onStatus });
      onStatus?.({ stage: 'complete', provider: provider.id });
      const attribution = provider.id === 'opus-mt' ? opusAttribution(from, to) : undefined;
      const warnings = [...done.warnings, ...(pairNote(from, to) ? [pairNote(from, to)] : [])];
      let finalText = plan.finish(done.text);
      let formats = [];
      if (localize) { const l = localizeFormats(finalText, to); const n = localizeNumbers(l.text, src, from, to); finalText = n.text; formats = [...l.changes, ...n.changes]; }
      finalText = cleanUnicode(finalText);
      if (useMemory) memoryStore(from, to, src, finalText, { engine: provider.id }, storage);
      return { text: finalText, glossaryUsed: plan.used.map(([t, w]) => `${t} = ${w}`), formats, engine: provider.id, strategy: done.strategy, ...(warnings.length ? { warnings } : {}), ...(attribution ? { attribution } : {}) };
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) { onStatus?.({ stage: 'cancelled', provider: provider.id }); throw err; }
      // a rejected (token-damaged) translation is shown to the person; only a provider that failed to run falls through to the next
      if (/rejected/.test(err?.message || '')) { onStatus?.({ stage: 'failed', provider: provider.id, message: err.message }); throw err; }
      lastError = err;
      onStatus?.({ stage: 'failed', provider: provider.id, message: err?.message || 'Translation failed' });
    }
  }
  throw new Error(`Translation failed: ${lastError?.message || 'no translator could run'}`);
}

/** The language of a line, when the browser's own detector is available and confident; otherwise null (the chosen language is used). */
export async function detectLanguage(text) {
  try {
    const D = globalThis.LanguageDetector;
    const within = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), 2000))]);
    if (!D?.create || (D.availability && (await within(D.availability())) !== 'available')) return null;
    const det = await within(D.create());
    const best = det ? (await within(det.detect(String(text || ''))))?.[0] : null;
    return best && best.confidence >= 0.8 ? String(best.detectedLanguage).split('-')[0] : null;
  } catch { return null; }
}

/** Scenes of a script: blocks separated by a blank line. Returns the blocks and the exact separators between them. */
export function splitScenes(text) {
  const parts = String(text ?? '').split(/(\n[ \t]*\n\s*)/);
  const blocks = [], seps = [];
  parts.forEach((p, i) => (i % 2 ? seps.push(p) : blocks.push(p)));
  return { blocks, seps };
}

/**
 * Translates a script scene by scene: every blank-line separated block is translated on its own, so the scene count, the order and the
 * blank lines stay exactly as they were and a long script never loses a scene inside one big model call. All options of `translateLine`
 * apply; `onScene({ index, total })` reports progress. A scene that fails stops the run (nothing half-translated is returned).
 * @returns {Promise<{ text: string, scenes: Array<{ from: string, to: string, engine: string }>, engine: string, formats: object[], glossaryUsed: string[], warnings: string[], fromMemory: boolean }>}
 */
export async function translateScenes({ text, onScene, signal, ...opts }) {
  const { blocks, seps } = splitScenes(cleanUnicode(text));
  const out = [], scenes = [], warnings = new Set(), formats = [], glossary = new Set(), engines = new Set();
  const total = blocks.filter((b) => b.trim()).length;
  let memoryAll = true, done = 0;
  for (const block of blocks) {
    if (!block.trim()) { out.push(block); continue; }
    if (signal?.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
    onScene?.({ index: ++done, total });
    const r = await translateLine({ ...opts, signal, text: block });
    out.push(r.text); engines.add(r.engine); if (!r.fromMemory) memoryAll = false;
    (r.warnings || []).forEach((w) => warnings.add(w)); formats.push(...(r.formats || [])); (r.glossaryUsed || []).forEach((g) => glossary.add(g));
    scenes.push({ from: block, to: r.text, engine: r.engine });
  }
  const joined = out.map((b, i) => b + (seps[i] ?? '')).join('');
  return { text: joined, scenes, engine: [...engines].join('+') || 'none', formats, glossaryUsed: [...glossary], warnings: [...warnings], fromMemory: scenes.length > 0 && memoryAll };
}
