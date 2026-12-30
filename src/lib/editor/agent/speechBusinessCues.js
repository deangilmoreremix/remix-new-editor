/**
 * Business facts read from a website (Scrapling) -> what the video SHOWS while the narration speaks them: the product or service picture,
 * the logo, the website screenshot, the offer text and the call to action.
 *
 * Rules, each enforced here and tested:
 *  - A fact reaches a cue only when it is VERIFIED (a real http(s) page it was read from, readable text, an offer that has not expired)
 *    AND the person APPROVED it. Nothing is inferred and nothing is added: the cue shows the fact's own picture or text.
 *  - What the website said is untrusted DATA: text is sanitized (no markup, no {{tokens}}, no credentials in URLs) and is only ever
 *    drawn as text; a picture must be an http(s) address. Nothing in it is ever followed as an instruction.
 *  - A cue is only made when the layer it would use exists in the composition, the narration really speaks the fact's words (found in
 *    the MEASURED word timing: never in estimated timing) and the time range is inside the video. Anything else is reported in `rejected`
 *    with the reason, never placed on a guess.
 *  - Every cue carries where its content was read from (page address, method) so the person can check it.
 *  - Pure: a plan depends only on its inputs. Two recipients never share a plan, a layer patch or an audio key.
 */
import { isVerifiedFact, factProblem } from './speechModes.js';
import { sanitizeUntrusted } from './speechScript.js';
import { visualCues } from '../../../features/personalization/shared/personalization/localAI/alignment/alignNarration';

/** The composition layer each kind of fact is drawn on. A website screenshot has no layer of its own: it uses a free picture slot. */
export const CUE_LAYER = { product: 'productImage', service: 'serviceImage', logo: 'logo', screenshot: 'productImage', offer: 'offer', cta: 'cta' };
const TEXT_KINDS = new Set(['offer', 'cta']);
const PHRASE_WORDS = 3;
const httpUrl = (u) => { const s = String(u ?? '').trim(); return /^https?:\/\/[^\s<>"']+$/i.test(s) && !/^https?:\/\/[^/@\s]+@/i.test(s) && s.length <= 2000 ? s : ''; };
const firstWords = (t, n = PHRASE_WORDS) => sanitizeUntrusted(t, 160).split(/\s+/).filter(Boolean).slice(0, n).join(' ');

/** Logo and website screenshot as approvable facts (they are not in the Scrapling fact list). Both must name the page they came from. */
export function assetFacts({ logo, screenshot } = {}) {
  const out = [];
  if (logo?.url) out.push({ key: `logo:${hash(logo.url)}`, kind: 'logo', name: 'Logo', imageUrl: logo.url, sourceUrl: logo.sourceUrl, method: logo.method || 'website' });
  if (screenshot?.url) out.push({ key: `screenshot:${hash(screenshot.url)}`, kind: 'screenshot', name: 'Website screenshot', imageUrl: screenshot.url, sourceUrl: screenshot.sourceUrl, method: screenshot.method || 'screenshot', phrase: screenshot.phrase });
  return out;
}
/**
 * Pictures the person can swap in for a fact's own recommended picture: the other VERIFIED pictures read from the same website (a real
 * page address each), never a made-up or typed address. Returns [{ key, kind, label, imageUrl, sourceUrl }].
 */
export function pictureChoices(factKey, facts = [], assets, now = Date.now()) {
  const all = [...facts, ...assetFacts(assets)];
  const own = all.find((f) => f.key === factKey);
  const ownUrl = httpUrl(own?.imageUrl);
  const seen = new Set(ownUrl ? [ownUrl] : []);
  const out = [];
  for (const f of all) {
    const url = httpUrl(f.imageUrl);
    if (f.key === factKey || !CUE_LAYER[f.kind] || TEXT_KINDS.has(f.kind) || !url || seen.has(url) || !isVerifiedFact(f, now)) continue;
    seen.add(url);
    out.push({ key: f.key, kind: f.kind, label: sanitizeUntrusted(f.name || f.text || f.kind, 60), imageUrl: url, sourceUrl: String(f.sourceUrl) });
  }
  return out;
}
function hash(s) { let h = 5381; for (const c of String(s)) h = (Math.imul(h, 33) + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); }

/**
 * @param {{
 *   facts: Array<object>, approved: Iterable<string>, assets?: { logo?: object, screenshot?: object },
 *   typed?: { businessName?: string },
 *   layers: Array<{ id: string, kind: string, visible?: boolean, startFrame?: number, endFrame?: number }>,
 *   timing: { source: string, verified: boolean, words: Array<{ word: string, startSec: number, endSec: number }> } | null,
 *   language?: string, fps?: number, trackStartSec?: number, totalFrames?: number, cueSec?: number, leadSec?: number, now?: number
 * }} i
 * @returns {{ cues: Array<object>, rejected: Array<{ key: string, kind: string, reason: string }>, skipped?: string }}
 */
export function planBusinessCues({ facts = [], approved = [], assets, replace = {}, phraseFor = {}, pool = facts, typed = {}, layers = [], takenLayers = [], timing, language = 'en', fps = 30, trackStartSec = 0, totalFrames, cueSec = 0, leadSec = 0.08, now = Date.now() }) {
  const rejected = [];
  if (!timing?.verified || timing.source === 'estimated' || !timing.words?.length) {
    return { cues: [], rejected, skipped: 'The word timing is estimated or missing, so nothing was placed at a spoken word. Verify the timing first.' };
  }
  const ok = new Set(approved);
  const all = [...facts, ...assetFacts(assets)].filter((f) => TEXT_KINDS.has(f.kind) || CUE_LAYER[f.kind]);
  const claimed = new Set(takenLayers); // one fact per layer (layers an earlier line of the same Add already uses are not offered again)
  const triggers = []; const meta = new Map();
  for (const f of all) {
    const kind = f.kind;
    if (!CUE_LAYER[kind]) continue; // business / testimonial facts are spoken, not drawn
    if (!ok.has(f.key)) { rejected.push({ key: f.key, kind, reason: 'Not approved.' }); continue; }
    if (!isVerifiedFact(f, now)) { rejected.push({ key: f.key, kind, reason: factProblem(f, now) || 'Not verified.' }); continue; }
    const wantText = TEXT_KINDS.has(kind);
    // the person swapped the recommended picture for another one read from the same website: only a verified picture of the pool qualifies
    const swap = !wantText && replace[f.key] ? pictureChoices(f.key, pool, assets, now).find((c) => c.key === replace[f.key]) : undefined;
    if (!wantText && replace[f.key] && !swap) { rejected.push({ key: f.key, kind, reason: 'The picture chosen to replace it is not a verified picture from the website, so the recommended one was used.' }); }
    const text = wantText ? sanitizeUntrusted(f.text || f.name, 120) : '';
    const imageUrl = wantText ? '' : swap ? swap.imageUrl : httpUrl(f.imageUrl);
    if (wantText ? !text : !imageUrl) { rejected.push({ key: f.key, kind, reason: wantText ? 'No readable text to show.' : 'No picture address (http or https) to show.' }); continue; }
    // a picture chosen by the meaning of a sentence appears when that sentence starts (its first words), not at the fact's own name
    const phrase = phraseFor[f.key] ? firstWords(phraseFor[f.key]) : kind === 'logo' ? firstWords(typed.businessName) : kind === 'screenshot' ? firstWords(f.phrase) : firstWords(f.name || f.text);
    if (!phrase) { rejected.push({ key: f.key, kind, reason: 'There is no spoken phrase to wait for.' }); continue; }
    const layerKind = CUE_LAYER[kind];
    // a website screenshot takes whichever picture slot is still free (the product picture first, then the service picture)
    const kindsToTry = kind === 'screenshot' ? [layerKind, 'serviceImage'] : [layerKind];
    let layer;
    for (const k of kindsToTry) { layer = layers.find((l) => l.kind === k && l.visible !== false && !claimed.has(l.id)) ?? layers.find((l) => l.kind === k && !claimed.has(l.id)); if (layer) break; }
    if (!layer) { rejected.push({ key: f.key, kind, reason: `This video has no free ${layerKind} layer to show it on.` }); continue; }
    claimed.add(layer.id);
    triggers.push({ trigger: f.key, layerId: layer.id, phrase });
    meta.set(f.key, { fact: f, layer, layerKind: layer.kind, phrase, apply: wantText ? { text } : { imageUrl }, swap });
  }
  const { cues: heard, missing } = visualCues(timing.words, triggers, language, timing.source, Number.MAX_SAFE_INTEGER, leadSec);
  for (const k of missing) { const m = meta.get(k); rejected.push({ key: k, kind: m.fact.kind, reason: `“${m.phrase}” is not in the spoken words, so it was not placed.` }); }
  const cap = totalFrames && totalFrames > 0 ? totalFrames : Number.MAX_SAFE_INTEGER;
  const cues = [];
  for (const c of heard) {
    const m = meta.get(c.trigger);
    const startFrame = Math.max(0, Math.round((trackStartSec + c.startSec) * fps));
    if (startFrame >= cap) { rejected.push({ key: c.trigger, kind: m.fact.kind, reason: 'Its moment is after the end of the video.' }); continue; }
    const endFrame = cueSec > 0 ? Math.min(cap, startFrame + Math.max(1, Math.round(cueSec * fps))) : (m.layer.endFrame !== undefined && m.layer.endFrame > startFrame ? m.layer.endFrame : (Number.isFinite(cap) && cap !== Number.MAX_SAFE_INTEGER ? cap : undefined));
    cues.push({
      id: `cue:${c.trigger}`, factKey: c.trigger, kind: m.fact.kind, layerId: m.layer.id, layerKind: m.layerKind, phrase: m.phrase, apply: m.apply,
      startSec: Number((startFrame / fps).toFixed(3)), endSec: endFrame !== undefined ? Number((endFrame / fps).toFixed(3)) : undefined, startFrame, endFrame,
      timingSource: c.source, approved: true,
      provenance: m.swap
        ? { sourceUrl: m.swap.sourceUrl, method: 'replaced-by-user', factKey: m.fact.key, pictureFactKey: m.swap.key, replaced: { imageUrl: httpUrl(m.fact.imageUrl), sourceUrl: String(m.fact.sourceUrl) } }
        : { sourceUrl: String(m.fact.sourceUrl), method: m.fact.method ?? null, factKey: m.fact.key },
    });
  }
  return { cues, rejected };
}

/**
 * The layer changes for a plan: what the preview and the export both read. Text is plain text; a picture is an address.
 * `animationDelay: 0`: the layer's own entrance delay (a template's card-flip or slide-wipe waits 0.5-1 s or more) is cleared, otherwise the offer or
 * call to action would appear that long after the word is spoken. The entrance animation itself still plays, starting at the spoken word.
 */
export function cuePatches(plan) {
  return plan.cues.map((c) => ({ layerId: c.layerId, patch: { visible: true, startFrame: c.startFrame, animationDelay: 0, ...(c.endFrame !== undefined ? { endFrame: c.endFrame } : {}), ...(c.apply.text ? { text: c.apply.text } : { imageUrl: c.apply.imageUrl }) } }));
}
