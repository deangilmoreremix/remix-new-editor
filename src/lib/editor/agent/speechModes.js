/**
 * Smart Speech modes: what each mode is, when it can run, and the deterministic script generators behind them.
 *
 * A script is a list of SEGMENTS: { id, text, fallback, speaker, sceneIndex, startSec, endSec, origin, approved, gen, cue, provenance }.
 *   origin   'typed' (the person wrote it), 'edited' (a generated line the person changed) or 'generated' (written by a template
 *            here; it must be approved before it is voiced).
 *   gen      what the line was made from, so one sentence can be written again in another wording without losing the facts.
 *   cue      an image to show when the line's phrase is spoken ({ phrase, imageUrl, kind }).
 *   provenance  where each fact in the line came from (page URL), shown next to the line.
 *
 * Generators are templates over facts the person already has: the video's own text and speech, the business name they typed, and
 * website facts they ticked as approved. They never add a claim, a price or a superlative of their own. Website text is untrusted
 * data: it is sanitized (speechScript.sanitizeUntrusted) and only ever placed inside a template as quoted words.
 */
import { sanitizeUntrusted, hasToken } from './speechScript.js';
import { renderScriptGen, scriptGenVariants } from './speechScriptTypes.js';

/** Every mode, in menu order. `needs` names the services the host must provide; a mode whose service is missing is not shown. */
export const MODES = [
  { id: 'add', label: 'Add narration', hint: 'Type a line, pick a voice, add it to the Voiceover track.', needs: [] },
  { id: 'replace', label: 'Replace narration', hint: 'Transcribe the narration that is there, edit the words, speak them with a new voice.', needs: ['transcribeSource'] },
  { id: 'words', label: 'Personalize words', hint: 'Change a name or phrase inside the original narration and keep the rest of the audio.', needs: ['personalizeWords'] },
  { id: 'video', label: 'From the video', hint: 'A script from what the video shows and says (on-screen text, speech, scene descriptions).', needs: ['sceneLines'] },
  { id: 'scenes', label: 'Scene by scene', hint: 'One line per scene, placed where the scene starts. Write, edit or rewrite each one.', needs: ['sceneLines'] },
  { id: 'speakers', label: 'Several speakers', hint: 'A conversation: a different voice for each speaker.', needs: [] },
  { id: 'human', label: 'Record or upload', hint: 'Use a human voice: record with the microphone or choose an audio file, then align and caption it.', needs: ['persistAudio'] },
  { id: 'hybrid', label: 'Keep original + add', hint: 'Add a voiceover and keep the original sound, lowered under the voice.', needs: ['setOriginalVolume'] },
  { id: 'bookends', label: 'Intro and outro', hint: 'A personalized opening at the start and closing at the end of the video.', needs: [] },
  { id: 'write', label: 'Write a script', hint: 'Pick a kind of script (marketing, product demo, service, outreach, sales letter, educational, testimonial, call to action), type the facts, then approve each line.', needs: [] },
  { id: 'dub', label: 'Translate and dub', hint: 'Translate the narration into other languages and speak it with a voice for each language (the Dub panel).', needs: ['openDub'] },
  { id: 'multilingual', label: 'Personalized in several languages', hint: 'One personalized narration per recipient, each in the language in the recipient list (the Batch panel).', needs: ['openBatch'] },
  { id: 'website', label: 'From the website', hint: 'A script from website facts you approve, with the product pictures shown when they are spoken.', needs: ['profileFacts'] },
];

/** Modes this host can run. A mode is hidden, not disabled, when something it needs is missing. */
export function availableModes(services = {}) {
  return MODES.filter((m) => m.needs.every((n) => typeof services[n] === 'function'));
}

let seq = 0;
export const newSegmentId = () => `seg-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function makeSegment(patch = {}) {
  return { id: newSegmentId(), text: '', fallback: '', speaker: '', origin: 'typed', approved: false, ...patch };
}

// ---- template banks (neutral wording, no claims) -----------------------------------------------------------------------------------------

const clean = (v) => sanitizeUntrusted(v, 160);
const stop = (s) => (/[.!?]["”]?$/.test(s) ? s : `${s}.`);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_m, k) => o[k] ?? '');

const BANK = {
  intro: ['Welcome to {name}.', 'This is {name}.', 'Meet {name}.', 'Say hello to {name}.'],
  introAt: ['Welcome to {name} in {place}.', '{name}, in {place}.', 'Meet {name}, in {place}.'],
  product: ['Take a look at {name}.', 'Here is {name}.', 'Introducing {name}.', '{name} is on offer.'],
  service: ['{name} is one of the services offered.', 'Ask about {name}.', 'Services include {name}.', 'They offer {name}.'],
  offer: ['Here is the current offer: {text}', 'Special offer: {text}', '{text}'],
  testimonial: ['One customer says: “{text}”', 'Here is what a customer said: “{text}”'],
  owner: ['Meet {name}, the {role} of {business}.', '{name} is the {role} of {business}.', 'Your host is {name}, {role}.'],
  ownerNoBiz: ['Meet {name}, the {role}.', 'Your host is {name}, {role}.'],
  testimonialBy: ['{author} says: “{text}”', 'In the words of {author}: “{text}”'],
  cta: ['{text}', 'Ready? {text}', 'So, {lower}'],
  visit: ['Visit {site}.', 'Find out more at {site}.', 'You can find it at {site}.'],
  call: ['Call {phone}.', 'Call us on {phone}.', 'Phone {phone}.'],
  scene: { 'on-screen-text': ['{text}', 'Take a look: {text}', 'Here it is: {text}'], description: ['{text}', 'Here, {lower}'], 'original-speech': ['{text}'], 'business-facts': ['{text}'] },
};
const pick = (list, variant) => list[((variant % list.length) + list.length) % list.length];

/** Renders the line a `gen` describes, in wording number `variant`. Returns the text (never has a {{token}} from scraped data). */
export function renderGen(gen, variant = 0) {
  const a = gen.args || {};
  switch (gen.type) {
    case 'intro': return a.place ? fill(pick(BANK.introAt, variant), { name: a.name, place: a.place }) : fill(pick(BANK.intro, variant), { name: a.name });
    case 'product': return stop(fill(pick(BANK.product, variant), { name: a.name }));
    case 'service': return stop(fill(pick(BANK.service, variant), { name: a.name }));
    case 'offer': return fill(pick(BANK.offer, variant), { text: stop(a.text) });
    case 'testimonial': return a.author ? fill(pick(BANK.testimonialBy, variant), { author: a.author, text: a.text.replace(/[.!?]+$/, '') }).replace(/([^.!?”])$/, '$1.') : fill(pick(BANK.testimonial, variant), { text: a.text.replace(/[.!?]+$/, '') }).replace(/([^.!?”])$/, '$1.');
    case 'owner': return a.business ? fill(pick(BANK.owner, variant), { name: a.name, role: a.role, business: a.business }) : fill(pick(BANK.ownerNoBiz, variant), { name: a.name, role: a.role });
    case 'cta': return stop(fill(pick(BANK.cta, variant), { text: stop(a.text).replace(/\.$/, ''), lower: a.text.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase()) }).replace(/\.\./g, '.'));
    case 'screenshot': return 'Take a look at our website.';
    case 'closing': return [a.cta && stop(a.cta.replace(/\.$/, '')), a.site && fill(pick(BANK.visit, variant), { site: a.site }), a.phone && fill(pick(BANK.call, variant), { phone: a.phone })].filter(Boolean).join(' ');
    case 'scene': {
      const bank = BANK.scene[a.source] || ['{text}'];
      return stop(fill(pick(bank, variant), { text: a.text.replace(/[.!?]+$/, ''), lower: a.text.replace(/^./, (c) => c.toLowerCase()).replace(/[.!?]+$/, '') }));
    }
    case 'script': return renderScriptGen(gen, variant);
    default: return '';
  }
}
/** How many wordings a generated line has. One means it cannot be written again (e.g. a speaker's own words). */
export function variantCount(gen) {
  switch (gen?.type) {
    case 'intro': return gen.args?.place ? BANK.introAt.length : BANK.intro.length;
    case 'product': return BANK.product.length;
    case 'service': return BANK.service.length;
    case 'offer': return BANK.offer.length;
    case 'testimonial': return gen.args?.author ? BANK.testimonialBy.length : BANK.testimonial.length;
    case 'owner': return gen.args?.business ? BANK.owner.length : BANK.ownerNoBiz.length;
    case 'cta': return BANK.cta.length;
    case 'closing': return BANK.visit.length;
    case 'scene': return (BANK.scene[gen.args?.source] || [1]).length;
    case 'script': return scriptGenVariants(gen);
    default: return 1;
  }
}

/** Writes one generated segment again in the next wording. Returns the segment unchanged when it cannot be (typed or one wording). */
export function regenerateSegment(seg) {
  if (!seg.gen || variantCount(seg.gen) < 2) return seg;
  const variant = ((seg.gen.variant || 0) + 1) % variantCount(seg.gen);
  const gen = { ...seg.gen, variant };
  return { ...seg, text: renderGen(gen, variant), gen, origin: 'generated', approved: false };
}
export const canRegenerate = (seg) => !!seg.gen && variantCount(seg.gen) > 1;

/** Rewrites everything except approved segments, which are kept exactly as they are. */
export function regenerateUnapproved(segments) {
  return segments.map((s) => (s.approved ? s : regenerateSegment(s)));
}

// ---- scenes (from a VideoContentIndex, or from the timeline) ---------------------------------------------------------------------------

/**
 * One segment per scene. `scenes` come from the host (sceneScript.narrationForScenes, or the timeline's own clips and titles):
 * { index, startSec, endSec, text, source, basis, wordBudget, recommendation, needsConfirmation }.
 * A scene with no text becomes an empty segment the person fills in; nothing is invented to fill it.
 */
export function scenesToSegments(scenes) {
  return scenes.map((s) => makeSegment({
    sceneIndex: s.sceneIndex ?? s.index, startSec: s.startSec, endSec: s.endSec, wordBudget: s.wordBudget,
    text: s.text || '', origin: s.text ? 'generated' : 'typed', approved: false,
    basis: s.basis, source: s.source, recommendation: s.recommendation, needsConfirmation: s.needsConfirmation || [],
    gen: s.text ? { type: 'scene', variant: 0, args: { text: s.text, source: s.source } } : undefined,
  }));
}

/** The video's narration as one script (one sentence per scene). */
export function scenesToScript(scenes) {
  return scenes.map((s) => (s.text || '').trim()).filter(Boolean).join(' ');
}

// ---- website facts (Scrapling) ---------------------------------------------------------------------------------------------------------

/**
 * A fact is VERIFIED when it has real provenance: a page address it was read from, readable text left after sanitizing, and (for an
 * offer) it has not expired. Only verified facts the person also APPROVED can appear in a script.
 * fact: { key, kind: 'business'|'product'|'service'|'offer'|'testimonial'|'cta'|'contact'|'owner', name?, text?, author?, imageUrl?, sourceUrl?, validUntil? }
 */
export function isVerifiedFact(f, now = Date.now()) {
  if (!f || !f.key || !f.kind) return false;
  if (!/^https?:\/\//i.test(String(f.sourceUrl || ''))) return false;
  if (!clean(f.name || f.text)) return false;
  if (f.validUntil) { const t = Date.parse(f.validUntil); if (Number.isFinite(t) && t < now) return false; }
  return true;
}

/** Why a fact cannot be used yet, for the checklist. */
export function factProblem(f, now = Date.now()) {
  if (!/^https?:\/\//i.test(String(f?.sourceUrl || ''))) return 'No page address to check it against';
  if (!clean(f.name || f.text)) return 'Nothing readable left in it';
  if (f.validUntil && Date.parse(f.validUntil) < now) return 'This offer has expired';
  return '';
}

/**
 * The website script: only approved + verified facts. `typed` is what the person typed themselves (business name, website, phone,
 * place); those count as theirs and need no tick. Returns { segments, skipped } where `skipped` lists approved facts left out and why.
 */
export function websiteSegments(facts, approved, typed = {}, now = Date.now()) {
  const ok = new Set(approved || []);
  const used = facts.filter((f) => ok.has(f.key));
  const skipped = used.filter((f) => !isVerifiedFact(f, now)).map((f) => ({ key: f.key, reason: factProblem(f, now) }));
  const good = used.filter((f) => isVerifiedFact(f, now));
  const segs = [];
  const prov = (f) => [{ key: f.key, kind: f.kind, sourceUrl: f.sourceUrl, method: f.method }];
  const name = clean(typed.businessName) || clean(good.find((f) => f.kind === 'business')?.name);
  if (name) {
    const place = clean(typed.location);
    const biz = good.find((f) => f.kind === 'business');
    const gen = { type: 'intro', variant: 0, args: { name, ...(place ? { place } : {}) } };
    // the logo (approved like any fact) rides on the introduction: planBusinessCues shows it when the business name is spoken
    const logo = good.find((f) => f.kind === 'logo');
    segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'intro', provenance: [...(biz ? prov(biz) : [{ key: 'typed:businessName', kind: 'typed' }]), ...(logo ? prov(logo) : [])] }));
  }
  for (const f of good) {
    if (f.kind === 'product' || f.kind === 'service') {
      const gen = { type: f.kind, variant: 0, args: { name: clean(f.name) } };
      segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: f.kind, provenance: prov(f), ...(f.imageUrl ? { cue: { phrase: clean(f.name), imageUrl: f.imageUrl, kind: f.kind, alt: clean(f.name) } } : {}) }));
    } else if (f.kind === 'offer') {
      const gen = { type: 'offer', variant: 0, args: { text: clean(f.text) } };
      segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'offer', provenance: prov(f) }));
    } else if (f.kind === 'owner') {
      // a person the website names as its owner or founder: only when the person ticked this fact (they said the owner agrees to be named)
      const role = clean(f.text).toLowerCase();
      if (!role) continue;
      const gen = { type: 'owner', variant: 0, args: { name: clean(f.name), role, ...(name ? { business: name } : {}) } };
      segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'owner', provenance: prov(f) }));
    } else if (f.kind === 'testimonial') {
      const gen = { type: 'testimonial', variant: 0, args: { text: clean(f.text), ...(clean(f.author) ? { author: clean(f.author) } : {}) } };
      segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'testimonial', provenance: prov(f) }));
    }
  }
  // the website screenshot (approved like any fact): its own short line, so the picture appears while "our website" is spoken
  for (const f of good) {
    if (f.kind === 'screenshot') {
      const gen = { type: 'screenshot', variant: 0, args: {} };
      segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'screenshot', provenance: prov(f) }));
    }
  }
  const cta = good.find((f) => f.kind === 'cta');
  const site = clean(typed.website), phone = clean(typed.phone);
  if (cta || site || phone) {
    const gen = { type: 'closing', variant: 0, args: { cta: cta ? clean(cta.text) : '', site: site ? site.replace(/^https?:\/\//i, '').replace(/\/$/, '') : '', phone } };
    segs.push(makeSegment({ text: renderGen(gen), gen, origin: 'generated', kind: 'closing', provenance: cta ? prov(cta) : [{ key: 'typed:contact', kind: 'typed' }] }));
  }
  return { segments: segs.filter((s) => s.text && !hasToken(s.text)), skipped };
}

/** Where in the spoken line the picture appears: { cue, trigger } pairs for alignNarration.visualCues. */
export function cueTriggers(segments) {
  return segments.filter((s) => s.cue?.imageUrl && s.cue.phrase).map((s) => ({ trigger: s.id, layerId: s.cue.imageUrl, phrase: s.cue.phrase }));
}

// ---- several speakers ----------------------------------------------------------------------------------------------------------------

/** "Anna: Hello there" lines. A line with no "Name:" belongs to the previous speaker (or Speaker 1). */
export function parseSpeakerScript(text) {
  const out = [];
  let current = 'Speaker 1';
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([\p{L}][\p{L}\p{N} _.'-]{0,23}?)\s*:\s*(.+)$/u);
    if (m && !/^https?$/i.test(m[1])) { current = m[1].trim(); out.push({ speaker: current, text: m[2].trim() }); } else out.push({ speaker: current, text: line });
  }
  return out;
}
export const speakersIn = (lines) => [...new Set(lines.map((l) => l.speaker))];

// ---- intro and outro -----------------------------------------------------------------------------------------------------------------

export const DEFAULT_BOOKENDS = {
  intro: { text: 'Hi {{firstName}}, this video is for {{companyName}}.', fallback: 'Hi there, thanks for watching.' },
  outro: { text: 'Thank you, {{firstName}}.', fallback: 'Thank you for watching.' },
};

/** Intro at the start, outro ending at the end of the video. Each is a personalized line with its own fallback. */
export function bookendSegments({ intro, outro } = DEFAULT_BOOKENDS) {
  return [
    makeSegment({ kind: 'intro', text: intro.text, fallback: intro.fallback, origin: 'typed', place: 'start' }),
    makeSegment({ kind: 'outro', text: outro.text, fallback: outro.fallback, origin: 'typed', place: 'end' }),
  ];
}

/** Segments that need approval before they are voiced: generated by a template and not yet changed or approved. */
export const needsApproval = (segments) => segments.filter((s) => s.origin === 'generated' && !s.approved && s.text.trim());

/**
 * Moves a line that follows the previous one past any voiceover already on the timeline, so spoken lines never overlap.
 * Windows are `{ startSec, endSec }`; the line is `lengthSec` long. Returns the first start at or after `startSec` that is clear.
 */
export function clearOfVoiceovers(startSec, lengthSec, windows = []) {
  const ws = windows.filter((w) => Number.isFinite(w?.startSec) && Number.isFinite(w?.endSec) && w.endSec > w.startSec)
    .sort((a, b) => a.startSec - b.startSec);
  let at = startSec;
  for (let moved = true, guard = 0; moved && guard < 50; guard++) {
    moved = false;
    for (const w of ws) {
      if (at < w.endSec - 0.01 && at + lengthSec > w.startSec + 0.01) { at = w.endSec + 0.15; moved = true; }
    }
  }
  return at;
}

/**
 * Where an intro (`place: 'start'`) or outro (`place: 'end'`) goes without landing on top of a voiceover that is already on the timeline.
 * The intro wants 0 s and the outro wants to end exactly at the end of the video; when that spot is taken the line moves to the first clear
 * moment after the voiceover that is in the way (so the outro may end after the video and the video grows), and `note` says so.
 * Returns { startSec, moved, note }.
 */
export function placeBookend(place, lengthSec, videoSec, windows = []) {
  const wanted = place === 'end' && Number.isFinite(videoSec) ? Math.max(0, videoSec - lengthSec) : 0;
  const at = clearOfVoiceovers(wanted, lengthSec, windows);
  const moved = at > wanted + 0.001;
  const where = place === 'end' ? 'closing' : 'introduction';
  const fmt = (n) => `${n.toFixed(1)} s`;
  const note = moved
    ? `The ${where} starts at ${fmt(at)} instead of ${fmt(wanted)} because a voiceover is already playing there; lines never overlap.${place === 'end' && Number.isFinite(videoSec) && at + lengthSec > videoSec + 0.05 ? ` The video grows to ${fmt(at + lengthSec)}.` : ''}`
    : '';
  return { startSec: at, moved, note };
}
