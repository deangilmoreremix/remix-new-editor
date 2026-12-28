/* eslint-env browser */
// Real-browser translation run: the same translateLine, providers, worker and quality check the Smart Speech window uses.
import { translateLine } from '../../src/lib/editor/agent/speechTranslate.js';
import { TRANSLATION_PROVIDERS } from '../../src/features/personalization/shared/personalization/localAI/translation/providers';
import { rankProviders } from '../../src/features/personalization/shared/personalization/localAI/translation/TranslationProviderRegistry';
import { translateTextsPair } from '../../src/features/personalization/shared/personalization/localAI/engine';

window.translateOne = async ({ text, terms, from, to, providerIds }) => {
  const trace = [];
  const providers = TRANSLATION_PROVIDERS.filter((p) => !providerIds || providerIds.includes(p.id)).map((p) => ({ ...p, translate: async (texts, f, t, run) => { const out = await p.translate(texts, f, t, run); trace.push({ in: texts, out }); return out; } }));
  const stages = [];
  const asked = [];
  const t0 = performance.now();
  const ranked = (await rankProviders({ providers, from, to })).map((c) => ({ id: c.provider.id, availability: c.availability, sizeMB: c.sizeMB }));
  try {
    const r = await translateLine({ text, from, to, terms, providers, storage: null,
      confirmDownload: async (i) => { asked.push(i); return true; },
      onStatus: (s) => { const last = stages[stages.length - 1]; if (!last || last.stage !== s.stage || last.provider !== s.provider) stages.push({ ...s, t: Math.round(performance.now() - t0) }); else last.progress = s.progress; } });
    return { ok: true, trace, ranked, asked, stages, ms: Math.round(performance.now() - t0), ...r };
  } catch (e) { return { ok: false, trace, ranked, asked, stages, ms: Math.round(performance.now() - t0), error: String(e.message || e) }; }
};
// independent check: translate the result back to English with the matching *-en model
window.backTranslate = async (text, from) => { try { return (await translateTextsPair([text], from, 'en'))[0]; } catch (e) { return `(back-translation failed: ${e.message})`; } };
window.ready = true;
