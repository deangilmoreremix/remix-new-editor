/**
 * Free Practice dialogue engine: a data-driven branching conversation with a scripted customer.
 * The customer's next line depends on what the salesperson actually said (classified by ./classify), the hidden
 * state of the persona (budget, real reason, mood) and the difficulty. No network and no AI anywhere.
 */
import { classifyReply, normalizeText } from './classify';
import { budgetPhrase, hash, getObjection } from './generate';
import { overPromises } from './assess';
import type { DialogueState, DialogueTurn, Outcome, Scenario, StepResult } from './types';
import { playbookStep } from './playbooks';

const DAYS = ['Tuesday at 10:00', 'Wednesday at 2:30', 'Thursday at 9:00', 'Monday at 4:00', 'Friday at 11:00', 'next Tuesday at 1:00'];

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function moodLabel(mood: number): 'hostile' | 'guarded' | 'neutral' | 'warm' | 'sold' {
  if (mood < 20) return 'hostile';
  if (mood < 40) return 'guarded';
  if (mood < 60) return 'neutral';
  if (mood < 80) return 'warm';
  return 'sold';
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** The unmet condition the customer will name: the first of their conditions the transcript has not covered. */
function missingCondition(s: Scenario, st: DialogueState): string {
  const said = st.history.filter((t) => t.speaker === 'rep').map((t) => t.text.toLowerCase()).join(' ');
  const words = (c: string) => (c.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => !CONDITION_STOP.has(w));
  const open = s.deal.customer.conditions.find((c) => words(c).filter((w) => said.includes(w)).length < 2);
  return open || s.deal.customer.conditions[0];
}
const CONDITION_STOP = new Set(['about', 'before', 'after', 'their', 'there', 'would', 'which', 'every', 'first', 'small', 'clear', 'while']);

function fill(template: string, s: Scenario, extra: Record<string, string> = {}): string {
  const painIdx = (hash(s.id) >>> 5) % s.vocab.painLower.length;
  const vars: Record<string, string> = {
    pain: s.vocab.painLower[painIdx],
    cust: s.vocab.customerNoun,
    biz: s.vocab.businessNoun,
    offer: s.vocab.offerShort,
    label: s.hidden.statedObjection,
    budget: budgetPhrase(s),
    day: DAYS[hash(s.id + 'day') % DAYS.length],
    company: s.persona.businessName,
    ...extra,
  };
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

function pick(list: string[], s: Scenario, turn: number, salt = 0): string {
  return list[(hash(s.id) + turn * 7 + salt) % list.length];
}

/**
 * The customer's lines for THIS objection (OBJECTIONS[].followUps in industries.js), used when the seller handles it: acknowledges it,
 * keeps asking, or shows value. Falls back to the general bank, so a reply to "too expensive" and a reply to "send me information"
 * sound different but nothing is ever left without a line. Deterministic: chosen from the scenario id and the turn.
 */
function objectionLines(s: Scenario, kind: 'empathy' | 'discovery' | 'value', general: string[]): string[] {
  const own = getObjection(s.objectionId)?.followUps?.[kind];
  return own && own.length ? own : general;
}

const OVERPROMISE_LINES = [
  'Hold on, nobody can guarantee a result like that. I have heard it before and it makes me trust you less. What can you actually measure?',
  'That sounds like a promise nobody can keep. Tell me what you can show me instead, and what is uncertain.',
];

export function startState(s: Scenario): DialogueState {
  return {
    ...(s.playbook?.kind === 'gates' ? { gates: {}, stalls: 0 } : {}),
    scenarioId: s.id,
    phase: 'objection',
    mood: s.startMood,
    turn: 0,
    revealed: false,
    acknowledged: false,
    valueGiven: false,
    priceDiscussed: false,
    budgetShared: false,
    probes: [],
    quotes: [],
    counter: null,
    negotiated: false,
    priceRejected: 0,
    nextStepAsked: false,
    discoveryCount: 0,
    warnings: 0,
    ended: false,
    outcome: null,
    history: [{ speaker: 'customer', text: s.openingLine, moodAfter: s.startMood, at: 0 }],
  };
}

const BANK = {
  // The customer reacts to the amount quoted, not just to the fact that a price was named. {quote} is what they heard, {budget} what they could approve.
  priceFits: [
    'That is {quote}. That sits inside what I could approve, so I can take it seriously.',
    '{quote}, okay. That is a number I can work with if the rest holds up.',
    'I can live with {quote}. Now tell me how we would start.',
  ],
  priceNegotiate: [
    '{quote} is a stretch for us. If it were {budget} I could say yes today. Can you meet me there?',
    'Hmm, {quote}. I could do {budget}. Is there a way to make that work?',
    'That is a little above what I planned. Around {budget} is what I could approve. Can you do that?',
  ],
  priceTooHigh: [
    '{quote}? No, that is well beyond what I could approve. Around {budget} is my limit, and only for a small start.',
    'I could not get {quote} past anyone. We are talking {budget}, not that.',
    'That is far above my range. {budget} is what I could approve to try this.',
  ],
  priceCheap: [
    '{quote}? That is cheaper than I expected, which honestly makes me wonder what is left out.',
    'That is a very low number. What am I not getting for {quote}?',
  ],
  priceStuck: [
    'You said that number already, and it is still above what I could approve. I need you to meet me, not repeat it.',
    'Same figure again. If it does not move, I cannot say yes.',
  ],
  concession: [
    'A smaller start I could work with. That is a more honest offer.',
    'Okay, starting small like that I can take seriously.',
  ],
  closeBlockedPrice: [
    'I would like to, but I cannot commit at {quote}. Get closer to {budget} and we can talk.',
    'Not at {quote}. I could not defend it. Meet me nearer {budget}.',
  ],
  closeNeedsPrice: [
    'Before I agree to anything, what would this actually cost me?',
    'Hold on, you have not told me the price yet. I am not agreeing blind.',
  ],
  closeNeedsCondition: [
    'I am close, but before I commit I would need {condition}.',
    'I would say yes to that if I could be sure of {condition}.',
  ],
  pushy: [
    'Whoa, I do not like being pushed. {label} And leaning on me will not change that.',
    'That kind of pressure is exactly why I stopped taking these calls. I need room to think, not a deadline.',
    'If you keep pushing like that I am ending this call.',
  ],
  ignore: [
    'Sorry, did you hear what I just said? {label}',
    'That did not answer anything. I told you: {label}',
    'Hello? I said {label} and I am still waiting for a real answer.',
  ],
  empathy: [
    'Thanks, I appreciate that. Most people just start pitching. So what do you actually want from me today?',
    'Okay, that is fair of you to say. Go on.',
    'Mm. At least you listened. Where were you going with this?',
  ],
  revealLead: ['Okay, since you are asking properly:', 'Honestly? Between us:', 'Alright, I will be straight with you.'],
  revealTail: [
    'So what would you do about that?',
    'That is the real issue, not what I said at the start.',
    'If you can speak to that we can talk.',
  ],
  discoveryMore: [
    'Good question. In a normal month we only handle as many {cust}s as we can, and the reason is that {pain}.',
    'We have never tracked that cleanly. The honest answer is that {pain}.',
    'It depends on the week, but this comes up all the time at our {biz}: {pain}.',
  ],
  discoveryDeflect: [
    'I would rather not get into all of that on a first call. As I said, {label}',
    'That is a lot of questions and you have not said why it matters. {label}',
    'I am not ready to open up yet. {label}',
  ],
  valueAfter: [
    'Okay, that speaks to something we live with: {pain}. How would {offer} work for a {biz} like ours?',
    'That is the first thing that sounds relevant to us. Is it really that simple?',
    'Hmm. If that holds up, it could help, since {pain}. What would it cost?',
  ],
  valueBefore: [
    'That sounds like something you say to everyone. You do not know my {biz}. {label}',
    'Sure, but you have not asked what we actually need. {label}',
    'You are pitching and I do not see how it fits. {label}',
  ],
  pricePremature: [
    'Slow down. We have not talked about whether this even helps, and you are already on price.',
    'Price already? You do not know what I need yet.',
  ],
  priceNoValue: [
    'Before we talk money, show me what it would do when {pain}.',
    'I cannot judge a price until I know what it fixes for us.',
  ],
  priceOpen: [
    'Alright, I can be open about money. If it were the right fit we could put around {budget} toward a test. Not more.',
    'If I am honest, something like {budget} is what I could approve to try it.',
  ],
  priceAgain: ['We covered numbers: {budget}, and only if it is a small test first.', 'I told you my range, {budget}. Show me it is worth it.'],
  booked: [
    'Alright, let us do it. {day} works. Send me the invite and I will give you the time.',
    'Okay, you have earned twenty minutes. Put {day} on the calendar and I will be there.',
  ],
  followup: [
    'I am not ready to book yet, but send me an example and call me {day}. If it looks right, we will talk.',
    'Send it over in writing and follow up {day}. I will have read it by then.',
  ],
  deflect: ['I am not there yet. Convince me first, because {pain}.', 'Not yet. I still do not see why this beats doing nothing.'],
  premature: [
    'Hold on, you have not asked me a single thing about my {biz}. Why would I book anything?',
    'We are getting ahead of ourselves. Ask me what is actually going on first.',
  ],
  neutral: ['Okay... and?', 'I am listening, but I am not sure what you are asking me.', 'Right. Go on, I guess.'],
  wrapFollow: ['I have to run. Send me something in writing and call me {day}.'],
  wrapLost: ['I have to go. I do not think this is for us. Thanks anyway.'],
  hangup: ['I have to go. Please do not call again.', 'We are done here. Goodbye.'],
};

const SCOPE = /\b(pilot|smaller|small(er)? (start|scope|version)|phase|phased|start with|trial|fewer|cut (it )?down|scale (it )?(down|back)|one (clip|video|explainer) first)\b/i;
const AUTH = /\bwho\b[^.?!]{0,40}\b(decid\w*|decision|sign\w*|approv\w*)\b|\bdecision.?makers?\b|\banyone else (involved|needs?|has to)\b|\bfinal say\b/i;
const HIST = /\b(tried|previous|previously|past experience|last time|worked with|burned|in the past|so far|already (tried|used))\b/i;
const TIME = /\b(when (would|do|are|is|did)|timeline|deadline|how soon|by when|time ?frame|season|launch|before (the )?(next|january|spring|summer|winter|april|storm))\b/i;
const SAFE = /\b(samples?|examples?|pilots?|trials?|proof|references?|guarantee|exit|cancel(lation)?|compliance|case stud(y|ies)|before.and.after|no risk)\b/i;

/** One quoted price against this customer's hidden budget, flexibility and the seller's floor. Mutates the new state it is handed. */
function reactToQuote(s: Scenario, st: DialogueState, quote: number, reply: string, turn: number): { delta: number; branch: string; line: string } {
  const p = s.deal.pricing;
  const max = s.hidden.budgetMax as number;
  const ceiling = p.ceiling as number;
  const vars = { quote: money(quote), budget: budgetPhrase(s) };
  const previous = st.quotes.length > 1 ? st.quotes[st.quotes.length - 2] : null;
  // a smaller start only counts as a concession when the number actually came down from the last quote
  const scaledDown = SCOPE.test(reply) && previous != null && quote < previous;

  if (quote < p.minimum) {
    st.negotiated = st.negotiated || st.counter != null || st.priceRejected > 0;
    return { delta: 2, branch: 'price-cheap', line: fill(pick(BANK.priceCheap, s, turn), s, vars) };
  }
  if (quote <= max) {
    if (st.counter != null || st.priceRejected > 0) st.negotiated = true;
    st.counter = null;
    return { delta: 6, branch: 'price-fits', line: fill(pick(BANK.priceFits, s, turn), s, vars) };
  }
  if (quote <= ceiling) {
    if (scaledDown) { st.negotiated = true; return { delta: 4, branch: 'price-fits', line: fill(pick(BANK.priceFits, s, turn), s, vars) }; }
    if (st.counter != null && previous != null && quote >= previous) {
      return { delta: -4, branch: 'price-stuck', line: fill(pick(BANK.priceStuck, s, turn), s, vars) };
    }
    st.counter = max;
    st.budgetShared = true;
    return { delta: -2, branch: 'price-negotiate', line: fill(pick(BANK.priceNegotiate, s, turn), s, vars) };
  }
  if (scaledDown) { st.negotiated = true; return { delta: 2, branch: 'price-negotiate', line: fill(pick(BANK.concession, s, turn), s, vars) }; }
  st.priceRejected += 1;
  st.counter = max;
  st.budgetShared = true;
  return { delta: s.difficulty === 'hard' ? -10 : -8, branch: 'price-too-high', line: fill(pick(BANK.priceTooHigh, s, turn), s, vars) };
}

export interface StepOptions {
  now?: number;
}

/** Advance the conversation by one salesperson reply. Pure: returns a new state. */
export function step(s: Scenario, prev: DialogueState, reply: string, opts: StepOptions = {}): StepResult {
  if (s.playbook?.kind === 'gates') return playbookStep(s, prev, reply);
  if (prev.ended) {
    return { state: prev, customerLine: '', moodDelta: 0, intents: [], branch: 'ended', ended: true, outcome: prev.outcome };
  }
  const lastRep = [...prev.history].reverse().find((t) => t.speaker === 'rep');
  const cls = classifyReply(reply, lastRep?.text);
  const has = (i: string) => (cls.intents as string[]).includes(i);
  const st: DialogueState = {
    ...prev,
    history: [...prev.history],
    probes: [...(prev.probes ?? [])],
    quotes: [...(prev.quotes ?? [])],
    counter: prev.counter ?? null,
    negotiated: prev.negotiated ?? false,
    priceRejected: prev.priceRejected ?? 0,
    turn: prev.turn + 1,
  };
  const quoted = quotedPrices(reply);
  st.quotes.push(...quoted);
  const lastQuote = quoted.length ? quoted[quoted.length - 1] : null;
  const turn = st.turn;
  const hard = s.difficulty === 'hard';
  const easy = s.difficulty === 'easy';
  let delta = 0;
  let branch = 'neutral';
  const parts: string[] = [];
  let outcome: Outcome | null = null;

  const wasAck = prev.acknowledged;
  if (has('empathy')) {
    delta += prev.acknowledged ? 3 : 8;
    st.acknowledged = true;
  }
  if (cls.wordCount > 70) delta -= 4;

  if (has('pushy')) {
    delta -= easy ? 10 : hard ? 18 : 14;
    st.warnings += 1;
    branch = 'pushy';
    parts.push(fill(BANK.pushy[Math.min(st.warnings - 1, 2)], s));
  } else if (has('ignore')) {
    delta -= hard ? 10 : 8;
    branch = 'ignored';
    parts.push(fill(pick(BANK.ignore, s, turn), s));
  } else {
    // discovery
    let revealedNow = false;
    if (has('discovery')) {
      st.discoveryCount += 1;
      delta += cls.openQuestion ? 10 : 7;
      const heardEnough = easy || ((has('empathy') || wasAck) && (!hard || cls.openQuestion));
      if (!st.revealed && heardEnough) {
        st.revealed = true;
        revealedNow = true;
        branch = 'reveal';
        parts.push(`${pick(BANK.revealLead, s, turn)} ${s.hidden.realReason} ${pick(BANK.revealTail, s, turn)}`);
      } else if (!st.revealed) {
        delta -= 4;
        branch = 'discovery-deflect';
        parts.push(fill(pick(BANK.discoveryDeflect, s, turn), s));
      } else {
        branch = 'discovery';
        parts.push(fill(pick(objectionLines(s, 'discovery', BANK.discoveryMore), s, turn), s));
      }
    } else if (has('empathy')) {
      branch = 'empathy';
      parts.push(fill(pick(objectionLines(s, 'empathy', BANK.empathy), s, turn), s));
    }

    // Hidden motivations are shared only when the matching question is asked, and only once the customer feels heard (or on easy).
    const asked = has('discovery') || reply.includes('?');
    const canShare = easy || st.acknowledged || has('empathy');
    const share = (key: string, line: string, gain: number) => {
      st.probes.push(key);
      delta += gain;
      parts.push(line);
      if (branch === 'neutral') branch = `probe-${key}`;
    };
    if (asked && AUTH.test(reply) && !st.probes.includes('authority')) {
      if (canShare) share('authority', s.deal.customer.authoritySay, 4);
      else { delta -= 2; parts.push('I would rather not get into who decides before I know where this is going.'); }
    }
    if (asked && HIST.test(reply) && !st.probes.includes('history')) {
      if (canShare) share('history', s.deal.customer.history, 4);
      else { delta -= 2; parts.push('That is a story for later. I do not know you yet.'); }
    }
    if (asked && TIME.test(reply) && !st.probes.includes('urgency')) {
      if (canShare) share('urgency', s.deal.customer.urgencySay, 3);
    }
    if (st.revealed && SAFE.test(reply) && !st.probes.includes('trust')) {
      share('trust', `To be straight with you: ${s.deal.customer.trust}`, 5);
    }

    if (has('value') && !revealedNow) {
      if (st.revealed) {
        delta += 8;
        st.valueGiven = true;
        if (branch === 'neutral') branch = 'value';
        parts.push(fill(pick(objectionLines(s, 'value', BANK.valueAfter), s, turn), s));
      } else {
        delta += easy ? 1 : hard ? -5 : -2;
        if (easy) st.valueGiven = true;
        if (branch === 'neutral') branch = 'value-early';
        parts.push(fill(pick(BANK.valueBefore, s, turn), s));
      }
    } else if (has('value') && revealedNow) {
      delta += 4;
      st.valueGiven = true;
    }

    if (has('price') && !has('nextStep')) {
      if (!st.revealed) {
        delta -= 5;
        branch = 'price-early';
        parts.push(fill(pick(BANK.pricePremature, s, turn), s));
      } else if (!st.valueGiven) {
        delta -= 2;
        branch = 'price-no-value';
        parts.push(fill(pick(BANK.priceNoValue, s, turn), s));
      } else if (lastQuote != null && s.deal.pricing.ceiling != null && s.hidden.budgetMax != null) {
        st.priceDiscussed = true;
        const r = reactToQuote(s, st, lastQuote, reply, turn);
        delta += r.delta;
        branch = r.branch;
        parts.push(r.line);
      } else {
        delta += 4;
        st.priceDiscussed = true;
        branch = st.budgetShared ? 'price-again' : 'price';
        parts.push(fill(pick(st.budgetShared ? BANK.priceAgain : BANK.priceOpen, s, turn), s));
        st.budgetShared = true;
      }
    } else if (has('price')) {
      if (st.revealed && st.valueGiven) st.priceDiscussed = true;
    }

    if ((st.counter != null || st.priceRejected > 0) && !st.negotiated && SCOPE.test(reply) && lastQuote == null && !has('pushy')) {
      st.negotiated = true;
      delta += 6;
      parts.push(fill(pick(BANK.concession, s, turn), s));
      if (branch === 'neutral') branch = 'concession';
    }

    if (has('nextStep')) {
      st.nextStepAsked = true;
      const moodNow = clamp(prev.mood + delta);
      const priceOk = !hard || st.priceDiscussed;
      const ceiling = s.deal.pricing.ceiling;
      const lastPrice = st.quotes.length ? st.quotes[st.quotes.length - 1] : null;
      const priceMissing = (s.stage === 'pricing' || s.stage === 'closing') && lastPrice == null && st.revealed && st.valueGiven;
      const priceBlocked = lastPrice != null && ceiling != null && lastPrice > ceiling && !st.negotiated;
      // medium and hard customers also need something to trust (a sample, a pilot, an exit) before they commit
      const trustOk = easy || st.probes.includes('trust') || SAFE.test(reply);
      const conditionsMet = st.revealed && st.valueGiven && priceOk && !priceBlocked && !priceMissing && trustOk;
      if (priceBlocked && st.revealed && st.valueGiven) {
        delta -= 3;
        branch = 'close-blocked-price';
        parts.push(fill(pick(BANK.closeBlockedPrice, s, turn), s, { quote: money(lastPrice as number), budget: budgetPhrase(s) }));
      } else if (priceMissing) {
        branch = 'close-needs-price';
        parts.push(fill(pick(BANK.closeNeedsPrice, s, turn), s));
      } else if (st.revealed && st.valueGiven && priceOk && !priceBlocked && !trustOk && moodNow >= s.followupThreshold) {
        delta -= 1;
        branch = 'close-needs-condition';
        parts.push(fill(pick(BANK.closeNeedsCondition, s, turn), s, { condition: missingCondition(s, st) }));
      } else if (conditionsMet && moodNow >= s.bookThreshold) {
        outcome = 'booked';
        branch = 'booked';
        parts.push(fill(pick(BANK.booked, s, turn), s));
      } else if ((st.revealed || st.valueGiven) && moodNow >= s.followupThreshold) {
        outcome = 'followup';
        branch = 'followup';
        parts.push(fill(pick(BANK.followup, s, turn), s));
      } else if (!st.revealed && !st.valueGiven) {
        delta -= hard ? 8 : 5;
        branch = 'premature-ask';
        parts.push(fill(pick(BANK.premature, s, turn), s));
      } else {
        delta -= 3;
        branch = 'deflect';
        parts.push(fill(pick(BANK.deflect, s, turn), s));
      }
    }

    if (parts.length === 0) {
      delta -= 1;
      parts.push(fill(pick(BANK.neutral, s, turn), s));
    }
  }

  // A playbook offer is sold without guaranteeing results or income: over-promising costs trust, mood and points.
  if (s.playbook?.offer && overPromises(reply)) {
    st.overPromises = (prev.overPromises ?? 0) + 1;
    delta -= hard ? 10 : 8;
    parts.unshift(fill(pick(OVERPROMISE_LINES, s, turn), s));
    if (branch === 'neutral') branch = 'overpromise';
  }

  st.mood = clamp(prev.mood + delta);
  st.phase = st.revealed ? (st.valueGiven ? 'resolve' : 'explore') : 'objection';

  if (!outcome) {
    if (st.mood <= 0 || st.warnings >= 2) {
      outcome = 'lost';
      branch = 'hangup';
      parts.push(fill(pick(BANK.hangup, s, turn), s));
    } else if (turn >= s.maxTurns) {
      if (st.revealed && st.mood >= s.followupThreshold) {
        outcome = 'followup';
        branch = 'wrap-followup';
        parts.push(fill(BANK.wrapFollow[0], s));
      } else {
        outcome = 'lost';
        branch = 'wrap-lost';
        parts.push(fill(BANK.wrapLost[0], s));
      }
    }
  }
  if (outcome === 'booked') st.mood = Math.max(st.mood, s.bookThreshold);
  const customerLine = parts.join(' ').replace(/\s+/g, ' ').trim();
  const at = opts.now ?? turn;
  const repTurn: DialogueTurn = { speaker: 'rep', text: reply, intents: cls.intents, moodAfter: st.mood, at };
  const custTurn: DialogueTurn = { speaker: 'customer', text: customerLine, moodAfter: st.mood, at };
  st.history.push(repTurn, custTurn);
  st.ended = outcome !== null;
  st.outcome = outcome;
  return { state: st, customerLine, moodDelta: st.mood - prev.mood, intents: cls.intents as string[], branch, ended: st.ended, outcome };
}

export { normalizeText };

const STOP = new Set(['about', 'after', 'again', 'because', 'before', 'being', 'every', 'their', 'there', 'these', 'those', 'which', 'while', 'would', 'where', 'whenever', 'without', 'nobody', 'never', 'always', 'other', 'still', 'unused']);

/** Dollar amounts the salesperson quoted ("$1,600", "$2.5k", "$5k"), in dollars. */
export function quotedPrices(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/gi)) {
    const n = Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
    if (n > 0) out.push(n);
  }
  return out;
}

/**
 * What only this industry's customer can reward or punish: whether the price fits THEIR hidden budget, and whether the salesperson
 * spoke about THEIR problems. Both are read from the transcript, so the reasons are evidence the salesperson can check.
 */
function industryAdjustments(s: Scenario, st: DialogueState, reasons: string[]): number {
  const rep = st.history.filter((t) => t.speaker === 'rep').map((t) => t.text);
  let delta = 0;

  const p = s.deal.pricing;
  const prices = st.quotes ?? [];
  if (prices.length && s.hidden.budgetMax != null) {
    const cap = s.hidden.budgetMax;
    const fit = prices.find((n) => n >= p.minimum && n <= cap);
    const below = prices.find((n) => n < p.minimum);
    if (fit != null) {
      delta += 5;
      reasons.push(`Your price ($${fit.toLocaleString('en-US')}) fit what a ${s.vocab.businessNoun} like this could approve (+5).`);
    } else if (Math.min(...prices) > cap * 2) {
      delta -= 5;
      reasons.push(`Your price ($${Math.min(...prices).toLocaleString('en-US')}) was far above what this ${s.vocab.customerNoun} could approve ($${(s.hidden.budgetMin ?? cap).toLocaleString('en-US')}-$${cap.toLocaleString('en-US')}). Offer a smaller pilot first (-5).`);
    }
    if (below != null) {
      delta -= 5;
      reasons.push(`You quoted $${below.toLocaleString('en-US')}, below the training floor of $${p.minimum.toLocaleString('en-US')}. Protect your margin: trade scope (a pilot, fewer clips), not price (-5).`);
    }
    if (st.negotiated) {
      delta += 5;
      reasons.push('You negotiated to something this customer could approve (+5).');
    }
  }

  const spoken = new Set(rep.join(' ').toLowerCase().match(/[a-z]{6,}/g) || []);
  const problem = s.vocab.pain.find((p) => (p.toLowerCase().match(/[a-z]{6,}/g) || []).filter((w) => !STOP.has(w) && spoken.has(w)).length >= 2);
  if (problem) {
    delta += 5;
    reasons.push(`You spoke about a problem this ${s.vocab.businessNoun} really has: "${problem.replace(/[.\s]+$/, '')}" (+5).`);
  }
  return delta;
}

/** Local, explainable scoring for a finished practice call (0-100) with the reasons behind it. */
export function scoreOutcome(s: Scenario, st: DialogueState): { score: number; reasons: string[] } {
  if (s.playbook?.kind === 'gates') {
    const earned = Object.keys(st.gates ?? {}).length;
    const reasons: string[] = [];
    let score = st.outcome === 'booked' ? 70 : st.outcome === 'followup' ? 45 : 15;
    reasons.push(st.outcome === 'booked' ? 'The objective was achieved (+70 base).' : st.outcome === 'followup' ? 'Partial progress, follow-up agreed (+45 base).' : 'Call lost (15 base).');
    s.objectives.forEach((o) => { if (st.gates?.[o.id]) { score += 5; reasons.push(`${o.label} (+5).`); } });
    score += Math.min(10, Math.round((st.mood - s.startMood) / 4));
    reasons.push(`Mood moved from ${s.startMood} to ${st.mood}. ${earned} of ${s.objectives.length} objectives earned.`);
    if (st.warnings > 0) { score -= 10 * st.warnings; reasons.push('Pushy or over-promising language cost points.'); }
    return { score: Math.max(0, Math.min(100, score)), reasons };
  }
  const reasons: string[] = [];
  let score = st.outcome === 'booked' ? 70 : st.outcome === 'followup' ? 50 : 20;
  reasons.push(
    st.outcome === 'booked' ? 'Appointment booked (+70 base).' : st.outcome === 'followup' ? 'Follow-up agreed (+50 base).' : 'Call lost (20 base).',
  );
  if (st.revealed) { score += 10; reasons.push('You uncovered the real reason behind the objection (+10).'); }
  if (st.acknowledged) { score += 5; reasons.push('You acknowledged the customer before moving on (+5).'); }
  if (st.priceDiscussed) { score += 5; reasons.push('You discussed price after establishing value (+5).'); }
  score += Math.min(10, Math.round((st.mood - s.startMood) / 4));
  reasons.push(`Mood moved from ${s.startMood} to ${st.mood}.`);
  score += industryAdjustments(s, st, reasons);
  if (st.warnings > 0) { score -= 10 * st.warnings; reasons.push('Pushy language cost points.'); }
  if ((st.overPromises ?? 0) > 0) {
    const cost = Math.min(20, 10 * (st.overPromises ?? 0));
    score -= cost;
    reasons.push(`You guaranteed or over-promised a result. Never promise customers or income: talk about what is realistic and how you would measure it (-${cost}).`);
  }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}
