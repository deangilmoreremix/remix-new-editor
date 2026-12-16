/**
 * Free Practice dialogue engine: a data-driven branching conversation with a scripted customer.
 * The customer's next line depends on what the salesperson actually said (classified by ./classify), the hidden
 * state of the persona (budget, real reason, mood) and the difficulty. No network and no AI anywhere.
 */
import { classifyReply, normalizeText } from './classify';
import { budgetPhrase, hash } from './generate';
import type { DialogueState, DialogueTurn, Outcome, Scenario, StepResult } from './types';

const DAYS = ['Tuesday at 10:00', 'Wednesday at 2:30', 'Thursday at 9:00', 'Monday at 4:00', 'Friday at 11:00', 'next Tuesday at 1:00'];

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function moodLabel(mood: number): 'hostile' | 'guarded' | 'neutral' | 'warm' | 'sold' {
  if (mood < 20) return 'hostile';
  if (mood < 40) return 'guarded';
  if (mood < 60) return 'neutral';
  if (mood < 80) return 'warm';
  return 'sold';
}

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

export function startState(s: Scenario): DialogueState {
  return {
    scenarioId: s.id,
    phase: 'objection',
    mood: s.startMood,
    turn: 0,
    revealed: false,
    acknowledged: false,
    valueGiven: false,
    priceDiscussed: false,
    budgetShared: false,
    nextStepAsked: false,
    discoveryCount: 0,
    warnings: 0,
    ended: false,
    outcome: null,
    history: [{ speaker: 'customer', text: s.openingLine, moodAfter: s.startMood, at: 0 }],
  };
}

const BANK = {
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
    'Good question. In a normal month we only handle as many {cust}s as we can, and {pain} is what holds us back.',
    'We have never tracked that cleanly. The honest answer is {pain}.',
    'It depends on the week, but {pain} comes up all the time at our {biz}.',
  ],
  discoveryDeflect: [
    'I would rather not get into all of that on a first call. As I said, {label}',
    'That is a lot of questions and you have not said why it matters. {label}',
    'I am not ready to open up yet. {label}',
  ],
  valueAfter: [
    'Okay, that speaks to {pain}. How would {offer} work for a {biz} like ours?',
    'That is the first thing that sounds relevant to us. Is it really that simple?',
    'Hmm. If that holds up, it deals with {pain}. What would it cost?',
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
    'Before we talk money, show me what it would do about {pain}.',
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
  deflect: ['I am not there yet. Convince me about {pain} first.', 'Not yet. I still do not see why this beats doing nothing.'],
  premature: [
    'Hold on, you have not asked me a single thing about my {biz}. Why would I book anything?',
    'We are getting ahead of ourselves. Ask me what is actually going on first.',
  ],
  neutral: ['Okay... and?', 'I am listening, but I am not sure what you are asking me.', 'Right. Go on, I guess.'],
  wrapFollow: ['I have to run. Send me something in writing and call me {day}.'],
  wrapLost: ['I have to go. I do not think this is for us. Thanks anyway.'],
  hangup: ['I have to go. Please do not call again.', 'We are done here. Goodbye.'],
};

export interface StepOptions {
  now?: number;
}

/** Advance the conversation by one salesperson reply. Pure: returns a new state. */
export function step(s: Scenario, prev: DialogueState, reply: string, opts: StepOptions = {}): StepResult {
  if (prev.ended) {
    return { state: prev, customerLine: '', moodDelta: 0, intents: [], branch: 'ended', ended: true, outcome: prev.outcome };
  }
  const lastRep = [...prev.history].reverse().find((t) => t.speaker === 'rep');
  const cls = classifyReply(reply, lastRep?.text);
  const has = (i: string) => (cls.intents as string[]).includes(i);
  const st: DialogueState = { ...prev, history: [...prev.history], turn: prev.turn + 1 };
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
        parts.push(fill(pick(BANK.discoveryMore, s, turn), s));
      }
    } else if (has('empathy')) {
      branch = 'empathy';
      parts.push(fill(pick(BANK.empathy, s, turn), s));
    }

    if (has('value') && !revealedNow) {
      if (st.revealed) {
        delta += 8;
        st.valueGiven = true;
        if (branch === 'neutral') branch = 'value';
        parts.push(fill(pick(BANK.valueAfter, s, turn), s));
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

    if (has('nextStep')) {
      st.nextStepAsked = true;
      const moodNow = clamp(prev.mood + delta);
      const priceOk = !hard || st.priceDiscussed;
      if (st.revealed && st.valueGiven && priceOk && moodNow >= s.bookThreshold) {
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

/** Local, explainable scoring for a finished practice call (0-100) with the reasons behind it. */
export function scoreOutcome(s: Scenario, st: DialogueState): { score: number; reasons: string[] } {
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
  if (st.warnings > 0) { score -= 10 * st.warnings; reasons.push('Pushy language cost points.'); }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}
