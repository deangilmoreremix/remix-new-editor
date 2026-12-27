/**
 * The debrief's measurable half: did the salesperson achieve the scenario's three objectives, and how did they do on the nine things
 * a sales call is judged on. Everything here is read from the dialogue state and the transcript the engine already kept, so every
 * line of evidence is something the salesperson said or did. Pure, local, no network.
 *
 * SIMULATED: prices, budgets and customer behaviour come from the practice library and are training material only.
 */
import { OBJECTIONS } from '../../../data/smartsales/industries.js';
import type { DialogueState, Objective, ObjectiveKind, Scenario } from './types';

interface ObjectionAssessData { id: string; questionThemes?: string[]; keyIdeas?: string[] }
const OBJ_DATA = OBJECTIONS as unknown as ObjectionAssessData[];

const OVERPROMISE = /100 ?% (guarantee[ds]?|certain|sure|safe|effective|success\w*|will)|\b(guarantee[ds]?|definitely will|promise (you|results|that|more)|you will (double|triple|quadruple|10x|make|earn|get rich)|risk.?free|can'?t (lose|fail)|sure thing|overnight (results|success))\b/i;
const NEGATED_PROMISE = /\b(can'?t|cannot|can not|no|not|won'?t|don'?t|never|without|nobody can|no one can)\s+(\w+\s+)?(promise|guarantee)/i;
/** True when a reply guarantees a result or an income. An honest "I can't guarantee results" does not count. */
export function overPromises(text: string): boolean {
  return OVERPROMISE.test(text) && !NEGATED_PROMISE.test(text);
}

/** How well the seller used the objection's own discovery-question themes and the key ideas of its rebuttal (0-2 of each). */
export function objectionDepth(objectionId: string, said: string[]): { themes: number; themesTotal: number; ideas: number; ideasTotal: number } {
  const o = OBJ_DATA.find((x) => x.id === objectionId);
  const text = said.join(' ');
  const hits = (list: string[] | undefined) => (list || []).filter((src) => { try { return new RegExp(src, 'i').test(text); } catch { return false; } }).length;
  return { themes: hits(o?.questionThemes), themesTotal: (o?.questionThemes || []).length, ideas: hits(o?.keyIdeas), ideasTotal: (o?.keyIdeas || []).length };
}

export interface ObjectiveResult extends Objective {
  met: boolean;
  evidence: string;
}

export type ScorecardId = string & {} | 'discovery' | 'listening' | 'problem' | 'value' | 'pricing' | 'objections' | 'negotiation' | 'closing' | 'objectives';
export interface ScorecardItem {
  id: ScorecardId;
  label: string;
  /** 0-100, or null when this call gave no chance to show it (for example, no price was ever discussed). */
  score: number | null;
  evidence: string;
}

const PROOF = /\b(samples?|examples?|pilots?|trials?|case stud(y|ies)|before.and.after|demos?|mock.?ups?|drafts?|references?|proof)\b/i;
const TERMS = /\b(pilot|trial|month.to.month|monthly|invoice|deposit|up.?front|contract|agreement|cancel(lation)?|exit|payment|pay|split|retainer|per (listing|month|clip))\b/i;
const CONFIRM = /(what would you need|what needs to be true|anything else (you need|holding)|before you (decide|commit|say yes)|does that cover|would that (work|address)|conditions?|is there anything)/i;
const STOP = new Set(['about', 'after', 'again', 'because', 'before', 'being', 'every', 'their', 'there', 'these', 'those', 'which', 'while', 'would', 'where', 'whenever', 'without', 'nobody', 'never', 'always', 'other', 'still', 'unused', 'could', 'should']);

const wordsOf = (text: string): string[] => (text.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => !STOP.has(w));
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function facts(s: Scenario, st: DialogueState) {
  const rep = st.history.filter((t) => t.speaker === 'rep');
  const said = rep.map((t) => t.text);
  const spoken = new Set(wordsOf(said.join(' ')));
  const count = (intent: string) => rep.filter((t) => (t.intents || []).includes(intent)).length;
  const overlap = (text: string) => wordsOf(text).filter((w) => spoken.has(w)).length;
  const quotes = st.quotes ?? [];
  return {
    said,
    count,
    quotes,
    last: quotes.length ? quotes[quotes.length - 1] : null,
    problemNamed: overlap(s.deal.customer.problem) >= 2 || overlap(s.deal.customer.outcome) >= 2 || s.vocab.pain.some((p) => overlap(p) >= 2),
    valueTurns: count('value'),
    questions: st.discoveryCount,
  };
}

/** Gate scenarios: an objective is met when its gate was earned, with the reply that earned it as the evidence. */
function gateResults(s: Scenario, st: DialogueState): ObjectiveResult[] {
  const reps = st.history.filter((t) => t.speaker === 'rep');
  return s.objectives.map((o) => {
    const turn = st.gates?.[o.id];
    if (!turn) return { ...o, met: false, evidence: `Not yet: ${o.measure}` };
    const said = reps[turn - 1]?.text.replace(/\s+/g, ' ').trim() || '';
    return { ...o, met: true, evidence: said ? `You did this on reply ${turn}: "${said.length > 90 ? `${said.slice(0, 87)}...` : said}"` : `Done on reply ${turn}.` };
  });
}

export function assessObjectives(s: Scenario, st: DialogueState): ObjectiveResult[] {
  if (s.playbook?.kind === 'gates') return gateResults(s, st);
  const f = facts(s, st);
  const ceiling = s.deal.pricing.ceiling;
  const judge = (kind: string): { met: boolean; evidence: string } => {
    const id = kind as ObjectiveKind;
    switch (id) {
      case 'rapport': {
        const met = st.acknowledged && f.questions >= 1;
        return { met, evidence: met ? `You acknowledged the customer and asked ${plural(f.questions, 'discovery question')}.` : st.acknowledged ? 'You acknowledged them, but never asked about their business.' : 'You went straight to your pitch without acknowledging their concern.' };
      }
      case 'discover': {
        const met = st.revealed && f.questions >= 2;
        return { met, evidence: met ? `You asked ${plural(f.questions, 'discovery question')} and uncovered the real reason.` : st.revealed ? 'You uncovered the reason, but on fewer than two questions. Ask one more to be sure you understood.' : `The real reason stayed hidden after ${plural(f.questions, 'discovery question')}. Acknowledge them, then ask an open question.` };
      }
      case 'authority': {
        const met = st.probes.includes('authority');
        return { met, evidence: met ? `You found out who decides: ${s.deal.customer.decisionMaker}` : 'You never asked who makes or signs off the decision.' };
      }
      case 'value': {
        const met = st.valueGiven && f.valueTurns >= 2 && f.problemNamed;
        return { met, evidence: met ? `You presented the value ${plural(f.valueTurns, 'time')}, tied to their own problem.` : !f.valueTurns ? 'You never explained the value of what you offer.' : !f.problemNamed ? 'You described benefits, but not in terms of their own problem or result.' : 'You gave the value once. Say it again, in their words, to make it land.' };
      }
      case 'proof': {
        const quote = f.said.find((t) => PROOF.test(t));
        return { met: !!quote, evidence: quote ? `You offered proof they could check: "${quote.slice(0, 90)}${quote.length > 90 ? '...' : ''}"` : 'You offered no sample, example, pilot or reference.' };
      }
      case 'budget': {
        const met = f.last != null && ceiling != null && f.last <= ceiling && st.priceDiscussed;
        return { met, evidence: f.last == null ? 'You never quoted a price.' : met ? `Your last price (${money(f.last)}) is one this customer could approve.` : `Your last price (${money(f.last)}) was above what this customer could approve ($${(s.hidden.budgetMin ?? 0).toLocaleString('en-US')}-$${(s.hidden.budgetMax ?? 0).toLocaleString('en-US')}). Negotiate, or offer a smaller start.` };
      }
      case 'terms': {
        const quote = f.said.find((t) => TERMS.test(t));
        const met = !!quote && f.quotes.length > 0;
        return { met, evidence: met ? `You named terms: "${(quote as string).slice(0, 90)}"` : f.quotes.length === 0 ? 'No price was quoted, so there were no terms to agree.' : 'You never said how it would be paid for or committed (a pilot, month to month, an invoice).' };
      }
      case 'confirm': {
        const asked = f.said.find((t) => CONFIRM.test(t));
        const covered = f.said.find((t) => s.deal.customer.conditions.some((c) => wordsOf(c).filter((w) => wordsOf(t).includes(w)).length >= 2));
        const quote = asked || covered;
        return { met: !!quote, evidence: quote ? `You checked what had to be true: "${quote.slice(0, 90)}${quote.length > 90 ? '...' : ''}"` : 'You never checked what the customer needed to see before saying yes.' };
      }
      default: {
        const met = st.outcome === 'booked' || (st.outcome === 'followup' && s.stage !== 'closing');
        return { met, evidence: st.outcome === 'booked' ? 'The step was booked.' : st.outcome === 'followup' ? (met ? 'A follow-up was agreed.' : 'A follow-up is not a close: this stage needed the commitment booked.') : 'The call ended without an agreed next step.' };
      }
    }
  };
  return s.objectives.map((o) => ({ ...o, ...judge(o.id) }));
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function scenarioScorecard(s: Scenario, st: DialogueState): ScorecardItem[] {
  if (s.playbook?.kind === 'gates') {
    const results = gateResults(s, st);
    const items: ScorecardItem[] = results.map((o) => ({ id: o.id, label: o.label, score: o.met ? 100 : 0, evidence: o.evidence }));
    items.push({ id: 'respect', label: "Respect for the customer's time", score: clamp(100 - st.warnings * 40 - Math.max(0, (st.stalls ?? 0) - 1) * 8), evidence: st.warnings ? `Pushy or over-promising language cost trust (${st.warnings}).` : (st.stalls ?? 0) > 1 ? `${st.stalls} replies did not move the call forward.` : 'You stayed on what the customer needed.' });
    const met = results.filter((o) => o.met).length;
    items.push({ id: 'objectives', label: 'The three objectives', score: clamp((met / 3) * 100), evidence: `${met} of 3 achieved: ${results.map((o) => `${o.met ? 'yes' : 'no'} (${o.label.toLowerCase()})`).join('; ')}.` });
    return items;
  }
  const f = facts(s, st);
  const objectives = assessObjectives(s, st);
  const met = objectives.filter((o) => o.met).length;
  const empathy = f.count('empathy');
  const cap = s.hidden.budgetMax;
  const items: ScorecardItem[] = [];

  items.push({ id: 'discovery', label: 'Discovery', score: clamp(Math.min(f.questions, 3) * 25 + (st.revealed ? 25 : 0)), evidence: `${plural(f.questions, 'discovery question')} asked${st.revealed ? ', and the real reason came out' : ', but the real reason stayed hidden'}.` });
  items.push({ id: 'listening', label: 'Listening', score: clamp((st.acknowledged ? 50 : 0) + Math.min(empathy, 2) * 20 + (st.warnings === 0 ? 10 : 0)), evidence: empathy ? `You acknowledged the customer ${plural(empathy, 'time')}${st.warnings ? ', but pushing cost you trust' : ''}.` : 'You did not acknowledge what the customer said before moving on.' });
  items.push({ id: 'problem', label: 'Business problem identification', score: clamp((st.revealed ? 50 : 0) + (f.problemNamed ? 50 : 0)), evidence: f.problemNamed ? `You spoke about their real problem (${s.deal.customer.problem.replace(/[.\s]+$/, '').toLowerCase()}).` : 'You did not name a problem this business really has.' });
  items.push({ id: 'value', label: 'Value presentation', score: clamp((st.valueGiven ? 40 : 0) + Math.min(f.valueTurns, 2) * 20 + (f.problemNamed ? 20 : 0)), evidence: f.valueTurns ? `You presented the value ${plural(f.valueTurns, 'time')}${f.problemNamed ? ', in their terms' : ', but not in terms of their problem'}.` : 'You did not present the value of what you offer.' });

  let pricing: number | null = null;
  let pricingEvidence = 'No price was discussed in this call.';
  if (f.last != null && cap != null && s.deal.pricing.ceiling != null) {
    const p = s.deal.pricing;
    pricing = f.last < p.minimum ? 50 : f.last <= cap ? 100 : f.last <= p.ceiling! ? 70 : st.negotiated ? 60 : 20;
    pricingEvidence = f.last < p.minimum ? `You quoted ${money(f.last)}, under the training floor of ${money(p.minimum)}.` : f.last <= cap ? `Your price (${money(f.last)}) was one this customer could approve.` : f.last <= p.ceiling! ? `Your price (${money(f.last)}) was a stretch for them, inside what they could reach.` : `Your price (${money(f.last)}) was beyond what they could approve.`;
  }
  items.push({ id: 'pricing', label: 'Pricing', score: pricing, evidence: pricingEvidence });

  // Objection handling: acknowledging it and finding the reason (60), plus asking the objection's own discovery themes (20) and using
  // the key idea of its recommended rebuttal (20). All three are read from what the seller actually said.
  const handled = st.acknowledged && st.revealed;
  const depth = objectionDepth(s.objectionId, f.said);
  const base = handled ? 60 : st.revealed ? 40 : st.acknowledged ? 25 : 10;
  const themePts = depth.themesTotal ? Math.min(depth.themes, 2) * 10 : 0;
  const ideaPts = depth.ideasTotal ? Math.min(depth.ideas, 2) * 10 : 0;
  const objBase = handled ? `You acknowledged "${s.hidden.statedObjection.replace(/[.\s]+$/, '')}" and found the reason behind it.` : st.revealed ? 'You found the reason, but did not acknowledge the concern first.' : 'The objection was never explored, so it was never resolved.';
  const objDepth = depth.themesTotal
    ? ` ${themePts >= 20 ? 'You asked about the themes of this objection\'s own discovery questions (+20).' : themePts > 0 ? 'You touched one theme of the discovery questions for this objection (+10); try the other questions too.' : 'You did not ask this objection\'s own discovery questions (see the hint).'} ${ideaPts >= 20 ? 'You used the key ideas of the recommended rebuttal (+20).' : ideaPts > 0 ? 'You used one key idea of the rebuttal (+10).' : 'You did not use the key idea of the recommended rebuttal.'}`
    : '';
  items.push({ id: 'objections', label: 'Objection handling', score: clamp(base + themePts + ideaPts), evidence: `${objBase}${objDepth}` });

  const hadToNegotiate = st.counter != null || st.priceRejected > 0 || st.negotiated;
  items.push({ id: 'negotiation', label: 'Negotiation', score: hadToNegotiate ? (st.negotiated ? 100 : 25) : null, evidence: !hadToNegotiate ? 'The customer accepted your price range, so there was nothing to negotiate.' : st.negotiated ? 'The price was above their budget and you moved to something they could approve, instead of repeating it.' : 'The price was above their budget and it never moved: trade scope (a pilot, fewer clips) before you drop the price.' });

  items.push({ id: 'closing', label: 'Closing', score: !st.nextStepAsked ? 0 : st.outcome === 'booked' ? 100 : st.outcome === 'followup' ? 60 : 30, evidence: !st.nextStepAsked ? 'You never asked for a next step.' : st.outcome === 'booked' ? 'You asked for the next step and it was booked.' : st.outcome === 'followup' ? 'You asked, and a follow-up was agreed.' : 'You asked for the next step before the customer was ready.' });
  if (s.playbook?.offer) {
    const n = st.overPromises ?? 0;
    items.push({ id: 'honesty', label: 'Honest about results (no guarantees)', score: clamp(100 - n * 50), evidence: n ? `You guaranteed or over-promised a result ${plural(n, 'time')}. Talk about what is realistic and how it would be measured, never a promised number of customers or income.` : 'You did not guarantee any result or income.' });
  }
  items.push({ id: 'objectives', label: 'The three objectives', score: clamp((met / 3) * 100), evidence: `${met} of 3 achieved: ${objectives.map((o) => `${o.met ? 'yes' : 'no'} (${o.label.toLowerCase()})`).join('; ')}.` });
  return items;
}

/** What the call's result is called. A gate scenario is not always an appointment: a gatekeeper call is won by getting through. */
export function outcomeLabel(s: Scenario | null | undefined, outcome: string | null | undefined): string {
  if (s?.playbook?.kind === 'gates') return outcome === 'booked' ? 'Objective achieved' : outcome === 'followup' ? 'Partial progress, follow-up agreed' : 'Call lost';
  return outcome === 'booked' ? 'Appointment booked' : outcome === 'followup' ? 'Follow-up agreed' : 'Call lost';
}
