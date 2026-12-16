// "Generate Sales Pitch": a LOCAL, deterministic pitch/script builder. No network, no AI credits, no randomness, no clock.
// The same input always gives the same pitch, so it can be tested, copied and sent to the teleprompter with no surprises.
//
// It writes the SELLER's side of a call to a business: opening, value statement, discovery questions, objection answers and a close.
// Every claim about the business comes from a `discovered` fact the caller already holds; everything inferred from the industry
// (pains, the angle) is returned as an `assumed` fact and worded as a question or "many {industry} tell us", never as a fact.
import { INDUSTRIES, OBJECTIONS } from '../../data/smartsales/industries.js';
import type { BriefingFact } from './briefing';
import { industryIdFor } from './briefing';

interface IndustryRow { id: string; name: string; painPoints: string[]; offer: string; objections: string[]; buyer: string }
interface ObjectionRow { id: string; label: string; rebuttal: string; question: string }
const IND = INDUSTRIES as unknown as IndustryRow[];
const OBJ = OBJECTIONS as unknown as ObjectionRow[];

export interface PitchInput {
  businessName: string;
  industryId?: string;
  /** Free-text category, matched to an industry when `industryId` is absent or unknown. */
  category?: string;
  facts?: BriefingFact[];
  videoTitle?: string;
}

export interface ObjectionAnswer { id: string; label: string; answer: string; followUp: string }
export interface Pitch {
  businessName: string;
  industryId: string | null;
  industryName: string | null;
  opening: string;
  value: string;
  discoveryQuestions: string[];
  objectionAnswers: ObjectionAnswer[];
  close: string;
  /** The industry pain, as a question to the business (an assumption, worded as one). Empty when the industry is unknown. */
  hook: string;
  /** One generic sentence about what the service does for this kind of business. Never a claim about the business itself. */
  offer: string;
  /** What the pitch took from `discovered` facts, and what it only assumed. */
  basedOn: BriefingFact[];
  assumptions: BriefingFact[];
  /** The lines to read aloud (opening, value, close), one per line, for the teleprompter. */
  spoken: string;
  /** Everything, with headings, for copying. */
  text: string;
}

const DEFAULT_OBJECTIONS = ['too-expensive', 'send-me-information', 'need-to-think-about-it', 'no-time'];
const MAX_SPOKEN = 5800; // the teleprompter keeps 6000 characters

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const stripEnd = (s: string) => s.replace(/[.\s]+$/, '');
const firstSentence = (s: string) => (s.match(/^[^.!?]+[.!?]?/)?.[0] ?? s).trim();

export function resolveIndustry(input: { industryId?: string; category?: string }): IndustryRow | null {
  const byId = input.industryId ? IND.find((i) => i.id === input.industryId) : undefined;
  if (byId) return byId;
  const guessed = industryIdFor(input.category);
  return guessed ? IND.find((i) => i.id === guessed) ?? null : null;
}

/** Objection ids ranked by how likely THIS business is to raise them: the industry's own list first, nudged by what was discovered. Stable and deterministic. */
export function relevantObjectionIds(input: { industryId?: string; category?: string; facts?: BriefingFact[] }, limit = 4): string[] {
  const industry = resolveIndustry(input);
  const base = [...(industry?.objections ?? DEFAULT_OBJECTIONS)];
  const discovered = (input.facts ?? []).filter((f) => f.provenance === 'discovered').map((f) => f.text.toLowerCase());
  const has = (rx: RegExp) => discovered.some((t) => rx.test(t));
  const bump = (id: string) => { const at = base.indexOf(id); if (at > 0) { base.splice(at, 1); base.unshift(id); } else if (at === -1) base.unshift(id); };
  if (has(/offer|discount|price|sale|%/)) bump('too-expensive');
  if (has(/no promotional video/)) bump('dont-understand-the-value');
  if (has(/testimonial|rating|review/)) { const at = base.indexOf('concerned-about-results'); if (at !== -1 && at < base.length - 1) { base.splice(at, 1); base.push('concerned-about-results'); } } // proof is already published: less likely to be the objection
  const known = new Set(OBJ.map((o) => o.id));
  return [...new Set(base)].filter((id) => known.has(id)).slice(0, limit);
}

export function generatePitch(input: PitchInput): Pitch {
  const name = (input.businessName || '').trim() || 'your business';
  const industry = resolveIndustry(input);
  const noun = industry ? lc(industry.name) : 'businesses like yours';
  const discovered = (input.facts ?? []).filter((f) => f.provenance === 'discovered');
  const usedFact = discovered.find((f) => !/^(Based in|Has a)/.test(f.text)) ?? discovered[0];
  const video = (input.videoTitle || '').trim();

  const opening = usedFact
    ? `Hi, this is [your name]. I was looking at ${name} (${stripEnd(usedFact.text)}). Do you have two minutes?`
    : `Hi, this is [your name]. I'm calling about ${name}. Is now an okay moment for two minutes?`;

  const painA = industry?.painPoints[0];
  const painB = industry?.painPoints[1];
  const assumptions: BriefingFact[] = [];
  if (painA) assumptions.push({ text: `Many ${noun} struggle with this: ${lc(stripEnd(painA))}`, provenance: 'assumed' });
  if (painB) assumptions.push({ text: `Many ${noun} also struggle with this: ${lc(stripEnd(painB))}`, provenance: 'assumed' });

  const offerLine = industry ? firstSentence(industry.offer.split(/(?<=\.)\s/).filter((s) => !/\$/.test(s))[0] ?? industry.offer).replace(/^SmartVideo /, 'We ') : '';
  const hook = painA ? `Many ${noun} tell us that ${lc(stripEnd(painA))}. Is that true for you?` : '';
  const offerSentence = offerLine ? `${stripEnd(offerLine)}.` : '';
  const value = [
    video ? `I made a short video called "${video}" for ${name}.` : `I put together a short personalised video for ${name}.`,
    painA ? `Many ${noun} tell us that ${lc(stripEnd(painA))}. Is that true for you?` : `The idea is simple: show your customers who you are before they ever call.`,
    offerLine ? `${stripEnd(offerLine)}.` : '',
  ].filter(Boolean).join(' ');

  const ids = relevantObjectionIds(input);
  const objectionAnswers: ObjectionAnswer[] = ids.map((id) => {
    const o = OBJ.find((x) => x.id === id) as ObjectionRow;
    return { id: o.id, label: o.label, answer: o.rebuttal, followUp: o.question };
  });

  const discoveryQuestions = [
    `How do new customers find ${name} today?`,
    ...objectionAnswers.slice(0, 2).map((o) => o.followUp),
    `If this worked, what would a good result look like for you in 90 days?`,
  ];
  const unique = [...new Set(discoveryQuestions)];

  const close = `Would it make sense to spend 20 minutes next week looking at the video together? I can do [day] or [day]. Nothing is sent to anyone until you say so.`;

  const spoken = [`[pause]`, opening, value, close].join('\n').slice(0, MAX_SPOKEN);
  const text = [
    `SALES PITCH FOR ${name.toUpperCase()}${industry ? ` (${industry.name})` : ''}`,
    '',
    'OPENING', opening, '',
    'VALUE', value, '',
    'DISCOVERY QUESTIONS', ...unique.map((q, i) => `${i + 1}. ${q}`), '',
    'IF THEY SAY...', ...objectionAnswers.flatMap((o) => [`"${o.label}"`, `  -> ${o.answer}`]), '',
    'CLOSE', close, '',
    'Practice material only. Facts marked as discovered came from the business\'s own website or listing; the rest is an assumption to test on the call.',
  ].join('\n');

  return {
    businessName: name,
    industryId: industry?.id ?? null,
    industryName: industry?.name ?? null,
    opening, value, discoveryQuestions: unique, objectionAnswers, close, hook, offer: offerSentence,
    basedOn: usedFact ? [usedFact] : [],
    assumptions, spoken, text,
  };
}
