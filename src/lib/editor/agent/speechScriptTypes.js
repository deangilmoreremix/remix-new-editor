/**
 * Script types for the "Write a script" mode: marketing, product demonstration, service promotion, personalized outreach, video sales letter,
 * educational, approved testimonial introduction and call-to-action lines, plus "create a script for me" and scene-aware shortening / expansion.
 *
 * Everything is a template over FACTS THE PERSON TYPED (business, what it sells, who it is for, benefit, offer, call to action, website, phone,
 * steps, an approved testimonial). The templates add wording, never a claim, price or superlative: a sentence whose fact is missing is left out.
 * Each sentence is a SLOT with several wordings, so one sentence can be written again without losing the facts (see renderScript).
 * Typed text goes through sanitizeUntrusted and may not contain a {{token}} the person did not write; outreach lines use the person's own tokens and
 * always carry a fallback for viewers without those details.
 */
import { sanitizeUntrusted } from './speechScript.js';
import { shortenCandidates } from '../../../features/personalization/shared/personalization/localAI/fitting/shortenLine';

export const WORDS_PER_SECOND = 2.5;

export const SCRIPT_TYPES = [
  { id: 'marketing', label: 'Marketing', hint: 'Say who it is for, what it does and what to do next.' },
  { id: 'product', label: 'Product demonstration', hint: 'Introduce the product and walk through the steps you list.' },
  { id: 'service', label: 'Service promotion', hint: 'Present a service, who it helps and how to book it.' },
  { id: 'outreach', label: 'Personalized outreach', hint: 'A short personal note using {{firstName}} and {{companyName}}, each with a fallback.' },
  { id: 'vsl', label: 'Video sales letter', hint: 'Problem, answer, proof you approved, offer and call to action.' },
  { id: 'educational', label: 'Educational', hint: 'What the viewer will learn, the steps, and a recap.' },
  { id: 'testimonial', label: 'Testimonial introduction', hint: 'Introduces a testimonial YOU typed and approved. Nothing is invented.' },
  { id: 'cta', label: 'Call to action', hint: 'Closing lines from the offer, website and phone you typed.' },
];

export const FACT_FIELDS = [
  ['business', 'Business or brand'], ['what', 'What it is (product or service)'], ['audience', 'Who it is for'], ['benefit', 'Main benefit'],
  ['problem', 'Problem it solves'], ['offer', 'Offer'], ['cta', 'Call to action'], ['site', 'Website'], ['phone', 'Phone'],
  ['steps', 'Steps (one per line)'], ['topic', 'Topic (educational)'], ['testimonial', 'Approved testimonial'], ['author', 'Who said it'],
];

const clean = (v, max = 160) => sanitizeUntrusted(v, max);
const stop = (s) => (/[.!?]["”]?$/.test(s) ? s : `${s}.`);
const low = (s) => s.replace(/^./, (c) => c.toLowerCase());
const fill = (t, o) => t.replace(/(?<!\{)\{(\w+)\}(?!\})/g, (_m, k) => o[k] ?? '');
const pick = (list, v) => list[((v % list.length) + list.length) % list.length];
const steps = (f) => String(f.steps || '').split(/\r?\n/).map((s) => clean(s, 120)).filter(Boolean).slice(0, 8);
const ORD = ['First', 'Then', 'Next', 'After that', 'Finally'];

/** Typed facts, cleaned. Outreach tokens ({{firstName}}...) are kept only in the outreach type, written by the template itself. */
export function cleanFacts(raw = {}) {
  const o = {};
  for (const [k] of FACT_FIELDS) o[k] = k === 'steps' ? String(raw[k] ?? '').split(/\r?\n/).map((s) => clean(s, 120)).filter(Boolean).slice(0, 8).join('\n') : clean(raw[k], k === 'testimonial' ? 300 : 160);
  return o;
}

const SLOTS = {
  open: ['Welcome to {business}.', 'This is {business}.', 'Meet {business}.', 'Say hello to {business}.'],
  what: ['{business} offers {what}.', 'With {business}, you get {what}.', '{business} provides {what}.'],
  whatNoBiz: ['Here is {what}.', 'Meet {what}.', 'This is {what}.'],
  audience: ['It is made for {audience}.', 'It is for {audience}.', 'Built for {audience}.'],
  benefit: ['The main benefit: {benefit}.', 'You get this: {benefit}.', 'What it does for you: {benefit}.'],
  problem: ['Struggling with {problem}?', 'Tired of {problem}?', 'Dealing with {problem}?'],
  offer: ['Here is the offer: {offer}.', 'Right now: {offer}.', 'The offer is {offer}.'],
  cta: ['{cta}.', 'Ready? {cta}.', 'So, {ctaLow}.'],
  visit: ['Visit {site}.', 'Find out more at {site}.', 'You can find us at {site}.'],
  call: ['Call {phone}.', 'Call us on {phone}.', 'Phone {phone}.'],
  step: ['{ord}, {stepLow}.', '{ord}: {step}.', '{ord} you {stepLow}.'],
  learn: ['In this video you will learn {topic}.', 'Today we cover {topic}.', 'This video explains {topic}.'],
  recap: ['To recap: {list}.', 'In short: {list}.', 'Remember: {list}.'],
  thanks: ['Thanks for watching.', 'Thank you for your time.', 'That is all for now. Thank you.'],
  testIntro: ['Here is what {author} says about {business}.', '{author} shares this about {business}.', 'In the words of {author}, about {business}:'],
  testIntroAnon: ['Here is what one customer says about {business}.', 'A customer shares this about {business}.', 'In a customer\'s own words:'],
  quote: ['“{testimonial}”', 'They said: “{testimonial}”', '“{testimonial}”'],
  hello: ['Hi {{firstName}}, this short video is for {{companyName}}.', 'Hello {{firstName}}, here is a quick note for {{companyName}}.', '{{firstName}}, this is for {{companyName}}.'],
  helloFallback: ['Hi there, this short video is for you.', 'Hello, here is a quick note for you.', 'This is a quick note for you.'],
  thanksTo: ['Thank you, {{firstName}}.', '{{firstName}}, thank you for watching.', 'Thanks, {{firstName}}.'],
  thanksToFallback: ['Thank you for watching.', 'Thank you for watching.', 'Thanks for watching.'],
};
export const slotVariants = (slot) => (SLOTS[slot] ? SLOTS[slot].length : 1);

/** Renders one slot with facts, in wording number `variant`. `ctx` carries step number / list for the steps. */
export function renderSlot(slot, facts, variant = 0, ctx = {}) {
  const f = cleanFacts(facts);
  const cta = stop(f.cta).replace(/[.]$/, '');
  const s = ctx.step ? ctx.step.replace(/[.!?]+$/, '') : '';
  const o = {
    business: f.business, what: low(f.what), audience: f.audience, benefit: low(f.benefit).replace(/[.!?]+$/, ''), problem: low(f.problem).replace(/[.!?]+$/, ''), offer: low(f.offer).replace(/[.!?]+$/, ''),
    cta, ctaLow: low(cta), site: f.site.replace(/^https?:\/\//i, '').replace(/\/$/, ''), phone: f.phone, topic: low(f.topic), testimonial: f.testimonial.replace(/[.!?]+$/, '') + '.', author: f.author,
    ord: ctx.ord || ORD[0], step: s, stepLow: low(s), list: ctx.list || '',
  };
  const t = pick(SLOTS[slot] || ['{what}'], variant);
  return fill(t, o).replace(/\s+/g, ' ').replace(/\.\./g, '.').replace(/\.”\.$/, '.”').trim();
}

const seg = (kind, slot, facts, extra = {}) => ({ kind, slot, ctx: extra.ctx, fallbackSlot: extra.fallbackSlot, variant: 0, facts });

/** The slots a type is made of, given the facts. A slot whose fact is missing is left out; `missing` lists what would make the script longer. */
export function planScript(type, factsRaw) {
  const f = cleanFacts(factsRaw);
  const out = []; const missing = [];
  const need = (k, why) => { if (!f[k]) { missing.push(why || k); return false; } return true; };
  const listSteps = () => steps(f).forEach((s, i) => out.push(seg('step', 'step', f, { ctx: { ord: ORD[Math.min(i, ORD.length - 1)], step: s } })));
  switch (type) {
    case 'marketing':
      if (need('business', 'business name')) out.push(seg('open', 'open', f));
      if (f.business && f.what) out.push(seg('what', 'what', f)); else if (f.what) out.push(seg('what', 'whatNoBiz', f)); else missing.push('what it is');
      if (f.audience) out.push(seg('audience', 'audience', f));
      if (f.benefit) out.push(seg('benefit', 'benefit', f));
      if (f.offer) out.push(seg('offer', 'offer', f));
      if (f.cta) out.push(seg('cta', 'cta', f));
      break;
    case 'product':
      if (f.business && f.what) out.push(seg('what', 'what', f)); else if (f.what) out.push(seg('what', 'whatNoBiz', f)); else missing.push('the product');
      listSteps(); if (!steps(f).length) missing.push('steps');
      if (f.benefit) out.push(seg('benefit', 'benefit', f));
      if (f.cta) out.push(seg('cta', 'cta', f));
      break;
    case 'service':
      if (f.business && f.what) out.push(seg('what', 'what', f)); else if (f.what) out.push(seg('what', 'whatNoBiz', f)); else missing.push('the service');
      if (f.audience) out.push(seg('audience', 'audience', f));
      if (f.benefit) out.push(seg('benefit', 'benefit', f));
      if (f.offer) out.push(seg('offer', 'offer', f));
      if (f.cta) out.push(seg('cta', 'cta', f));
      if (f.phone) out.push(seg('call', 'call', f));
      break;
    case 'outreach':
      out.push(seg('hello', 'hello', f, { fallbackSlot: 'helloFallback' }));
      if (f.business && f.what) out.push(seg('what', 'what', f));
      if (f.benefit) out.push(seg('benefit', 'benefit', f));
      if (f.offer) out.push(seg('offer', 'offer', f));
      if (f.cta) out.push(seg('cta', 'cta', f));
      out.push(seg('thanks', 'thanksTo', f, { fallbackSlot: 'thanksToFallback' }));
      if (!f.business) missing.push('business name');
      break;
    case 'vsl':
      if (f.problem) out.push(seg('problem', 'problem', f)); else missing.push('the problem');
      if (f.business && f.what) out.push(seg('what', 'what', f)); else if (f.what) out.push(seg('what', 'whatNoBiz', f));
      if (f.benefit) out.push(seg('benefit', 'benefit', f));
      if (f.testimonial) { out.push(seg('testimonial-intro', f.author ? 'testIntro' : 'testIntroAnon', f)); out.push(seg('testimonial', 'quote', f)); }
      if (f.offer) out.push(seg('offer', 'offer', f)); else missing.push('the offer');
      if (f.cta) out.push(seg('cta', 'cta', f)); else missing.push('the call to action');
      break;
    case 'educational': {
      if (f.topic) out.push(seg('learn', 'learn', f)); else missing.push('the topic');
      listSteps(); if (!steps(f).length) missing.push('steps');
      const st = steps(f);
      if (st.length > 1) out.push({ ...seg('recap', 'recap', f, { ctx: { list: st.map((s) => low(s.replace(/[.!?]+$/, ''))).join(', then ') } }) });
      out.push(seg('thanks', 'thanks', f));
      break;
    }
    case 'testimonial':
      if (!f.testimonial) { missing.push('the testimonial you approved'); break; }
      out.push(seg('testimonial-intro', f.author && f.business ? 'testIntro' : f.business ? 'testIntroAnon' : 'quote', f));
      if (f.business || f.author) out.push(seg('testimonial', 'quote', f));
      break;
    case 'cta':
      if (f.cta) out.push(seg('cta', 'cta', f)); else missing.push('the call to action');
      if (f.offer) out.push(seg('offer', 'offer', f));
      if (f.site) out.push(seg('visit', 'visit', f));
      if (f.phone) out.push(seg('call', 'call', f));
      break;
    default: break;
  }
  return { slots: out, missing };
}

/** A segment (for speechModes) from a slot. */
export function slotToSegment(slot, makeSegment) {
  const variant = slot.variant || 0;
  const text = renderSlot(slot.slot, slot.facts, variant, slot.ctx);
  const fallback = slot.fallbackSlot ? renderSlot(slot.fallbackSlot, slot.facts, variant, slot.ctx) : '';
  return makeSegment({ text, fallback, origin: 'generated', approved: false, kind: slot.kind, gen: { type: 'script', variant, args: { slot: slot.slot, fallbackSlot: slot.fallbackSlot, ctx: slot.ctx, facts: slot.facts } }, provenance: [{ key: 'typed:script', kind: 'typed' }] });
}

/** Wording `variant` of a script segment (used by speechModes.renderGen). */
export function renderScriptGen(gen, variant) {
  const a = gen.args || {};
  return renderSlot(a.slot, a.facts, variant, a.ctx);
}
export const scriptGenVariants = (gen) => slotVariants(gen?.args?.slot);

/**
 * Writes the script for a type. Returns { segments, missing }. With no usable facts it returns no segments and says what to type.
 */
export function writeScript(type, facts, makeSegment) {
  const plan = planScript(type, facts);
  return { segments: plan.slots.map((s) => slotToSegment(s, makeSegment)), missing: plan.missing };
}

/** "Create a script for me": picks the type the typed facts fit best (a testimonial and offer: sales letter; steps: product; a problem: sales letter; else marketing). */
export function chooseScriptType(factsRaw) {
  const f = cleanFacts(factsRaw);
  if (f.problem && (f.offer || f.cta)) return 'vsl';
  if (steps(f).length >= 2 && f.topic) return 'educational';
  if (steps(f).length >= 2) return 'product';
  if (f.what && f.audience && !f.offer) return 'service';
  return 'marketing';
}
export function autoScript(facts, makeSegment) {
  const type = chooseScriptType(facts);
  const r = writeScript(type, facts, makeSegment);
  return { ...r, type };
}

// ---- scene-aware shortening and expansion -------------------------------------------------------------------------------------------------

export const wordCount = (t) => (String(t).trim() ? String(t).trim().split(/\s+/).length : 0);
export const wordBudgetFor = (sceneSec) => Math.max(1, Math.floor(sceneSec * WORDS_PER_SECOND));

/**
 * Makes a line fit a scene's word budget without cutting anything that must stay: only low-value words go (shortenLine.ts), and the typed
 * names, offer, call to action, website and phone are protected. Returns { text, changed, fits, removed, budget, words }.
 */
export function shortenToScene(text, sceneSec, { language = 'en', facts = {} } = {}) {
  const budget = wordBudgetFor(sceneSec);
  const f = cleanFacts(facts);
  const keep = [f.business, f.offer, f.cta, f.site, f.phone, f.author].filter(Boolean);
  const words = wordCount(text);
  if (words <= budget) return { text, changed: false, fits: true, removed: [], budget, words };
  const cands = shortenCandidates(text, { language, keep });
  const best = cands.find((c) => wordCount(c.text) <= budget) || cands[cands.length - 1];
  if (!best) return { text, changed: false, fits: false, removed: [], budget, words, why: 'Nothing can be removed without touching a name, number, offer or call to action. Raise the scene length, speed or write it shorter.' };
  const fits = wordCount(best.text) <= budget;
  return { text: best.text, changed: true, fits, removed: best.removed, budget, words: wordCount(best.text), ...(fits ? {} : { why: 'Shortened as far as is safe; the line is still longer than the scene. Nothing was cut off.' }) };
}

/**
 * Adds only what the person typed to a line that is much shorter than its scene: the benefit, the offer, the call to action, the website
 * (in that order, each only if the line does not already say it). Never adds a sentence the facts do not hold.
 */
export function expandToScene(text, sceneSec, facts = {}, { minFill = 0.6 } = {}) {
  const budget = wordBudgetFor(sceneSec);
  const f = cleanFacts(facts);
  let out = String(text).trim();
  const have = (s) => s && out.toLowerCase().includes(s.toLowerCase().replace(/[.!?]+$/, ''));
  const added = [];
  if (wordCount(out) >= budget * minFill) return { text: out, changed: false, fits: true, added, budget, words: wordCount(out) };
  const candidates = [
    f.benefit && !have(f.benefit) && ['benefit', renderSlot('benefit', f, 0)],
    f.offer && !have(f.offer) && ['offer', renderSlot('offer', f, 0)],
    f.cta && !have(f.cta) && ['call to action', renderSlot('cta', f, 0)],
    f.site && !have(f.site) && ['website', renderSlot('visit', f, 0)],
  ].filter(Boolean);
  for (const [name, sentence] of candidates) {
    if (wordCount(`${out} ${sentence}`) > budget) continue;
    out = `${out} ${sentence}`.trim(); added.push(name);
    if (wordCount(out) >= budget * minFill) break;
  }
  const words = wordCount(out);
  return { text: out, changed: added.length > 0, fits: words <= budget, added, budget, words, ...(added.length ? {} : { why: 'There is nothing more you typed (benefit, offer, call to action, website) to add that fits the scene.' }) };
}
